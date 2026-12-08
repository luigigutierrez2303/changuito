import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAlerts } from '../src/alerts.js';
import { findCategory, rankCategory } from '../src/categories.js';
import { resultsMessage } from '../src/format.js';
import { createBot } from '../src/bot.js';
import { createHistory } from '../src/history.js';
import { createSearcher } from '../src/search.js';
import { parseMeasure, rankFree } from '../src/match.js';

const tmpHistory = (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'changuito-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return join(dir, 'history.json');
};

test('parseMeasure y rankFree', () => {
  assert.deepEqual(parseMeasure('Leche entera 1 L x 6'), { qty: 6, kind: 'L' });
  assert.deepEqual(parseMeasure('Óleo calcáreo 500ml'), { qty: 0.5, kind: 'L' });
  assert.deepEqual(parseMeasure('Yerba 1,5 kg'), { qty: 1.5, kind: 'kg' });
  assert.deepEqual(parseMeasure('Toallitas x 48 unidades'), { qty: 48, kind: 'u' });
  const r = rankFree(
    [
      { title: 'Leche 1 L', price: 2000, url: 'a' },
      { title: 'Leche 500 ml', price: 800, url: 'b' },
      { title: 'Leche sin medida', price: 1, url: 'c' },
    ],
    'leche',
  );
  assert.deepEqual(r.map((o) => o.url), ['b', 'a', 'c']);
});

test('caché de 15 minutos y aviso a la tercera falla', async () => {
  let time = 0;
  let calls = 0;
  const alerts = [];
  const search = createSearcher(
    [
      { name: 'Ok', search: async () => (calls++, []) },
      { name: 'Rota', search: async () => { throw new Error('HTTP 500'); } },
    ],
    { now: () => time, onBroken: (store) => alerts.push(store) },
  );
  await search(['a']);
  await search(['a']);
  assert.equal(calls, 1);
  await search(['a']);
  await search(['a']);
  assert.deepEqual(alerts, ['Rota']);
  time = 16 * 60 * 1000;
  await search(['a']);
  assert.equal(calls, 2);
});

test('historial: guarda el mejor del día y persiste', (t) => {
  const file = tmpHistory(t);
  const h = createHistory(file);
  h.record('G', { perUnit: 600, store: 'A' }, '2026-12-08');
  h.record('G', { perUnit: 700, store: 'B' }, '2026-12-08');
  h.record('G', { perUnit: 500, store: 'C' }, '2026-10-01');
  const list = createHistory(file).list('G', '2026-12-08');
  assert.deepEqual(list.map((e) => e.store), ['A']);
});

test('el bot responde comandos y botones (Telegram simulado)', async (t) => {
  const sources = [
    {
      name: 'Tienda',
      search: async () => [{ store: 'Tienda', title: 'Pampers Deluxe XG x 50 un', price: 30000, url: 'https://x.test/p' }],
    },
  ];
  const bot = createBot({
    env: { TELEGRAM_TOKEN: '1:test', ALLOWED_CHAT_IDS: '-5' },
    sources,
    history: createHistory(tmpHistory(t)),
    alerts: createAlerts(tmpHistory(t)),
    botConfig: { botInfo: { id: 1, is_bot: true, first_name: 'T', username: 'testbot' } },
  });
  const sent = [];
  bot.api.config.use(async (_prev, method, payload) => {
    sent.push({ method, ...payload });
    return { ok: true, result: { message_id: 9 } };
  });

  const chat = { id: -5, type: 'group', title: 'g' };
  const from = { id: 2, is_bot: false, first_name: 'U' };
  let id = 0;
  const command = (text) =>
    bot.handleUpdate({
      update_id: ++id,
      message: { message_id: id, date: 0, chat, from, text, entities: [{ type: 'bot_command', offset: 0, length: text.split(' ')[0].length }] },
    });

  await bot.handleUpdate({
    update_id: ++id,
    callback_query: { id: '1', from, chat_instance: '1', data: 'talle:XG', message: { message_id: 1, date: 1, chat } },
  });
  const edit = sent.find((s) => s.method === 'editMessageText');
  assert.match(edit.text, /talle XG[\s\S]*🥇[\s\S]*Tienda/);
  assert.ok(edit.reply_markup.inline_keyboard.flat().some((b) => b.text === '✅ XG'));

  await command('/historial xg');
  assert.match(sent.at(-1).text, /hoy[\s\S]*\/u/);
  await command('/buscar pampers');
  assert.match(sent.at(-1).text, /Pampers Deluxe/);
});

