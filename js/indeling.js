// Tekst van een recept (uit een foto of geplakt) indelen in titel, ingrediënten en bereiding.

import { leesRegel } from './ingr.js';

const KOP_ING = /^(ingredi[eë]nt(en)?|benodigdheden|boodschappen|wat (heb|je) (je )?nodig|je hebt nodig|nodig( voor)?|dit heb je nodig)\b[^a-z]*$/i;
const KOP_BER = /^(bereiding(swijze)?|werkwijze|zo maak je (het|dit)|aan de slag|instructies|methode|bereiden|zo doe je het)\b[^a-z]*$/i;
const PERSONEN = /(?:voor\s+)?(\d+)\s*(personen|persoon|pers\b\.?|porties)/i;
const TIJD = /(?:(\d+)\s*(?:uur|u)\s*(?:en\s*)?)?(\d+)\s*(?:min(?:uten|\.)?)\b/i;
const RUIS = /^(\d{1,3}|[^\p{L}\d]+|.{0,30}\bkcal\b.{0,20}|energie.*|vet\s.*|eiwit.*|koolhydraten.*|www\..*|allerhande.*|scan.*qr.*)$/iu;

function lijktIngredient(r) {
  if (r.length > 70) return false;
  // genummerde stap: "1 Verwarm de oven…" (hoofdletter na het nummer, langere zin)
  if (/^\d+[.)]?\s+[A-ZÀ-Ý][a-zà-ÿ]/.test(r) && r.length > 25) return false;
  const i = leesRegel(r);
  return !!(i && (i.hoeveelheid !== null || i.eenheid));
}

