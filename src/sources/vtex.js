// Tiendas sobre VTEX (Carrefour, Jumbo, Disco, Vea, Día, Farmacity...)
// Usan la API pública de catálogo: /api/catalog_system/pub/products/search

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

export function vtexSource({ name, baseUrl }) {
  return {
    name,
    async search(query) {
      const url = `${baseUrl}/api/catalog_system/pub/products/search?ft=${encodeURIComponent(query)}&_from=0&_to=49`;
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, Accept: 'application/json' },
        signal: AbortSignal.timeout(12_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();

      return data.flatMap((p) =>
        (p.items ?? [])
          .map((item) => {
            const offer = item.sellers?.find((s) => s.commertialOffer?.AvailableQuantity > 0)
              ?.commertialOffer;
            if (!offer) return null;
            const promos = [
              ...(offer.PromotionTeasers ?? []),
              ...(offer.Teasers ?? []),
            ]
              .map((t) => t.Name ?? t['<Name>k__BackingField'])
              .filter(Boolean);
            return {
              store: name,
              title: item.nameComplete || p.productName,
              price: offer.Price,
              listPrice: offer.ListPrice,
              promos: [...new Set(promos)],
              url: p.link,
            };
          })
          .filter(Boolean),
      );
    },
  };
}
