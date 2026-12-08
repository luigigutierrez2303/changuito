import { fileURLToPath } from 'node:url';
import { createBot } from './bot.js';
import { createHistory } from './history.js';
import { buildSources } from './sources/index.js';

const env = process.env;
if (!env.TELEGRAM_TOKEN) throw new Error('Falta TELEGRAM_TOKEN en .env');

const history = createHistory(fileURLToPath(new URL('../data/history.json', import.meta.url)));
const bot = createBot({ env, sources: buildSources(env), history });

await bot.api.setMyCommands([
  { command: 'precios', description: 'Comparar pañales (opcional: talle cantidad)' },
  { command: 'buscar', description: 'Buscar cualquier producto' },
  { command: 'historial', description: 'Mejor precio por día (opcional: talle)' },
  { command: 'ayuda', description: 'Cómo se usa' },
  { command: 'id', description: 'Ver el chat id' },
]);
bot.start({ onStart: (me) => console.log(`Bot @${me.username} corriendo`) });
