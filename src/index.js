import { Bot } from 'grammy';
import { buildSources } from './sources/index.js';
import { rank } from './match.js';

const env = process.env;
const {
  TELEGRAM_TOKEN,
  ALLOWED_CHAT_IDS = '', // ids separados por coma; vacío = cualquiera
  PRODUCTO = 'pampers deluxe|pampers premium care',
  EXCLUIR = 'pants,toallitas',
  TALLE = 'G',
  UNIDADES = '', // vacío = cualquier presentación
  TOP = '8',
} = env;

if (!TELEGRAM_TOKEN) throw new Error('Falta TELEGRAM_TOKEN en .env');

const sources = buildSources(env);
const allowed = new Set(ALLOWED_CHAT_IDS.split(',').map((s) => s.trim()).filter(Boolean));
const bot = new Bot(TELEGRAM_TOKEN);

const ars = (n) => n.toLocaleString('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

bot.use(async (ctx, next) => {
  if (allowed.size && !allowed.has(String(ctx.chat?.id))) return;
  await next();
});

bot.command('start', (ctx) =>
  ctx.reply(
    `Comandos:\n/precios — busca ${PRODUCTO} talle ${TALLE}${UNIDADES ? ` x${UNIDADES}` : ''}\n` +
      `/precios G 72 — otro talle/cantidad\n/precios XG 0 — cualquier cantidad\n/id — tu chat id`,
  ),
);

bot.command('id', (ctx) => ctx.reply(`Chat id: ${ctx.chat.id}`));

bot.command('precios', async (ctx) => {
  const [sizeArg, unitsArg] = ctx.match.trim().split(/\s+/).filter(Boolean);
  const size = sizeArg ?? TALLE;
  const units = unitsArg !== undefined ? Number(unitsArg) || null : Number(UNIDADES) || null;
  const queries = PRODUCTO.split('|').map((q) => q.trim()).filter(Boolean);

  const wait = await ctx.reply(
    `🔎 Buscando ${queries.join(' / ')} talle ${size}${units ? ` x${units}` : ''} en ${sources.length} tiendas...`,
  );

  // Una búsqueda por tienda y por nombre del producto (la tienda filtra poco; el filtro fino lo hace rank)
  const jobs = sources.flatMap((s) => queries.map((q) => ({ s, p: s.search(q) })));
  const results = await Promise.allSettled(jobs.map((j) => j.p));
  const offers = [];
  const errors = new Set();
  results.forEach((r, i) =>
    r.status === 'fulfilled'
      ? offers.push(...r.value)
      : errors.add(`${jobs[i].s.name}: ${r.reason.message}`),
  );

  const ranked = rank(offers, { keywords: PRODUCTO, exclude: EXCLUIR, size, units }).slice(0, Number(TOP));

  let msg = ranked.length
    ? ranked
        .map((o, i) => {
          const off = o.listPrice > o.price ? ` <s>${ars(o.listPrice)}</s>` : '';
          const pu = o.perUnit ? ` · ${ars(o.perUnit)}/u` : '';
          const combo = o.combo ? ' · 📦 combo' : '';
          const promos = o.promos?.length ? `\n   🏷 ${esc(o.promos.join(' | '))}` : '';
          return `${i === 0 ? '🥇' : `${i + 1}.`} <b>${ars(o.price)}</b>${off}${pu}${combo}\n   ${esc(o.store)} — <a href="${o.url}">${esc(o.title)}</a>${promos}`;
        })
        .join('\n\n')
    : 'No encontré resultados que coincidan.';

  if (errors.size) msg += `\n\n⚠️ Sin respuesta: ${esc([...errors].join('; '))}`;
  msg += '\n\n<i>Promos tipo 2x1 o descuentos con tarjeta pueden no reflejarse en el precio.</i>';

  await ctx.api.editMessageText(ctx.chat.id, wait.message_id, msg, {
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
  });
});

bot.catch((err) => console.error('Bot error:', err));
await bot.api.setMyCommands([
  { command: 'precios', description: 'Comparar precios (opcional: talle cantidad)' },
  { command: 'id', description: 'Ver tu chat id' },
]);
bot.start({ onStart: (me) => console.log(`Bot @${me.username} corriendo`) });
