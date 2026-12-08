import { vtexSource } from './vtex.js';
import { mercadoLibreSource } from './mercadolibre.js';
import { wooSource } from './woocommerce.js';
import { tiendanubeSource } from './tiendanube.js';

// Agregá/quitá tiendas acá.
const STORES = [
  // Pañaleras
  tiendanubeSource({ name: 'Pañales Online', baseUrl: 'https://www.panalesonline.com.ar' }),
  wooSource({ name: 'Bebelli', baseUrl: 'https://bebelli.com.ar' }),
  // Súper y farmacias (VTEX)
  vtexSource({ name: 'Carrefour', baseUrl: 'https://www.carrefour.com.ar' }),
  vtexSource({ name: 'Jumbo', baseUrl: 'https://www.jumbo.com.ar' }),
  vtexSource({ name: 'Disco', baseUrl: 'https://www.disco.com.ar' }),
  vtexSource({ name: 'Vea', baseUrl: 'https://www.vea.com.ar' }),
  vtexSource({ name: 'Día', baseUrl: 'https://diaonline.supermercadosdia.com.ar' }),
  vtexSource({ name: 'Farmacity', baseUrl: 'https://www.farmacity.com' }),
  vtexSource({ name: 'ChangoMás', baseUrl: 'https://www.masonline.com.ar' }),
  vtexSource({ name: 'Farmaplus', baseUrl: 'https://www.farmaplus.com.ar' }),
  vtexSource({ name: 'Farmaonline', baseUrl: 'https://www.farmaonline.com' }),
];

export function buildSources(env) {
  const sources = [...STORES];
  if (env.ML_CLIENT_ID && env.ML_CLIENT_SECRET) {
    sources.push(
      mercadoLibreSource({ clientId: env.ML_CLIENT_ID, clientSecret: env.ML_CLIENT_SECRET }),
    );
  }
  return sources;
}
