// Alertas de precio por chat y día del último registro automático, en un JSON
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export function createAlerts(file) {
  let data = { lastRun: null, chats: {} };
  try {
    data = JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }

  const save = () => {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.tmp`, JSON.stringify(data, null, 1));
    renameSync(`${file}.tmp`, file);
  };

  return {
    get lastRun() {
      return data.lastRun;
    },
    setLastRun(day) {
      data.lastRun = day;
      save();
    },
    forChat: (chatId) => Object.entries(data.chats[chatId] ?? {}).map(([size, a]) => ({ size, ...a })),
    all: () =>
      Object.entries(data.chats).flatMap(([chatId, sizes]) =>
        Object.entries(sizes).map(([size, a]) => ({ chatId, size, ...a })),
      ),
    set(chatId, size, max) {
      (data.chats[chatId] ??= {})[size] = { max, notified: null };
      save();
    },
    /** Último precio avisado; null cuando vuelve a subir del límite */
    setNotified(chatId, size, perUnit) {
      const alert = data.chats[chatId]?.[size];
      if (!alert) return;
      alert.notified = perUnit;
      save();
    },
    remove(chatId, size) {
      const sizes = data.chats[chatId];
      if (!sizes) return false;
      const found = size ? size in sizes : Object.keys(sizes).length > 0;
      if (size) delete sizes[size];
      if (!size || !Object.keys(sizes).length) delete data.chats[chatId];
      save();
      return found;
    },
  };
}