// Voedingswaarde uit tijdschrifttekst, bijv. "BEVAT p.p. 485 kcal • 20 g eiwit • 16 g vet • 55 g koolhydraten"
// of "voedingswaarde per persoon 415 kcal, vet 29 g, koolhydraten 20 g, eiwit 18 g".
const VOEDINGSREGEL = /\d\s*kcal|kcal\s*\d|\d\s*g\s*(eiwit|vet|koolhydr)|(eiwit|vet|koolhydraten)\s*\d+[.,]?\d*\s*g/i;
export function leesVoeding(tekst) {
  const t = tekst.replace(/\s+/g, ' ');
  const i = t.search(/\d\s*kcal/i);
  if (i < 0) return null;
  const stuk = t.slice(Math.max(0, i - 40), i + 220);
  const getal = (x) => +x.replace(',', '.');
  const kcal = stuk.match(/(\d{2,4})\s*kcal/i);
  const v = { kcal: kcal ? +kcal[1] : null };
  for (const [k, woord] of [['eiwit', 'eiwit'], ['koolhydraten', 'koolhydra\\w*'], ['vet', 'vet']]) {
    const m = stuk.match(new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*g\\s*${woord}`, 'i')) || stuk.match(new RegExp(`${woord}\\s*:?\\s*(\\d+(?:[.,]\\d+)?)\\s*g`, 'i'));
    if (m) v[k] = getal(m[1]);
  }
  if (!v.kcal) return null;
  v.bron = 'recept';
  if (/p\.?\s?st\.?|per stuk/i.test(stuk)) v.per = 'stuk';
  return v;
}

export function deelIn(tekst) {
  const regels = tekst.split(/\r?\n/).map((r) => r.replace(/^[•·▪◦*-]\s*/, '').trim()).filter((r) => r && !RUIS.test(r));
  const uit = { titel: '', personen: null, tijd: null, ingredienten: [], stappen: [], voeding: leesVoeding(tekst) };
  if (!regels.length) return uit;

  let modus = null; // 'ing' | 'ber' | null
  const losse = [];
  for (const r of regels) {
    // korte regel met personen en/of tijd, bijv. "4 personen · 25 min" of "Bereidingstijd 30 minuten"
    const p = r.match(PERSONEN);
    const t = r.match(TIJD);
    const meta = r.length < 45 && (p || /tijd|bereid|·|\||^\d+\s*min/i.test(r));
    if (p && meta && !uit.personen) uit.personen = +p[1];
    if (t && meta && !uit.tijd) uit.tijd = (+(t[1] || 0)) * 60 + +t[2];
    if (meta && (p || t) && r.length < 32) continue;
    if (VOEDINGSREGEL.test(r) || /^(bevat|voedingswaarde)/i.test(r)) continue;
    if (KOP_ING.test(r)) { modus = 'ing'; continue; }
    if (KOP_BER.test(r)) { modus = 'ber'; continue; }
    if (!uit.titel && !modus && !lijktIngredient(r) && r.length < 80) { uit.titel = r; continue; }
    if (modus === 'ing') {
      // lange zin in de ingrediëntenlijst: vermoedelijk begin van de bereiding
      if (r.length > 70 && !lijktIngredient(r)) { modus = 'ber'; uit.stappen.push(r); }
      else uit.ingredienten.push(r);
    } else if (modus === 'ber') uit.stappen.push(r);
    else losse.push(r);
  }
  // zonder kopjes: korte regels met getal/eenheid = ingrediënt, de rest = bereiding
  for (const r of losse) (lijktIngredient(r) ? uit.ingredienten : uit.stappen).push(r);

  uit.ingredienten = voegIngredientenSamen(uit.ingredienten);
  uit.stappen = voegZinnenSamen(uit.stappen);
  return uit;
}

// Een afgebroken ingrediëntregel (zonder getal, begint met kleine letter) hoort bij de vorige.
function voegIngredientenSamen(regels) {
  const uit = [];
  for (const r of regels) {
    const vorige = uit[uit.length - 1] || '';
    if (uit.length && r.length < 40 && (/[,(]$/.test(vorige) || /^(\(|of |en |in )/.test(r) || (/\([^)]*$/.test(vorige)))) {
      uit[uit.length - 1] += ' ' + r;
    } else uit.push(r);
  }
  return uit;
}

// Tekstherkenning breekt alinea's af op regelbreedte; plak regels aan elkaar tot een zin eindigt.
function voegZinnenSamen(regels) {
  const stappen = [];
  let huidig = '';
  for (let r of regels) {
    r = r.replace(/^(\d+[.)]?|[Ss]tap\s*\d+[.:]?)\s+(?=[A-ZÀ-Ý])/, () => { if (huidig) { stappen.push(huidig); huidig = ''; } return ''; });
    // afgebroken woord ("er-" + "bovenop") weer aan elkaar
    if (/[a-zà-ÿ]-$/.test(huidig) && /^[a-zà-ÿ]/.test(r)) huidig = huidig.slice(0, -1) + r;
    else huidig = huidig ? `${huidig} ${r}` : r;
    if (/[.!?]$/.test(r)) { stappen.push(huidig); huidig = ''; }
  }
  if (huidig) stappen.push(huidig);
  return stappen;
}

// Soort (categorie) raden uit titel, beschrijving en ingrediënten. Geeft '' als het niet duidelijk is;
// de gebruiker kan de soort daarna altijd wijzigen.
const SOORTEN = [
  ['Soep', /soep|bouillon|potage|velout[eé]|gazpacho|minestrone|chowder|bisque|ramen\b|pho\b/],
  ['Salade', /salade|slaatje|\bsla\b|coleslaw|tabouleh|taboul[eé]/],
  ['Nagerecht', /tiramisu|mousse|pudding|\bijs\b|ijsje|parfait|panna ?cotta|cr[eè]me br[uû]l[eé]e|toetje|dessert|sorbet|bavarois|trifle|crumble|vla\b|clafoutis|semifreddo|profiterole|sabayon|zabaglione/],
  ['Ontbijt & lunch', /ontbijt|lunch|pannenkoek|wentelteef|omelet|shakshuka|granola|muesli|smoothie|tosti|sandwich|broodje|\bwrap|poffertjes|roerei|gebakken ei|overnight oats|havermout|yoghurt/],
  ['Bakken', /taart|cake|brood|koek|muffin|brownie|scone|focaccia|\bbol(len|letjes)?\b|gebak|tulband|cupcake|wafel|baguette|ciabatta|croissant|bladerdeeg|kaneelbroodjes|stol\b|cheesecake|cookie/],
  ['Voorgerecht', /crostini|bruschetta|carpaccio|borrel|hapje|\bdip\b|tapenade|hummus|houmous|pat[eé]\b|terrine|amuse|voorgerecht|tartaar|ceviche|antipasti|tapas|bitterbal|toastje/],
  ['Hoofdgerecht', /pasta|spaghetti|lasagne|risotto|stoof|stamppot|curry|ovenschotel|gehakt|\bkip|kipfilet|\bvis\b|zalm|kabeljauw|biefstuk|tajine|\bwok|nasi|bami|schnitzel|burger|pizza|hachee|goulash|chili|ragout|paella|quiche|ovengerecht|lamsbout|varkenshaas|saté|sat[eé]\b/],
  ['Bijgerecht', /aardappel|puree|krieltjes|frites|gratin|rijst\b|couscous|bulgur|groenten?\b|bijgerecht|spruitjes|witlof|rode kool|zuurkool/],
];

export function raadSoort({ titel = '', beschrijving = '', ingredienten = [] } = {}) {
  const klein = (s) => String(s || '').toLowerCase();
  // eerst de titel (meest zeker), dan de beschrijving
  for (const tekst of [klein(titel), klein(beschrijving)]) {
    if (!tekst) continue;
    for (const [soort, re] of SOORTEN) if (re.test(tekst)) return soort;
  }
  // geen aanwijzing in de tekst: veel bakingrediënten = Bakken
  const ing = ingredienten.map((i) => klein(typeof i === 'string' ? i : i?.naam)).join(' ');
  if (/bloem|zelfrijzend|bakpoeder|gist/.test(ing) && /boter/.test(ing) && /suiker/.test(ing)) return 'Bakken';
  return '';
}
