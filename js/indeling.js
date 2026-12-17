// Geplakte tekst (bijv. via iOS Live Tekst uit een kookboekfoto) indelen in een receptvoorstel.

import { leesRegel } from './ingr.js';

const KOP_ING = /^(ingredi[eë]nt(en)?|benodigdheden|nodig|boodschappen)\b[:\s]*$/i;
const KOP_BER = /^(bereiding(swijze)?|werkwijze|zo maak je het|aan de slag|instructies|methode)\b[:\s]*$/i;
const PERSONEN = /(\d+)\s*(personen|pers\.?|porties|persoon)/i;

function lijktIngredient(r) {
  if (r.length > 70) return false;
  const i = leesRegel(r);
  return !!(i && (i.hoeveelheid !== null || i.eenheid));
}

export function deelIn(tekst) {
  const regels = tekst.split(/\r?\n/).map((r) => r.trim()).filter(Boolean);
  const uit = { titel: '', personen: null, ingredienten: [], stappen: [] };
  if (!regels.length) return uit;

  let modus = null; // 'ing' | 'ber' | null
  const losse = [];
  for (const r of regels) {
    const p = r.match(PERSONEN);
    if (p && r.length < 40) { uit.personen = +p[1]; continue; }
    if (KOP_ING.test(r)) { modus = 'ing'; continue; }
    if (KOP_BER.test(r)) { modus = 'ber'; continue; }
    if (!uit.titel && !modus && !lijktIngredient(r) && r.length < 80) { uit.titel = r; continue; }
    if (modus === 'ing') {
      // lange zin midden in de ingrediëntenlijst: vermoedelijk begin van de bereiding
      if (r.length > 90 && !lijktIngredient(r)) { modus = 'ber'; uit.stappen.push(r); }
      else uit.ingredienten.push(r);
    } else if (modus === 'ber') uit.stappen.push(r);
    else losse.push(r);
  }
  // zonder kopjes: korte regels met getal/eenheid = ingrediënt, de rest = bereiding
  for (const r of losse) (lijktIngredient(r) ? uit.ingredienten : uit.stappen).push(r);

  uit.stappen = voegZinnenSamen(uit.stappen);
  return uit;
}

// Live Tekst breekt alinea's op regelbreedte af; plak regels aan elkaar tot een zin eindigt.
function voegZinnenSamen(regels) {
  const stappen = [];
  let huidig = '';
  for (let r of regels) {
    r = r.replace(/^(\d+[.)]|stap\s*\d+[.:]?)\s*/i, (m) => { if (huidig) { stappen.push(huidig); huidig = ''; } return ''; });
    // afgebroken woord ("er-" + "bovenop") weer aan elkaar
    if (/[a-zà-ÿ]-$/.test(huidig) && /^[a-zà-ÿ]/.test(r)) huidig = huidig.slice(0, -1) + r;
    else huidig = huidig ? `${huidig} ${r}` : r;
    if (/[.!?]$/.test(r)) { stappen.push(huidig); huidig = ''; }
  }
  if (huidig) stappen.push(huidig);
  return stappen;
}

// Recept als JSON (bijv. van de opdracht "Recept herkennen" met Apple Intelligence).
// Geeft null als de tekst geen herkenbaar recept-JSON is.
export function leesReceptJson(tekst) {
  if (!tekst) return null;
  const begin = tekst.indexOf('{');
  const eind = tekst.lastIndexOf('}');
  if (begin < 0 || eind <= begin) return null;
  let o;
  try { o = JSON.parse(tekst.slice(begin, eind + 1)); } catch { return null; }
  if (!o || typeof o !== 'object') return null;
  const lijst = (x) => (Array.isArray(x) ? x : typeof x === 'string' ? x.split('\n') : [])
    .map((s) => (typeof s === 'string' ? s : s?.tekst || s?.text || s?.naam || '')).map((s) => String(s).trim()).filter(Boolean);
  const getal = (x) => { const n = parseInt(x, 10); return Number.isFinite(n) && n > 0 ? n : null; };
  const r = {
    titel: String(o.titel || o.title || o.naam || '').trim(),
    personen: getal(o.personen ?? o.porties ?? o.servings),
    tijd: getal(o.tijd ?? o.bereidingstijd ?? o.minuten),
    categorie: String(o.categorie || '').trim(),
    tags: lijst(o.tags).map((t) => t.toLowerCase()),
    beschrijving: String(o.beschrijving || o.omschrijving || '').trim(),
    ingredienten: lijst(o.ingredienten || o['ingrediënten'] || o.ingredients),
    stappen: lijst(o.stappen || o.bereiding || o.instructies || o.steps),
    bron: String(typeof o.bron === 'object' ? o.bron?.naam || '' : o.bron || '').trim(),
  };
  if (!r.titel && !r.ingredienten.length && !r.stappen.length) return null;
  return r;
}

// Leesbare tekstversie (voor in het tekstvak), die deelIn() ook weer kan lezen.
export function receptAlsTekst(r) {
  return [
    r.titel,
    r.personen ? `${r.personen} personen` : '',
    '', 'Ingrediënten', ...r.ingredienten,
    '', 'Bereiding', ...r.stappen,
  ].filter((x, i, a) => x !== '' || a[i - 1] !== '').join('\n').trim();
}
