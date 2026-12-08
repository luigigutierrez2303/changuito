// Tiendas Tiendanube (ej: Pañales Online). No hay API pública: se parsea /search/?q=
// El listado trae los productos como JSON-LD; los talles y cantidades (data-variants)
// están en la página de cada producto.
// Es la fuente más frágil: si cambian el theme puede dejar de funcionar.
import * as cheerio from 'cheerio';
import { matchesKeywords } from '../match.js';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

const LISTING_ITEM = 'script[data-component="structured-data.item"]';

const get = async (url) => {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'text/html' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return cheerio.load(await res.text());
};

/** Productos en stock del listado de búsqueda */
function parseListing($) {
  return $(LISTING_ITEM)
    .toArray()
    .flatMap((el) => {
      try {
        const p = JSON.parse($(el).text());
        if (!p.offers?.url || p.offers.availability?.endsWith('OutOfStock')) return [];
        return [{ title: p.name, url: p.offers.url }];
      } catch {
        return [];
      }
    });
}

/** Una oferta por cada variante disponible de la página de producto */
function parseProduct($, { store, title, url }) {
  const raw = $('[data-variants]').first().attr('data-variants');
  if (!raw) throw new Error('página de producto sin variantes');
  return JSON.parse(raw)
    .filter((v) => v.available !== false && v.price_number)
    .map((v) => {
      // Las opciones numéricas son la cantidad: "72" -> "x 72"
      const opts = [v.option0, v.option1, v.option2]
        .filter(Boolean)
        .map((o) => (/^\d{2,3}$/.test(o) ? `x ${o}` : o))
        .join(' ');
      return {
        store,
        title: opts ? `${title} - ${opts}` : title,
        price: v.price_number,
        listPrice: v.compare_at_price_number || v.price_number,
        promos: [],
        url,
      };
    });
}

export function tiendanubeSource({ name, baseUrl }) {
  return {
    name,
    async search(query) {
      const $ = await get(`${baseUrl}/search/?q=${encodeURIComponent(query)}`);
      if (!$(LISTING_ITEM).length) throw new Error('no pude leer el listado (¿cambió el theme?)');

      // Solo abro las páginas de productos cuyo nombre coincide con la búsqueda
      const products = parseListing($).filter((p) => matchesKeywords(p.title, query));
      const results = await Promise.allSettled(
        products.map(async (p) => parseProduct(await get(p.url), { store: name, ...p })),
      );
      if (products.length && results.every((r) => r.status === 'rejected')) {
        throw new Error(`no pude leer los productos: ${results[0].reason.message}`);
      }
      return results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
    },
  };
}
