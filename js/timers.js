// Kooktimers: tijden in een stap ("bak 20 minuten") worden knoppen die een timer starten.
// De timers lopen door als je het scherm wisselt, staan in een balkje rechtsonder,
// houden het scherm aan zolang ze lopen en blijven piepen tot je ze wegtikt.

import { tik } from './gebaren.js';

const OPSLAG = 'recepten.timers';
let timers = load();
let audio = null;
let wakeLock = null;
let klok = null;
let balk = null;

function load() {
  try { return JSON.parse(localStorage.getItem(OPSLAG) || '[]').filter((t) => t.eind > Date.now() - 3600e3); } catch { return []; }
}
const bewaar = () => localStorage.setItem(OPSLAG, JSON.stringify(timers));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- tijden in een tekst vinden ----------
const WOORDEN = { 'een half': 0.5, 'een halve': 0.5, half: 0.5, halve: 0.5, een: 1, 'één': 1, anderhalf: 1.5, twee: 2, drie: 3, vier: 4, vijf: 5, zes: 6, acht: 8, tien: 10, twintig: 20 };
const TIJD = /(\d+(?:[.,]5)?|een halve?|halve?|één|een|anderhalf|twee|drie|vier|vijf|zes|acht|tien|twintig)[\s\u00a0]*(?:(?:-|–|tot|à|a)[\s\u00a0]*(\d+)[\s\u00a0]*)?(minuten|minuut|min\b|uur|uren|kwartier|seconden|sec\b)/gi;

export function tijdenIn(tekst) {
  const uit = [];
  for (const m of String(tekst).matchAll(TIJD)) {
    let n = WOORDEN[m[1].toLowerCase()] ?? parseFloat(m[1].replace(',', '.'));
    if (m[2]) n = +m[2]; // "15-20 minuten": neem de langste tijd, je kunt altijd eerder kijken
    const e = m[3].toLowerCase();
    const sec = e.startsWith('u') ? n * 3600 : e === 'kwartier' ? n * 900 : e.startsWith('sec') ? n : n * 60;
    if (sec >= 10 && sec <= 8 * 3600) uit.push({ sec: Math.round(sec), label: m[0].replace(/[\s\u00a0]+/g, ' '), plek: m.index, lengte: m[0].length });
  }
  return uit;
}

// Al ge-escapete HTML-tekst: zet om elke tijd een tikbare knop.
export function tijdKnoppen(html, titel = '') {
  return html.replace(TIJD, (stuk) => {
    const [t] = tijdenIn(stuk);
    if (!t) return stuk;
    return `<button type="button" class="tijd" data-timer="${t.sec}" data-label="${esc(t.label)}" data-titel="${esc(titel)}" aria-label="Timer ${esc(t.label)} starten">`
      + `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/></svg>${stuk}</button>`;
  });
}

// ---------- geluid ----------
// iOS laat pas geluid toe na een aanraking; daarom maken we het geluid klaar bij het starten.
function maakGeluidKlaar() {
  try {
    audio ||= new AudioContext();
    if (audio.state === 'suspended') audio.resume();
  } catch { audio = null; }
}
function piep() {
  if (!audio) return;
  try {
    if (audio.state === 'suspended') audio.resume();
    const nu = audio.currentTime;
    [0, 0.22, 0.44, 0.9, 1.12, 1.34].forEach((d) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = 'triangle';
      o.frequency.value = d < 0.8 ? 988 : 1319;
      g.gain.setValueAtTime(0.0001, nu + d);
      g.gain.exponentialRampToValueAtTime(0.45, nu + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, nu + d + 0.18);
      o.connect(g); g.connect(audio.destination);
      o.start(nu + d); o.stop(nu + d + 0.2);
    });
  } catch { /* geen geluid mogelijk */ }
}

// ---------- scherm aan houden ----------
const iemandNodig = new Set(); // 'timers' en/of 'kookstand'
async function zetWakeLock() {
  const nodig = iemandNodig.size > 0 && document.visibilityState === 'visible';
  if (nodig && (!wakeLock || wakeLock.released)) {
    try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { wakeLock = null; }
  } else if (!nodig && wakeLock && !wakeLock.released) {
    wakeLock.release().catch(() => {});
    wakeLock = null;
  }
  document.dispatchEvent(new CustomEvent('schermaan', { detail: schermBlijftAan() }));
}
export const schermBlijftAan = () => !!wakeLock && !wakeLock.released;
export function houdSchermAan(wie, aan) {
  if (aan) iemandNodig.add(wie); else iemandNodig.delete(wie);
  zetWakeLock();
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { wakeLock = null; zetWakeLock(); werkBij(); }
});

