// Mercado Libre: la búsqueda de la API exige token.
// Creá una app en https://developers.mercadolibre.com.ar y poné ML_CLIENT_ID / ML_CLIENT_SECRET en .env

let cached = { token: null, exp: 0 };

async function getToken(clientId, clientSecret) {
  if (cached.token && Date.now() < cached.exp) return cached.token;
  const res = await fetch('https://api.mercadolibre.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`token HTTP ${res.status}`);
  const j = await res.json();
  cached = { token: j.access_token, exp: Date.now() + (j.expires_in - 300) * 1000 };
  return cached.token;
}

export function mercadoLibreSource({ clientId, clientSecret }) {
  return {
    name: 'Mercado Libre',
    async search(query) {
      const token = await getToken(clientId, clientSecret);
      const url = `https://api.mercadolibre.com/sites/MLA/search?q=${encodeURIComponent(query)}&condition=new&limit=50`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(12_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { results = [] } = await res.json();
      return results.map((r) => ({
        store: r.official_store_name ? `ML · ${r.official_store_name}` : 'Mercado Libre',
        title: r.title,
        price: r.price,
        listPrice: r.original_price ?? r.price,
        promos: r.shipping?.free_shipping ? ['Envío gratis'] : [],
        url: r.permalink,
      }));
    },
  };
}
