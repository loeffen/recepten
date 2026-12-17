// Ingrediënten: tekstregel <-> { hoeveelheid, tot, eenheid, naam } en omrekenen naar aantal personen.

const SYNONIEMEN = {
  g: ['g', 'gr', 'gr.', 'gram', 'grams'],
  kg: ['kg', 'kilo', 'kilogram'],
  mg: ['mg'],
  ml: ['ml', 'milliliter'],
  cl: ['cl', 'centiliter'],
  dl: ['dl', 'deciliter'],
  l: ['l', 'liter', 'ltr'],
  el: ['el', 'el.', 'eetlepel', 'eetlepels', 'eetl', 'eetl.', 'tbsp', 'tablespoon', 'tablespoons'],
  tl: ['tl', 'tl.', 'theelepel', 'theelepels', 'theel', 'theel.', 'tsp', 'teaspoon', 'teaspoons'],
  snufje: ['snufje', 'snufjes', 'snuf', 'snuifje'],
  mespunt: ['mespunt', 'mespuntje', 'mespuntjes'],
  scheutje: ['scheut', 'scheutje', 'scheutjes'],
  stuks: ['stuk', 'stuks', 'st', 'st.'],
  teen: ['teen', 'teentje', 'teentjes', 'tenen'],
  blik: ['blik', 'blikje', 'blikken', 'blikjes'],
  pak: ['pak', 'pakje', 'pakken', 'pakjes'],
  zakje: ['zak', 'zakje', 'zakjes', 'zakken'],
  bos: ['bos', 'bosje', 'bosjes'],
  takje: ['takje', 'takjes', 'tak', 'takken'],
  plak: ['plak', 'plakje', 'plakjes', 'plakken'],
  kopje: ['kop', 'kopje', 'kopjes', 'cup', 'cups'],
  handje: ['handje', 'handjes', 'handvol'],
};

export const EENHEDEN = Object.keys(SYNONIEMEN);
const NAAR_EENHEID = {};
for (const [e, lijst] of Object.entries(SYNONIEMEN)) for (const s of lijst) NAAR_EENHEID[s] = e;

const BREUKEN = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 };
// 'een snufje' blijft een snufje, ook voor meer personen
const NIET_SCHALEN = new Set(['snufje', 'mespunt', 'scheutje']);
const DECIMAAL = new Set(['g', 'kg', 'mg', 'ml', 'cl', 'dl', 'l']);

const GETAL = '(?:\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:[.,]\\d+)?\\s*[½¼¾⅓⅔⅛]?|[½¼¾⅓⅔⅛])';
const REGEL = new RegExp(`^(?:ca\\.?|circa|ongeveer|±)?\\s*(${GETAL})(?:\\s*(?:-|–|tot|à)\\s*(${GETAL}))?\\s*(.*)$`, 'i');

export function leesGetal(t) {
  if (!t) return null;
  t = t.trim();
  let m;
  if ((m = t.match(/^(\d+)\s+(\d+)\/(\d+)$/))) return +m[1] + m[2] / m[3];
  if ((m = t.match(/^(\d+)\/(\d+)$/))) return m[1] / m[2];
  if ((m = t.match(/^(\d+(?:[.,]\d+)?)?\s*([½¼¾⅓⅔⅛])?$/))) {
    const heel = m[1] ? parseFloat(m[1].replace(',', '.')) : 0;
    return heel + (m[2] ? BREUKEN[m[2]] : 0);
  }
  return null;
}

