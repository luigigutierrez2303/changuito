// Historial: guarda en un JSON el mejor precio por pañal de cada día y talle
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const today = (date = new Date()) =>
  date.toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });

const daysBefore = (day, n) => new Date(Date.parse(day) - n * 86_400_000).toISOString().slice(0, 10);

export function createHistory(file) {
  let data = {};
  try {
    data = JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    // Si el archivo existe pero está dañado, prefiero frenar antes que pisarlo
    if (err.code !== 'ENOENT') throw err;
  }

  /** Últimos días registrados, del más viejo al más nuevo */
  const list = (key, day = today(), days = 30) =>
    Object.entries(data[key] ?? {})
      .filter(([d]) => d > daysBefore(day, days) && d <= day)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([d, v]) => ({ day: d, ...v }));

  /** Se queda con el mejor precio del día */
  function record(key, offer, day = today()) {
    if (!offer?.perUnit) return;
    data[key] ??= {};
    if (data[key][day] && data[key][day].perUnit <= offer.perUnit) return;
    const { perUnit, price, store, title, url } = offer;
    data[key][day] = { perUnit, price, store, title, url };
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.tmp`, JSON.stringify(data, null, 1));
    renameSync(`${file}.tmp`, file);
  }

  return { list, record };
}