test('registro diario y alerta: avisa una vez y vuelve a avisar solo si baja más', async (t) => {
  let price = 30000;
  const history = createHistory(tmpHistory(t));
  const file = tmpHistory(t);
  const alerts = createAlerts(file);
  alerts.set('-5', 'G', 550);
  const make = () => {
    const bot = createBot({
      env: { TELEGRAM_TOKEN: '1:test', ALLOWED_CHAT_IDS: '-5' },
      sources: [{ name: 'T', search: async () => [{ store: 'T', title: 'Pampers Deluxe G x 50 un', price, url: 'u' }] }],
      history,
      alerts,
    });
    const sent = [];
    bot.api.config.use(async (_prev, method, payload) => {
      sent.push(payload);
      return { ok: true, result: {} };
    });
    return { bot, sent };
  };
  // 15:00 UTC = 12:00 en Argentina. Un bot nuevo por día evita la caché
  const run = async (date) => {
    const { bot, sent } = make();
    await bot.runDaily(new Date(date));
    return sent.length;
  };

  assert.equal(await run('2026-12-08T10:00:00Z'), 0); // antes de las 9
  assert.equal(await run('2026-12-08T15:00:00Z'), 0); // $600/u, sobre el límite
  price = 27000;
  assert.equal(await run('2026-12-08T18:00:00Z'), 0); // ya se registró hoy
  assert.equal(await run('2026-12-09T15:00:00Z'), 1);
  assert.equal(await run('2026-12-10T15:00:00Z'), 0); // mismo precio
  price = 25000;
  assert.equal(await run('2026-12-11T15:00:00Z'), 1);
  assert.equal(history.list('G', '2026-12-11').length, 4);
  assert.equal(createAlerts(file).lastRun, '2026-12-11');
});

test('categorías de bebé: filtran ruido y comparan cada 100 ml', () => {
  assert.equal(findCategory('Repelente para mosquitos').key, 'repelente');
  assert.equal(findCategory('protector solar niños').key, 'solar');
  assert.equal(findCategory('toallitas pampers'), undefined);
  const offers = [
    'Protector Solar Niños FPS 50+ Avene 200 ml',
    'Protector Solar Bebés FPS65 120 g',
    'Protector Solar Adultos FPS 50 200 ml',
    'Combo Protector Solar Niños + Repelente 200 ml',
  ].map((title, i) => ({ title, price: 12000, url: String(i) }));
  const r = rankCategory(offers, findCategory('protector solar'));
  assert.deepEqual(r.map((o) => o.url), ['0', '1']);
  assert.equal(r[0].perUnit, 6000);
  assert.equal(rankFree([{ title: 'Hidrorepelente 20 L', price: 1, url: 'x' }], 'repelente').length, 0);
});

test('crema Aveno y línea del más barato en total, aunque no entre en el top', () => {
  const aveno = findCategory('crema aveno hidratante');
  assert.equal(aveno.key, 'aveno');
  const offers = [
    'Emulsión Corporal Aveno Hidratante x 400 ml',
    'Crema Emulsión Humectante Aveno x 250ml',
    'Crema Aveno Hidratante Facial x 50 g',
    'Kit Aveno Emulsión Hidratante x 250 ml',
  ].map((title, i) => ({ title, store: 'T', price: [40000, 30000, 100, 100][i], url: String(i) }));
  const ranked = rankCategory(offers, aveno);
  assert.deepEqual(ranked.map((o) => o.url), ['0', '1']);
  const msg = resultsMessage({ title: 'x', offers: ranked, top: 1, errors: [], at: 0 });
  assert.match(msg, /Menos plata en total: \$\s30\.000/);
  assert.ok(!msg.includes('🥈'));
});
