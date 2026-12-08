// Comandos y botones del bot
import { Bot, InlineKeyboard } from 'grammy';
import { createSearcher } from './search.js';
import { rank, rankFree, norm } from './match.js';
import { esc, historyMessage, historyNote, resultsMessage } from './format.js';
import { today } from './history.js';

const SIZES = ['RN', 'P', 'M', 'G', 'XG', 'XXG'];

export function createBot({ env, sources, history, botConfig }) {
  const {
    TELEGRAM_TOKEN,
    ALLOWED_CHAT_IDS = '', // ids separados por coma; vacío = cualquiera
    ADMIN_CHAT_ID = '', // a quién avisar si se rompe una tienda
    PRODUCTO = 'pampers deluxe|pampers premium care',
    EXCLUIR = 'pants,toallitas',
    TALLE = 'G',
    UNIDADES = '', // vacío = cualquier presentación
    TOP = '8',
  } = env;

  const bot = new Bot(TELEGRAM_TOKEN, botConfig);
  const ids = ALLOWED_CHAT_IDS.split(',').map((s) => s.trim()).filter(Boolean);
  const allowed = new Set(ids);
  // Sin ADMIN_CHAT_ID, uso el primer chat privado autorizado (los grupos tienen id negativo)
  const admin = ADMIN_CHAT_ID || ids.find((id) => !id.startsWith('-'));

  const search = createSearcher(sources, {
    onBroken(store, message, times) {
      console.warn(`${store} falló ${times} veces seguidas: ${message}`);
      if (!admin) return;
      bot.api
        .sendMessage(admin, `🔧 ${store} falló ${times} búsquedas seguidas.\nError: ${message}`)
        .catch((err) => console.error('No pude avisar al admin:', err.message));
    },
  });

  const sizeKeyboard = (current) => {
    const kb = new InlineKeyboard();
    SIZES.forEach((s, i) => {
      kb.text(s === current ? `✅ ${s}` : s, `talle:${s}`);
      if (i === 2) kb.row();
    });
    return kb;
  };

  const options = (extra) => ({
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    ...extra,
  });

  async function reply(ctx, waitText, build) {
    const wait = await ctx.reply(waitText);
    const { text, keyboard } = await build();
    await ctx.api.editMessageText(ctx.chat.id, wait.message_id, text, options({ reply_markup: keyboard }));
  }

  async function prices(ctx, size, units) {
    const queries = PRODUCTO.split('|').map((q) => q.trim()).filter(Boolean);
    await reply(ctx, `🔎 Buscando talle ${size}${units ? ` x${units}` : ''} en ${sources.length} tiendas...`, async () => {
      const { offers, errors, at } = await search(queries);
      const ranked = rank(offers, { keywords: PRODUCTO, exclude: EXCLUIR, size, units });

      // El historial solo compara búsquedas sin filtro de cantidad
      let note = '';
      if (!units && ranked[0]?.perUnit) {
        const day = today(new Date(at));
        note = historyNote(ranked[0], history.list(size, day).filter((e) => e.day < day));
        history.record(size, ranked[0], day);
      }

      return {
        text: resultsMessage({
          title: `Pañales talle ${size}${units ? ` x${units}` : ''}`,
          offers: ranked.slice(0, Number(TOP)),
          errors,
          note,
          at,
        }),
        keyboard: sizeKeyboard(size),
      };
    });
  }

  bot.use(async (ctx, next) => {
    if (allowed.size && !allowed.has(String(ctx.chat?.id))) return;
    await next();
  });

  bot.command(['start', 'ayuda'], (ctx) =>
    ctx.reply(
      `Comandos:\n/precios — pañales talle ${TALLE}${UNIDADES ? ` x${UNIDADES}` : ''}\n` +
        '/precios G 72 — otro talle/cantidad\n/precios XG 0 — cualquier cantidad\n' +
        '/buscar toallitas pampers — cualquier producto\n/historial G — mejor precio por día\n/id — id del chat',
      { reply_markup: sizeKeyboard() },
    ),
  );

  bot.command('id', (ctx) => ctx.reply(`Chat id: ${ctx.chat.id}`));

  bot.command('precios', async (ctx) => {
    const [sizeArg, unitsArg] = ctx.match.trim().split(/\s+/).filter(Boolean);
    const size = (sizeArg ?? TALLE).toUpperCase();
    const units = unitsArg !== undefined ? Number(unitsArg) || null : Number(UNIDADES) || null;
    await prices(ctx, size, units);
  });

  bot.callbackQuery(/^talle:(\w+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    await prices(ctx, ctx.match[1], null);
  });

  bot.command('buscar', async (ctx) => {
    const query = ctx.match.trim().replace(/\s+/g, ' ').slice(0, 80);
    if (norm(query).length < 3) return ctx.reply('Decime qué buscar. Ej: /buscar toallitas pampers');
    await reply(ctx, `🔎 Buscando "${query}" en ${sources.length} tiendas...`, async () => {
      const { offers, errors, at } = await search([query]);
      const ranked = rankFree(offers, query).slice(0, Number(TOP));
      return { text: resultsMessage({ title: query, offers: ranked, errors, at }) };
    });
  });

  bot.command('historial', (ctx) => {
    const size = (ctx.match.trim().split(/\s+/)[0] || TALLE).toUpperCase();
    return ctx.reply(historyMessage(esc(size) === size ? size : TALLE, history.list(size)), options());
  });

  bot.catch((err) => console.error('Bot error:', err.error?.message ?? err.message));
  return bot;
}
