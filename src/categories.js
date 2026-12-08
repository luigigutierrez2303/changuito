// Categorías de bebé con filtros propios. Los patrones se aplican sobre el título sin acentos.
import { norm, parseMeasure } from './match.js';

const KIDS = /\b(bebes?|baby|babies|kids?|ninos?|infantil(es)?|pediatric[oa])\b/;
const COMBO = /\bcombo\b|\s\+\s/;

export const CATEGORIES = [
  {
    key: 'toallitas',
    label: '🧻 Toallitas',
    aliases: /^toall(a|ita)s?( humedas?)?( (de |para )?bebes?)?$/,
    queries: ['toallitas humedas'],
    must: [/\btoall(a|ita)s?\b/, /\bhumed|\btoallitas\b/],
    exclude: /desmaquill|intim|femenin|antibacter|desinfect|limpiador|multiuso|mascota|perro|gato|adulto|facial|anteojos|cocina/,
    unit: 'u',
  },
  {
    key: 'solar',
    label: '🧴 Protector solar',
    aliases: /^(protector(es)?|bloqueador) solar(es)?( (de |para )?(bebes?|ninos?|kids))?$/,
    queries: ['protector solar bebe', 'protector solar niños', 'protector solar kids'],
    must: [/protector|pantalla|bloqueador/, /solar|\bfps\b|\bspf\b/, KIDS],
    exclude: /labial|post ?solar|autobronceante/,
    unit: '100 ml',
  },
  {
    key: 'repelente',
    label: '🦟 Repelente',
    aliases: /^repelentes?( (de |para )?(mosquitos?|insectos?))?( (de |para )?(bebes?|ninos?|kids))?$/,
    queries: ['repelente bebe', 'repelente niños', 'repelente kids'],
    must: [/\brepelentes?\b/, KIDS],
    exclude: /pulsera|espiral|tableta|enchufe|\bvela|ropa|tela/,
    unit: '100 ml',
  },
  {
    key: 'oleo',
    label: '🫙 Óleo calcáreo',
    aliases: /^oleo( calcareo)?$/,
    queries: ['oleo calcareo'],
    must: [/\boleo\b/, /calcareo/],
    unit: '100 ml',
  },
  {
    key: 'paspaduras',
    label: '🍑 Crema paspaduras',
    aliases: /^(cremas?( (para |de |anti ?)?)?)?(paspaduras?|panalitis|cola)$/,
    queries: ['crema paspaduras', 'hipoglos', 'crema pañal'],
    must: [/crema|pomada|unguento|pasta/, /paspad|panalitis|hipoglos|\bpanal\b|dermatitis/],
    exclude: /toall|panales/,
    unit: '100 ml',
  },
  {
    key: 'shampoo',
    label: '🛁 Shampoo bebé',
    aliases: /^(shampoo|champu)( (de |para )?bebes?)?$/,
    queries: ['shampoo bebe'],
    must: [/shampoo|champu/, /\b(bebes?|baby)\b/],
    exclude: /mascota|perro/,
    unit: '100 ml',
  },
  {
    key: 'aveno',
    label: '🌾 Crema Aveno',
    aliases: /^((crema|emulsion) )?(hidratante )?(aveno|aveeno)( hidratante)?$|^(crema|emulsion) (aveno|aveeno)( \w+)?$/,
    queries: ['crema aveno', 'emulsion aveno', 'aveno hidratante'],
    must: [/\bavee?no\b/, /crema|emulsion/, /hidrat|humect/],
    exclude: /facial|solar|\bfps\b|\bkit\b|limpi|capilar|shampoo|acondicionador|jabon/,
    unit: '100 ml',
  },
];

/** Categoría que corresponde a lo que escribió el usuario, si hay una */
export const findCategory = (text) => {
  const t = norm(text).trim();
  return CATEGORIES.find((c) => c.key === t || c.aliases.test(t));
};

/**
 * Filtra por categoría y ordena por precio por unidad o cada 100 ml (los gramos cuentan igual).
 * Los combos quedan afuera porque mezclan productos.
 */
export function rankCategory(offers, category) {
  const seen = new Set();
  return offers
    .filter((o) => {
      const t = norm(o.title);
      const k = `${o.url}|${o.title}`;
      if (!(o.price > 0) || seen.has(k)) return false;
      seen.add(k);
      return category.must.every((re) => re.test(t)) && !category.exclude?.test(t) && !COMBO.test(t);
    })
    .map((o) => {
      const m = parseMeasure(o.title);
      let perUnit = null;
      if (m && category.unit === 'u' && m.kind === 'u') perUnit = o.price / m.qty;
      if (m && category.unit !== 'u' && m.kind !== 'u') perUnit = o.price / (m.qty * 10);
      return {
        ...o,
        listPrice: o.listPrice > o.price * 3 ? null : o.listPrice,
        perUnit,
        unitLabel: category.unit,
      };
    })
    .sort((a, b) => (a.perUnit ?? Infinity) - (b.perUnit ?? Infinity) || a.price - b.price);
}
