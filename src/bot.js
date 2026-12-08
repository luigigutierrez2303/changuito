// Comandos y botones del bot
import { Bot, InlineKeyboard } from 'grammy';
import { createSearcher } from './search.js';
import { rank, rankFree, norm } from './match.js';
import { ars, esc, historyMessage, historyNote, resultsMessage } from './format.js';
import { today } from './history.js';
import { CATEGORIES, findCategory, rankCategory } from './categories.js';

const SIZES = ['RN', 'P', 'M', 'G', 'XG', 'XXG'];

export function createBot({ env, sources, history, alerts, botConfig }) {
  const {
    TELEGRAM_TOKEN,
    ALLOWED_CHAT_IDS = '', // ids separados por coma; vacío = cualquiera
    ADMIN_CHAT_ID = '', // a quién avisar si se rompe una tienda
    PRODUCTO = 'pampers deluxe|pampers premium care',
    EXCLUIR = 'pants,toallitas',
    TALLE = 'G',
    UNIDADES = '', // vacío = cualquier presentación
    TOP = '8',
    HORA_REGISTRO = '9', // hora (Argentina) del registro diario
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

  const queries = PRODUCTO.split('|').map((q) => q.trim()).filter(Boolean);
  const rankSize = (offers, size, units = null) =>
    rank(offers, { keywords: PRODUCTO, exclude: EXCLUIR, size, units });

  /**
   * Una vez por día, a partir de HORA_REGISTRO: guarda el mejor precio y manda las alertas.
   * Si la PC estaba apagada a esa hora, corre apenas se prende.
   */
  async function runDaily(now = new Date()) {
    const day = today(now);
    const hour = Number(
      now.toLocaleString('en-US', { timeZone: 'America/Argentina/Buenos_Aires', hour: '2-digit', hourCycle: 'h23' }),
    );
    if (alerts.lastRun === day || hour < Number(HORA_REGISTRO)) return;

    const pending = alerts.all().filter((a) => !allowed.size || allowed.has(a.chatId));
    const { offers } = await search(queries);
    // Sin ningún resultado (por ejemplo, sin internet todavía) se reintenta más tarde
    if (!offers.length) return;

    let complete = true;
    for (const size of new Set([TALLE.toUpperCase(), ...pending.map((a) => a.size)])) {
      const best = rankSize(offers, size)[0];
      if (!best?.perUnit) continue;
      history.record(size, best, day);

      for (const alert of pending.filter((a) => a.size === size)) {
        if (best.perUnit > alert.max) {
          alerts.setNotified(alert.chatId, size, null);
          continue;
        }
        // Mientras siga igual o más caro que lo ya avisado, no repito
        if (alert.notified !== null && best.perUnit >= alert.notified) continue;
        const text = resultsMessage({
          title: `🔔 Alerta talle ${size}: bajó de ${ars(alert.max)}/u`,
          offers: [best],
          errors: [],
          at: now.getTime(),
        });
        try {
          await bot.api.sendMessage(alert.chatId, text, options());
          alerts.setNotified(alert.chatId, size, best.perUnit);
        } catch (err) {
          complete = false;
          console.error('No pude mandar la alerta:', err.message);
        }
      }
    }
    if (complete) alerts.setLastRun(day);
  }

  async function prices(ctx, size, units) {
    await reply(ctx, `🔎 Buscando talle ${size}${units ? ` x${units}` : ''} en ${sources.length} tiendas...`, async () => {
      const { offers, errors, at } = await search(queries);
      const ranked = rankSize(offers, size, units);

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
        '/bebe — toallitas, protector solar, repelente y más\n/buscar toallitas pampers — cualquier producto\n/historial G — mejor precio por día\n' +
        '/alerta G 550 — avisar si el pañal baja de $550\n/alerta — ver alertas\n/alerta borrar G — quitar una\n/id — id del chat',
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

  const categoryKeyboard = () => {
    const kb = new InlineKeyboard();
    CATEGORIES.forEach((c, i) => {
      kb.text(c.label, `cat:${c.key}`);
      if (i % 2) kb.row();
    });
    return kb;
  };

  // La edad apta no se puede deducir del título
  const WARNINGS = {
    solar: '👶 Revisá la edad en la etiqueta. Antes de los 6 meses, consultá al pediatra.',
    repelente: '👶 Revisá la edad en la etiqueta. En bebés chicos, consultá al pediatra.',
  };

  async function categorySearch(ctx, category) {
    await reply(ctx, `🔎 Buscando ${category.label} en ${sources.length} tiendas...`, async () => {
      const { offers, errors, at } = await search(category.queries);
      const ranked = rankCategory(offers, category).slice(0, Number(TOP));
      return {
        text: resultsMessage({ title: category.label, offers: ranked, errors, at, note: WARNINGS[category.key] }),
        keyboard: categoryKeyboard(),
      };
    });
  }

  bot.command('bebe', (ctx) => ctx.reply('¿Qué buscamos?', { reply_markup: categoryKeyboard() }));

  bot.callbackQuery(/^cat:(\w+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const category = CATEGORIES.find((c) => c.key === ctx.match[1]);
    if (category) await categorySearch(ctx, category);
  });

  bot.command('buscar', async (ctx) => {
    const query = ctx.match.trim().replace(/\s+/g, ' ').slice(0, 80);
    if (norm(query).length < 3) return ctx.reply('Decime qué buscar. Ej: /buscar toallitas pampers', { reply_markup: categoryKeyboard() });
    const category = findCategory(query);
    if (category) return categorySearch(ctx, category);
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

  bot.command('alerta', (ctx) => {
    const args = ctx.match.trim().toUpperCase().split(/\s+/).filter(Boolean);
    const chatId = String(ctx.chat.id);

    if (!args.length) {
      const list = alerts.forChat(chatId).map((a) => `• Talle ${a.size}: ${ars(a.max)}/u o menos`);
      return ctx.reply(list.length ? `🔔 Alertas:\n${list.join('\n')}` : 'No hay alertas. Ej: /alerta G 550');
    }
    if (args[0] === 'BORRAR') {
      const removed = alerts.remove(chatId, args[1]);
      return ctx.reply(removed ? '🔕 Alerta borrada.' : 'No había una alerta así.');
    }

    // "/alerta 550" usa el talle por defecto; "/alerta XG 550" otro
    const [size, price] = args.length === 1 ? [TALLE.toUpperCase(), args[0]] : args;
    const max = Number(price.replace('$', '').replace(',', '.'));
    if (!SIZES.includes(size) || !(max > 0)) {
      return ctx.reply(`No entendí. Ej: /alerta G 550 (talles: ${SIZES.join(', ')})`);
    }
    alerts.set(chatId, size, max);
    return ctx.reply(
      `🔔 Listo: aviso acá cuando el talle ${size} esté a ${ars(max)}/u o menos.\n` +
        `Reviso una vez por día, desde las ${HORA_REGISTRO} h.`,
    );
  });

  bot.runDaily = runDaily;
  bot.catch((err) => console.error('Bot error:', err.error?.message ?? err.message));
  return bot;
}
