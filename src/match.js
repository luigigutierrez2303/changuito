// Normalización y filtros de productos

export const norm = (s = '') =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Cantidad de packs en combos: "Combo 4 Pañales...", "PROMO! 2 Pampers...", "Pack x 3 ..." */
export function parsePacks(title) {
  const m = norm(title).match(/\b(?:combo|promo|pack)\b\W*(?:x\s*)?(\d)\b/);
  return m ? Number(m[1]) : 1;
}

/** Cantidad total de pañales: "x 74", "74 un", "74 unidades", "x82" (multiplicado si es combo) */
export function parseUnits(title) {
  // En combos "A + B" se suman los pañales de cada parte; toallitas, algodón, etc. no cuentan
  const total = norm(title)
    .split('+')
    .filter((part) => !/toallitas|algodon|oleo|aposito/.test(part))
    .reduce((sum, part) => {
      const m =
        part.match(/\b(\d{2,3})\s*(?:u|ud|uds|un|uni|unid|unidades|panales)\b\.?/) ||
        part.match(/\bx\s*(\d{2,3})\b/);
      return sum + (m ? Number(m[1]) : 0);
    }, 0);
  return total ? total * parsePacks(title) : null;
}

// El "+" tiene que estar separado: "FPS 50+" no es un combo
export const isCombo = (title) => /\b(?:combo|promo)\b|\s\+\s*(?=[a-z])/.test(norm(title));

/** Búsqueda libre: cada palabra tiene que empezar una palabra del título ("repelente" no es "hidrorepelente") */
export function matchesWords(title, query) {
  const words = norm(title).split(/[^a-z0-9]+/);
  return norm(query)
    .split(/[^a-z0-9]+/)
    .filter((k) => k && !['de', 'para', 'con', 'el', 'la'].includes(k))
    .every((k) => words.some((w) => w.startsWith(k.length > 4 ? k.replace(/s$/, '') : k)));
}

// Un precio de lista que supera 3 veces el precio es un error de carga de la tienda
const MAX_LIST_RATIO = 3;

const SIZE_ALIASES = {
  rn: ['rn', 'rn+', 'recien nacido'],
  p: ['p', 'pequeno'],
  m: ['m', 'mediano'],
  g: ['g', 'grande'],
  xg: ['xg', 'extra grande'],
  xxg: ['xxg', 'extra extra grande'],
};

/** true si el título corresponde al talle pedido (sin confundir G con XG/XXG) */
export function matchesSize(title, size) {
  if (!size) return true;
  // Saco pesos y volúmenes ("100g", "500 ml") para que no se lean como talle G
  const clean = norm(title).replace(/\d{2,}\s*(?:g|gr|grs|ml|kg)\b/g, ' ');
  const t = ` ${clean.replace(/[()\/,.-]/g, ' ')} `;
  const aliases = SIZE_ALIASES[norm(size)] ?? [norm(size)];
  return aliases.some((a) => {
    const esc = a.replace(/[+]/g, '\\+');
    // "grande" no debe matchear dentro de "extra grande"
    const notPrecededByExtra = a.startsWith('extra extra') ? '' : '(?<!extra )(?<!extra extra )';
    return new RegExp(`${notPrecededByExtra}(?<![a-z])${esc}(?![a-z])`).test(t);
  });
}

/** En combos, todos los talles que nombra el título tienen que ser el pedido */
export function mixesSizes(title, size) {
  if (!size || !isCombo(title)) return false;
  return Object.keys(SIZE_ALIASES).some((s) => s !== norm(size) && matchesSize(title, s));
}

/**
 * Alternativas separadas por "|"; dentro de cada una, todas las palabras deben aparecer.
 * Ej: "pampers deluxe|pampers premium care"
 */
export function matchesKeywords(title, keywords) {
  const t = norm(title);
  return keywords
    .split('|')
    .some((alt) => norm(alt).split(/\s+/).filter(Boolean).every((k) => t.includes(k)));
}