// Eén tekstregel naar een ingrediënt. Een regel die eindigt op ':' is een kopje ("Voor de saus:").
export function leesRegel(regel) {
  let t = regel.replace(/^[\s•\-–*·▪︎◦]+/, '').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  if (/:$/.test(t) && t.length < 60) return { kop: t.replace(/:$/, '').trim() };
  // bekende leesfouten van tekstherkenning: "1ui" → "1 ui", "11 bouillon" (= "1 l") → "1 l bouillon"
  t = t.replace(/^(\d+(?:[.,]\d+)?)([a-zA-Zé]{2,})/, '$1 $2');
  t = t.replace(/^(\d+)1\s+(?=(?:groente|kippen|runder|vis)?(?:bouillon|melk|water|wijn|room|bier|sap|fond)\b)/i, '$1 l ');
  const ing = { hoeveelheid: null, tot: null, eenheid: '', naam: t };
  const m = t.match(REGEL);
  let rest = t;
  if (m) {
    ing.hoeveelheid = leesGetal(m[1]);
    ing.tot = m[2] ? leesGetal(m[2]) : null;
    rest = m[3];
  }
  // eenheid: los woord of direct aan het getal vast ("200g")
  const em = rest.match(/^([a-zA-Zé.]+)(?:\s+|$)(.*)$/);
  if (em) {
    const kandidaat = em[1].toLowerCase();
    const eenheid = NAAR_EENHEID[kandidaat];
    // losse 'l', 'g' en 'st' alleen na een getal, anders is het waarschijnlijk een woord
    if (eenheid && (ing.hoeveelheid !== null || kandidaat.length > 2)) {
      ing.eenheid = eenheid;
      rest = em[2];
    }
  }
  rest = rest.replace(/^(van|of)\s+/i, '').trim();
  ing.naam = rest || t;
  if (ing.hoeveelheid === null && !ing.eenheid) ing.naam = t;
  return ing;
}

export const leesRegels = (tekst) => tekst.split('\n').map(leesRegel).filter(Boolean);

function rondAf(n, eenheid) {
  if (DECIMAAL.has(eenheid)) {
    if (n >= 100) return Math.round(n / 5) * 5;
    if (n >= 10) return Math.round(n);
    return Math.round(n * 10) / 10;
  }
  return n;
}

export function toonGetal(n, eenheid = '') {
  if (n === null || n === undefined) return '';
  n = rondAf(n, eenheid);
  if (DECIMAAL.has(eenheid)) return String(n).replace('.', ',');
  const heel = Math.floor(n + 0.02);
  const rest = n - heel;
  const opties = [[0, ''], [0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'], [0.75, '¾'], [1, '']];
  for (const [w, teken] of opties) {
    if (Math.abs(rest - w) < 0.05) {
      const h = w === 1 ? heel + 1 : heel;
      return (h ? String(h) : '') + teken || '0';
    }
  }
  return String(Math.round(n * 10) / 10).replace('.', ',');
}

// Grote hoeveelheden omzetten (1500 g -> 1,5 kg)
function normaliseer(h, eenheid) {
  if (h === null) return [h, eenheid];
  if (eenheid === 'g' && h >= 1000) return [h / 1000, 'kg'];
  if (eenheid === 'ml' && h >= 1000) return [h / 1000, 'l'];
  if (eenheid === 'kg' && h < 1) return [h * 1000, 'g'];
  if (eenheid === 'l' && h < 1) return [h * 1000, 'ml'];
  return [h, eenheid];
}

export function schaal(ing, factor) {
  if (ing.kop || ing.hoeveelheid === null || factor === 1 || NIET_SCHALEN.has(ing.eenheid)) return { ...ing };
  let [h, e] = normaliseer(ing.hoeveelheid * factor, ing.eenheid);
  const tot = ing.tot !== null && ing.tot !== undefined ? ing.tot * factor * (h / (ing.hoeveelheid * factor)) : null;
  return { ...ing, hoeveelheid: h, tot, eenheid: e };
}

export function toonHoeveelheid(ing) {
  if (ing.hoeveelheid === null || ing.hoeveelheid === undefined) return ing.eenheid || '';
  let t = toonGetal(ing.hoeveelheid, ing.eenheid);
  if (ing.tot) t += '–' + toonGetal(ing.tot, ing.eenheid);
  if (ing.eenheid && ing.eenheid !== 'stuks') t += ' ' + ing.eenheid;
  return t;
}

export function regelTekst(ing) {
  if (ing.kop) return ing.kop + ':';
  const h = toonHoeveelheid(ing);
  return h ? `${h} ${ing.naam}` : ing.naam;
}

// Voor de boodschappenlijst: gelijke ingrediënten met dezelfde eenheid optellen.
export function sleutelVan(ing) {
  return `${(ing.naam || '').toLowerCase().trim()}|${ing.eenheid || ''}`;
}