// ---------- timers ----------
export const timersLopen = () => timers.length > 0;
export function startTimer({ sec, label, titel = '' }) {
  maakGeluidKlaar();
  timers.push({ id: Math.random().toString(36).slice(2, 8), eind: Date.now() + sec * 1000, duur: sec, label, titel, gemeld: false });
  bewaar();
  werkBij();
}

function stop(id) {
  timers = timers.filter((t) => t.id !== id);
  bewaar();
  werkBij();
}

function rest(t) { return Math.max(0, Math.ceil((t.eind - Date.now()) / 1000)); }
function klokTekst(s) {
  const u = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = String(s % 60).padStart(2, '0');
  return u ? `${u}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

function werkBij() {
  houdSchermAanVoorTimers();
  if (!balk) return;
  const lopend = timers.length > 0;
  balk.hidden = !lopend;
  if (!lopend) { clearInterval(klok); klok = null; return; }
  klok ||= setInterval(werkBij, 1000);

  let piepen = false;
  for (const t of timers) {
    if (rest(t) === 0 && !t.gemeld) { t.gemeld = true; t.klaarOm = Date.now(); bewaar(); }
    // blijf piepen (elke 4 seconden, max. 2 minuten) tot de timer weggetikt wordt
    if (t.gemeld && Date.now() - t.klaarOm < 120e3 && Date.now() - (t.gepiept || 0) >= 3900) { t.gepiept = Date.now(); piepen = true; }
  }
  if (piepen && document.visibilityState === 'visible') { piep(); tik(); }

  // alleen opnieuw opbouwen als er iets verandert, anders gaat een tik tijdens het verversen verloren
  const sleutel = timers.map((t) => t.id + (rest(t) === 0 ? '!' : '')).join();
  if (balk.dataset.sleutel !== sleutel) {
    balk.dataset.sleutel = sleutel;
    balk.innerHTML = timers.map((t) => `<button class="timer ${rest(t) === 0 ? 'af' : ''}" data-stop="${t.id}" aria-label="${rest(t) === 0 ? 'Timer klaar, tik om te stoppen' : 'Timer stoppen'}">
      <span class="timer-tekst"><small>${esc(t.titel || 'Timer')}</small><span>${esc(t.label)}</span></span>
      <b></b><i aria-hidden="true">✕</i>
    </button>`).join('');
  }
  timers.forEach((t, i) => {
    const k = balk.children[i];
    const r = rest(t);
    k.style.setProperty('--deel', t.duur ? Math.min(1, 1 - r / t.duur) : 1);
    k.querySelector('b').textContent = r === 0 ? 'Klaar!' : klokTekst(r);
  });
}
function houdSchermAanVoorTimers() {
  const lopend = timers.some((t) => rest(t) > 0 || Date.now() - (t.klaarOm || 0) < 120e3);
  if (lopend !== iemandNodig.has('timers')) houdSchermAan('timers', lopend);
}

export function zetTimersOp() {
  balk = document.createElement('div');
  balk.id = 'timers';
  balk.hidden = true;
  balk.setAttribute('aria-live', 'polite');
  document.body.append(balk);
  balk.addEventListener('click', (e) => {
    const k = e.target.closest('[data-stop]');
    if (!k) return;
    const t = timers.find((x) => x.id === k.dataset.stop);
    if (t && rest(t) > 0 && !confirm(`Timer “${t.label}” stoppen?`)) return;
    stop(k.dataset.stop);
  });
  // overal in de app: tik op een tijd = timer starten
  document.addEventListener('click', (e) => {
    const k = e.target.closest('[data-timer]');
    if (!k) return;
    e.stopPropagation();
    startTimer({ sec: +k.dataset.timer, label: k.dataset.label, titel: k.dataset.titel });
    tik();
    k.classList.add('gestart');
    setTimeout(() => k.classList.remove('gestart'), 700);
  }, true);
  werkBij();
}
