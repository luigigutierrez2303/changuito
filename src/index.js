import { fileURLToPath } from 'node:url';
import { createAlerts } from './alerts.js';
import { createBot } from './bot.js';
import { createHistory } from './history.js';
import { buildSources } from './sources/index.js';

const env = process.env;
if (!env.TELEGRAM_TOKEN) throw new Error('Falta TELEGRAM_TOKEN en .env');

const history = createHistory(fileURLToPath(new URL('../data/history.json', import.meta.url)));
const alerts = createAlerts(fileURLToPath(new URL('../data/alerts.json', import.meta.url)));
const bot = createBot({ env, sources: buildSources(env), history, alerts });

await bot.api.setMyCommands([
  { command: 'precios', description: 'Comparar pañales (opcional: talle cantidad)' },
  { command: 'bebe', description: 'Productos para el bebé' },
  { command: 'buscar', description: 'Buscar cualquier producto' },
  { command: 'historial', description: 'Mejor precio por día (opcional: talle)' },
  { command: 'alerta', description: 'Avisar cuando baje el precio (talle precio)' },
  { command: 'ayuda', description: 'Cómo se usa' },
  { command: 'id', description: 'Ver el chat id' },
]);
// Reviso cada 15 minutos si ya toca el registro del día
const daily = () => bot.runDaily().catch((err) => console.error('Registro diario:', err.message));
setInterval(daily, 15 * 60 * 1000);
daily();

bot.start({ onStart: (me) => console.log(`Bot @${me.username} corriendo`) });
