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

export const isCombo = (title) => /\b(?:combo|promo)\b|\+\s*(?=[a-z])/.test(norm(title));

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
