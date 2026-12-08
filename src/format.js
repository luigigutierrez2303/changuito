// Armado de los mensajes (HTML de Telegram)
import { today } from './history.js';

export const ars = (n) =>
  n.toLocaleString('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });
export const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const MEDALS = ['🥇', '🥈', '🥉'];
const SEPARATOR = '\n➖➖➖➖➖➖➖➖\n';
const shortDay = (day) => day.split('-').reverse().slice(0, 2).join('/');
const cut = (s, max = 90) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

function offerBlock(o, i) {
  const label = o.unitLabel ?? 'u';
  const main = o.perUnit ? `<b>${ars(o.perUnit)}/${label}</b> · ${ars(o.price)}` : `<b>${ars(o.price)}</b>`;
  const off = o.listPrice > o.price ? ` <s>${ars(o.listPrice)}</s>` : '';
  const combo = o.combo ? ' 📦 combo' : '';
  const promos = o.promos?.length ? `\n🏷 <i>${esc(cut(o.promos.join(' | '), 120))}</i>` : '';
  return (
    `${MEDALS[i] ?? `<b>${i + 1}.</b>`} ${main}${off}${combo}\n` +
    `🏪 ${esc(o.store)} — <a href="${esc(o.url)}">${esc(cut(o.title))}</a>${promos}`
  );
}

/** Compara el mejor precio de hoy con los días anteriores */
export function historyNote(best, previous) {
  if (!best?.perUnit) return '';
  if (!previous.length) return '📊 Primer día registrado: todavía no tengo con qué comparar.';
  const min = previous.reduce((a, b) => (b.perUnit < a.perUnit ? b : a));
  const diff = Math.round((best.perUnit / min.perUnit - 1) * 100);
  const ref = `${ars(min.perUnit)}/u el ${shortDay(min.day)} en ${esc(min.store)}`;
  if (diff < 0) return `📉 <b>¡El más barato en 30 días!</b> Antes: ${ref}.`;
  if (diff === 0) return `📊 Igual al mínimo de 30 días (${ref}).`;
  return `📊 ${diff}% más caro que el mínimo de 30 días (${ref}).`;
}

/** La opción por la que se paga menos en total (puede no ser la mejor por unidad) */
function cheapestLine(offers) {
  const min = offers.reduce((a, b) => (b.price < a.price ? b : a));
  return `💰 <b>Menos plata en total: ${ars(min.price)}</b> en ${esc(min.store)} — <a href="${esc(min.url)}">${esc(cut(min.title, 60))}</a>`;
}

/** offers: todos los resultados ya ordenados; se muestran los primeros "top" */
export function resultsMessage({ title, offers, errors, note = '', at, top = offers.length }) {
  const time = new Date(at).toLocaleTimeString('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = [`🛒 <b>${esc(title)}</b>`];
  if (note) parts.push(note);
  if (offers.length > 1) parts.push(cheapestLine(offers));
  parts.push(offers.length ? offers.slice(0, top).map(offerBlock).join('\n\n') : 'No encontré resultados que coincidan.');

  const foot = [];
  if (errors.length) foot.push(`⚠️ Sin respuesta: ${esc(errors.map((e) => e.store).join(', '))}`);
  foot.push(`<i>Precios de las ${time}. No incluyen envío; los descuentos pueden no estar reflejados.</i>`);
  return `${parts.join('\n\n')}${SEPARATOR}${foot.join('\n')}`;
}

export function historyMessage(size, entries, day = today()) {
  if (!entries.length) return `Todavía no hay historial para talle ${esc(size)}. Hacé una búsqueda con /precios.`;
  const min = Math.min(...entries.map((e) => e.perUnit));
  const rows = entries.slice(-15).map((e) => {
    const mark = e.perUnit === min ? ' ⭐' : '';
    const label = e.day === day ? 'hoy' : shortDay(e.day);
    return `<code>${label.padEnd(5)}</code>  <b>${ars(e.perUnit)}/u</b> · <a href="${esc(e.url)}">${esc(e.store)}</a>${mark}`;
  });
  return `📈 <b>Mejor precio por día — talle ${esc(size)}</b>\n\n${rows.join('\n')}\n\n<i>⭐ mínimo de 30 días. Los días con la PC apagada quedan sin dato.</i>`;
}