/** Ninguna de las palabras excluidas puede aparecer (ej: "pants,toallitas") */
export function matchesExclude(title, exclude = '') {
  const t = norm(title);
  return !exclude.split(',').map((w) => norm(w.trim())).filter(Boolean).some((w) => t.includes(w));
}

/** Filtra, calcula precio por unidad y ordena de más barato a más caro */
export function rank(offers, { keywords, exclude, size, units }) {
  const seen = new Set();
  return offers
    .filter((o) => o.price > 0)
    .filter((o) => {
      const k = `${o.url}|${o.title}`;
      return seen.has(k) ? false : seen.add(k);
    })
    .filter((o) => matchesKeywords(o.title, keywords))
    .filter((o) => matchesExclude(o.title, exclude))
    .filter((o) => matchesSize(o.title, size) && !mixesSizes(o.title, size))
    .map((o) => {
      const u = parseUnits(o.title);
      const listPrice = o.listPrice > o.price * MAX_LIST_RATIO ? null : o.listPrice;
      return { ...o, listPrice, units: u, perUnit: u ? o.price / u : null, combo: isCombo(o.title) };
    })
    .filter((o) => !units || o.units === units)
    .sort((a, b) => (a.perUnit ?? Infinity) - (b.perUnit ?? Infinity) || a.price - b.price);
}

/** Medida del envase para comparar productos que no son pañales: kg, litros o unidades */
export function parseMeasure(title) {
  const t = norm(title);
  const m = t.match(/(\d+(?:[.,]\d+)?)\s*(kg|kilos?|grs?|g|ml|cc|lts?|litros?|l)\b/);
  if (m) {
    const n = Number(m[1].replace(',', '.'));
    const u = m[2];
    const kind = /^(k|g)/.test(u) ? 'kg' : 'L';
    const qty = /^(g|gr|grs|ml|cc)$/.test(u) ? n / 1000 : n;
    // "x 6" junto a una medida es un pack: "Leche 1 L x 6"
    const pack = t.match(/\bx\s*(\d{1,2})\b(?!\s*(?:[.,]\d|kg|g|gr|ml|cc|l))|\bpack\W*(\d{1,2})\b/);
    const times = pack ? Number(pack[1] ?? pack[2]) : 1;
    return qty ? { qty: qty * times, kind } : null;
  }
  // Un combo "A + B" mezcla productos distintos: no se puede comparar por unidad
  if (t.includes('+')) return null;
  const u = t.match(/\b(\d{1,4})\s*(?:u|ud|uds|un|uni|unid|unidades)\b/) || t.match(/\bx\s*(\d{2,4})\b/);
  return u ? { qty: Number(u[1]) * parsePacks(title), kind: 'u' } : null;
}

/**
 * Búsqueda libre: compara por la medida más común entre los resultados (kg, L o u).
 * Los que no se pueden comparar van al final, ordenados por precio.
 */
export function rankFree(offers, query) {
  const seen = new Set();
  const found = offers
    .filter((o) => o.price > 0 && matchesWords(o.title, query))
    .filter((o) => {
      const k = `${o.url}|${o.title}`;
      return seen.has(k) ? false : seen.add(k);
    })
    .map((o) => ({ ...o, measure: parseMeasure(o.title) }));

  const count = {};
  for (const o of found) if (o.measure) count[o.measure.kind] = (count[o.measure.kind] ?? 0) + 1;
  const kind = Object.keys(count).sort((a, b) => count[b] - count[a])[0];

  return found
    .map(({ measure, ...o }) => ({
      ...o,
      listPrice: o.listPrice > o.price * MAX_LIST_RATIO ? null : o.listPrice,
      perUnit: measure && measure.kind === kind ? o.price / measure.qty : null,
      unitLabel: kind,
      combo: isCombo(o.title),
    }))
    .sort((a, b) => (a.perUnit ?? Infinity) - (b.perUnit ?? Infinity) || a.price - b.price);
}
