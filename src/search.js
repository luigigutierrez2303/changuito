// Consulta todas las tiendas, con caché y seguimiento de las que fallan

const TTL_MS = 15 * 60 * 1000;
const FAILS_TO_ALERT = 3;

export function createSearcher(sources, { onBroken = () => {}, now = Date.now } = {}) {
  const cache = new Map(); // "tienda|búsqueda" -> { at, promise }
  const fails = new Map(); // tienda -> búsquedas fallidas seguidas

  function query(source, q) {
    for (const [k, v] of cache) if (now() - v.at >= TTL_MS) cache.delete(k);
    const key = `${source.name}|${q.toLowerCase()}`;
    const hit = cache.get(key);
    if (hit) return { ...hit, fresh: false };
    const entry = { at: now(), promise: source.search(q) };
    cache.set(key, entry);
    entry.promise.catch(() => cache.delete(key)); // los errores no se guardan
    return { ...entry, fresh: true };
  }

  return async function search(queries) {
    const perStore = await Promise.all(
      sources.map(async (source) => {
        const jobs = queries.map((q) => query(source, q));
        const results = await Promise.allSettled(jobs.map((j) => j.promise));
        return { source, jobs, results };
      }),
    );

    const offers = [];
    const errors = [];
    for (const { source, jobs, results } of perStore) {
      for (const r of results) if (r.status === 'fulfilled') offers.push(...r.value);
      const failed = results.find((r) => r.status === 'rejected');
      if (failed) errors.push({ store: source.name, message: failed.reason.message });

      // Solo cuenta para el aviso si no respondió ninguna búsqueda
      if (results.every((r) => r.status === 'rejected')) {
        const n = (fails.get(source.name) ?? 0) + 1;
        fails.set(source.name, n);
        if (n === FAILS_TO_ALERT) onBroken(source.name, failed.reason.message, n);
      } else if (jobs.some((j) => j.fresh)) {
        fails.delete(source.name);
      }
    }
    return { offers, errors, at: Math.min(...perStore.flatMap((s) => s.jobs.map((j) => j.at))) };
  };
}
