// Tiendas WooCommerce (ej: Bebelli) vía Store API pública: /wp-json/wc/store/v1/products

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

const get = async (url) => {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};

const toNumber = (prices, key) =>
  Number(prices?.[key] ?? 0) / 10 ** (prices?.currency_minor_unit ?? 0);

const toOffer = (store, p, extraTitle = '') => ({
  store,
  title: `${p.name}${extraTitle}`.replace(/&#8211;|&amp;/g, ' '),
  price: toNumber(p.prices, 'price'),
  listPrice: toNumber(p.prices, 'regular_price'),
  promos: [],
  url: p.permalink,
});

export function wooSource({ name, baseUrl }) {
  return {
    name,
    async search(query) {
      const products = await get(
        `${baseUrl}/wp-json/wc/store/v1/products?search=${encodeURIComponent(query)}&per_page=100`,
      );
      const offers = [];
      for (const p of products) {
        if (p.type === 'variable' && p.variations?.length) {
          // Producto con talles como variaciones: consulto cada variación
          const vars = await Promise.allSettled(
            p.variations.map((v) => get(`${baseUrl}/wp-json/wc/store/v1/products/${v.id}`)),
          );
          vars.forEach((r, i) => {
            if (r.status !== 'fulfilled' || !r.value.is_in_stock) return;
            const attrs = p.variations[i].attributes?.map((a) => a.value).join(' ') ?? '';
            offers.push(toOffer(name, { ...r.value, name: p.name, permalink: p.permalink }, ` - ${attrs}`));
          });
        } else if (p.is_in_stock) {
          offers.push(toOffer(name, p));
        }
      }
      return offers;
    },
  };
}
