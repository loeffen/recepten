// Receptenapp – schermen en navigatie.

import { instellingen, bewaarInstellingen, wisInstellingen, isIngesteld } from './instellingen.js';
import * as gh from './gh.js';
import * as data from './data.js';
import * as db from './db.js';
import { leesRegel, leesRegels, regelTekst, schaal, toonHoeveelheid, sleutelVan } from './ingr.js';
import { deelIn, leesReceptJson, receptAlsTekst } from './indeling.js';
import { maakKookboek } from './kookboek.js';

const VERSIE = '1.2.0';
export const CATEGORIEEN = ['Voorgerecht', 'Hoofdgerecht', 'Bijgerecht', 'Soep', 'Salade', 'Nagerecht', 'Bakken', 'Ontbijt & lunch', 'Overig'];

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const normaal = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const kop = $('#kop');
const inhoud = $('#inhoud');

let opruimen = []; // functies die bij het verlaten van een scherm draaien
let concept = null; // receptvoorstel uit import/plakken, voor het bewerkscherm
const personenKeuze = new Map();

// ---------- algemeen ----------
let meldTimer;
export function meld(tekst, fout = false) {
  const m = $('#melding');
  m.textContent = tekst;
  m.className = 'zichtbaar' + (fout ? ' fout' : '');
  clearTimeout(meldTimer);
  meldTimer = setTimeout(() => (m.className = ''), fout ? 6000 : 3000);
}

function zetKop({ titel = '', terug = null, acties = '' }) {
  kop.innerHTML = `
    ${terug ? `<a class="knop terug" href="${terug}" aria-label="Terug"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg><span>Terug</span></a>` : ''}
    <h1>${esc(titel)}</h1>
    <div class="kop-acties">${acties}</div>`;
}

const bezigKnop = (knop, tekst) => {
  const oud = knop.innerHTML;
  knop.disabled = true;
  knop.innerHTML = `<span class="draaier"></span> ${esc(tekst)}`;
  return () => { knop.disabled = false; knop.innerHTML = oud; };
};

function laadFotos(root = inhoud) {
  const imgs = $$('img[data-foto]', root);
  if (!imgs.length) return;
  const zet = (img) => {
    const pad = img.dataset.foto;
    img.removeAttribute('data-foto');
    data.fotoUrl(pad).then((u) => { if (u) img.src = u; else img.closest('.foto')?.classList.add('leeg'); })
      .catch(() => img.closest('.foto')?.classList.add('leeg'));
  };
  if (!('IntersectionObserver' in window)) return imgs.forEach(zet);
  const io = new IntersectionObserver((items) => {
    for (const it of items) if (it.isIntersecting) { io.unobserve(it.target); zet(it.target); }
  }, { rootMargin: '400px' });
  imgs.forEach((i) => io.observe(i));
  opruimen.push(() => io.disconnect());
}

function fotoBlok(r, klasse = '') {
  if (r.foto) return `<div class="foto ${klasse}"><img data-foto="${esc(r.foto)}" alt=""></div>`;
  return `<div class="foto leeg ${klasse}"><span>${esc((r.titel || '?').trim()[0] || '?')}</span></div>`;
}

// De browser mag de verloopdatum van de sleutel niet uit GitHub lezen; die vullen we zelf in.
const vervaldatum = () => { const v = instellingen().verloopt; return v ? new Date(v + 'T12:00:00') : null; };
const overEenJaar = () => { const d = new Date(); d.setFullYear(d.getFullYear() + 1); return d.toISOString().slice(0, 10); };

const tijdTekst = (min) => !min ? '' : min < 60 ? `${min} min` : `${Math.floor(min / 60)} u${min % 60 ? ' ' + (min % 60) + ' min' : ''}`;

function datumTekst(iso) {
  try { return new Date(iso).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' }); } catch { return ''; }
}

// ---------- navigatie ----------
function route() {
  const delen = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  return { naam: delen[0] || '', id: delen[1], sub: delen[2] };
}

async function toon() {
  opruimen.forEach((f) => f());
  opruimen = [];
  document.body.classList.remove('kookstand-aan');
  inhoud.onclick = inhoud.oninput = inhoud.onchange = inhoud.onsubmit = kop.onclick = null;
  const { naam, id, sub } = route();
  if (!isIngesteld() && naam !== 'instellen') { location.replace('#/instellen'); return; }
  const tab = { '': 'recepten', r: 'recepten', boodschappen: 'boodschappen', nieuw: 'nieuw', bewerk: 'nieuw', meer: 'meer', kookboek: 'meer', instellen: 'meer' }[naam];
  $$('#tabs a').forEach((a) => a.classList.toggle('actief', a.dataset.tab === tab));
  document.body.dataset.scherm = naam || 'lijst';
  window.scrollTo(0, 0);
  try {
    if (naam === 'instellen') return schermInstellen();
    if (naam === '') return schermLijst();
    if (naam === 'r' && sub === 'koken') return schermKookstand(id);
    if (naam === 'r') return schermRecept(id);
    if (naam === 'bewerk') return schermBewerk(id);
    if (naam === 'nieuw') return schermNieuw();
    if (naam === 'boodschappen') return schermBoodschappen();
    if (naam === 'meer') return schermMeer();
    if (naam === 'kookboek') return schermKookboek();
    location.replace('#/');
  } catch (e) {
    console.error(e);
    inhoud.innerHTML = `<p class="leeg-tekst">Er ging iets mis: ${esc(e.message)}</p>`;
  }
}

function telBoodschappen() {
  const n = data.staat.boodschappen.items.filter((i) => !i.gedaan).length;
  const b = $('#tabs .teller');
  b.hidden = !n;
  b.textContent = n;
}
data.opWijziging(telBoodschappen);

// ---------- instellen (sleutel) ----------
function schermInstellen() {
  const s = instellingen();
  const eerste = !s.token;
  zetKop({ titel: eerste ? 'Welkom' : 'Sleutel', terug: eerste ? null : '#/meer' });
  inhoud.innerHTML = `
    <div class="smal">
      ${eerste ? `<div class="welkom">
        <img src="icons/icon.svg" alt="" width="72" height="72">
        <h2>Onze recepten</h2>
        <p>De recepten staan veilig in een privé opslag. Vul één keer per apparaat de sleutel in; daarna onthoudt dit apparaat hem.</p>
      </div>` : ''}
      <form id="instel" class="formulier" autocomplete="off">
        <label>Je naam <small>(komt bij notities en in de geschiedenis)</small>
          <input name="naam" value="${esc(s.naam)}" placeholder="Bijv. Leon" autocapitalize="words" required>
        </label>
        <label>Sleutel
          <input name="token" type="password" value="${esc(s.token)}" placeholder="github_pat_…" autocapitalize="off" autocorrect="off" spellcheck="false" required>
        </label>
        <label>Sleutel geldig tot <small>(zoals bij het aanmaken gekozen; de app waarschuwt een maand van tevoren)</small>
          <input name="verloopt" type="date" value="${esc(s.verloopt || overEenJaar())}">
        </label>
        <details>
          <summary>Geavanceerd</summary>
          <label>Eigenaar <input name="eigenaar" value="${esc(s.eigenaar)}" autocapitalize="off"></label>
          <label>Opslag (repo) <input name="repo" value="${esc(s.repo)}" autocapitalize="off"></label>
        </details>
        <button class="knop hoofd groot" type="submit">Verbinden</button>
        <p class="fouttekst" hidden></p>
      </form>
      <p class="hulp">De sleutel begint met <code>github_pat_</code>. Tip: stuur hem via AirDrop of Notities naar dit apparaat en plak hem hier. Gebruik je de app vanaf het beginscherm? Vul de sleutel dan ook dáár in; Safari en de beginscherm-app onthouden dit los van elkaar.</p>
    </div>`;
  $('#instel').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const fout = $('.fouttekst');
    fout.hidden = true;
    const oud = instellingen();
    const nieuw = bewaarInstellingen({
      naam: f.get('naam').trim(),
      token: f.get('token').trim(),
      verloopt: f.get('verloopt') || '',
      eigenaar: (f.get('eigenaar') || oud.eigenaar).trim(),
      repo: (f.get('repo') || oud.repo).trim(),
    });
    const klaar = bezigKnop(e.submitter || $('button[type=submit]'), 'Verbinden…');
    try {
      const info = await gh.repoInfo();
      if (!info.permissions?.push && info.permissions) throw new Error('Deze sleutel mag alleen lezen. Zet "Contents" op "Read and write".');
      bewaarInstellingen({ tak: info.default_branch || 'main' });
      if (oud.token && (oud.repo !== nieuw.repo || oud.eigenaar !== nieuw.eigenaar)) { await db.wisAlles(); location.hash = '#/'; location.reload(); return; }
      await data.synchroniseer();
      meld('Verbonden');
      location.hash = '#/';
    } catch (err) {
      bewaarInstellingen({ token: oud.token, verloopt: oud.verloopt });
      fout.textContent = err.message;
      fout.hidden = false;
      klaar();
    }
  };
}

// ---------- receptenlijst ----------
const filter = JSON.parse(sessionStorage.getItem('filter') || '{"zoek":"","cat":"","tag":"","sort":"naam"}');

function schermLijst() {
  zetKop({
    titel: 'Recepten',
    acties: `<button class="knop rond" data-actie="sync" aria-label="Vernieuwen"><svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.3 4.9L20 16"/><path d="M20 20v-4h-4"/></svg></button>`,
  });
  inhoud.innerHTML = `
    <div id="waarschuwing"></div>
    <div class="zoekbalk">
      <input type="search" id="zoek" placeholder="Zoek recept, ingrediënt of tag" value="${esc(filter.zoek)}" enterkeyhint="search">
      <select id="sort" aria-label="Sorteren">
        <option value="naam">A–Z</option>
        <option value="nieuw">Nieuwste</option>
        <option value="gewijzigd">Laatst gewijzigd</option>
      </select>
    </div>
    <div id="filters" class="chips"></div>
    <div id="lijst" class="raster"></div>`;
  $('#sort').value = filter.sort;
  const teken = () => tekenLijst();
  $('#zoek').oninput = (e) => { filter.zoek = e.target.value; teken(); };
  $('#sort').onchange = (e) => { filter.sort = e.target.value; teken(); };
  kop.onclick = async (e) => {
    if (!e.target.closest('[data-actie=sync]')) return;
    const k = e.target.closest('button');
    k.classList.add('draait');
    try { await data.synchroniseer(); meld('Bijgewerkt'); } catch (err) { meld(err.message, true); }
    k.classList.remove('draait');
  };
  inhoud.onclick = (e) => {
    const c = e.target.closest('[data-cat]');
    if (c) { filter.cat = filter.cat === c.dataset.cat ? '' : c.dataset.cat; teken(); }
    const t = e.target.closest('[data-tag]');
    if (t) { filter.tag = filter.tag === t.dataset.tag ? '' : t.dataset.tag; teken(); }
  };
  teken();
  opruimen.push(data.opWijziging(teken));
}

function zoekTekst(r) {
  return normaal([r.titel, r.categorie, ...(r.tags || []), r.bron?.naam, r.beschrijving,
    ...(r.ingredienten || []).map((i) => i.naam || i.kop), ...(r.notities || []).map((n) => n.tekst)].join(' '));
}

function tekenLijst() {
  sessionStorage.setItem('filter', JSON.stringify(filter));
  const alle = data.recepten();
  const termen = normaal(filter.zoek).split(/\s+/).filter(Boolean);
  let lijst = alle.filter((r) =>
    (!filter.cat || r.categorie === filter.cat) &&
    (!filter.tag || (r.tags || []).includes(filter.tag)) &&
    termen.every((t) => zoekTekst(r).includes(t)));
  if (filter.sort === 'nieuw') lijst.sort((a, b) => (b.aangemaakt || '').localeCompare(a.aangemaakt || ''));
  if (filter.sort === 'gewijzigd') lijst.sort((a, b) => (b.gewijzigd || '').localeCompare(a.gewijzigd || ''));

  const cats = CATEGORIEEN.filter((c) => alle.some((r) => r.categorie === c));
  const tags = [...new Set(alle.flatMap((r) => r.tags || []))].sort((a, b) => a.localeCompare(b, 'nl'));
  $('#filters').innerHTML =
    cats.map((c) => `<button class="chip ${filter.cat === c ? 'aan' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('') +
    (tags.length && cats.length ? '<span class="scheiding"></span>' : '') +
    tags.map((t) => `<button class="chip tag ${filter.tag === t ? 'aan' : ''}" data-tag="${esc(t)}">#${esc(t)}</button>`).join('');

  const verval = vervaldatum();
  const dagen = verval ? Math.round((verval - new Date()) / 864e5) : null;
  $('#waarschuwing').innerHTML = [
    dagen !== null && dagen < 30 ? `<p class="banner">De sleutel verloopt over ${dagen} dagen (${datumTekst(verval)}). Maak tijdig een nieuwe; zie Meer → Sleutel.</p>` : '',
    data.staat.fout && !data.staat.recepten.size ? `<p class="banner fout">${esc(data.staat.fout)}</p>` : '',
  ].join('');

  const el = $('#lijst');
  if (!alle.length) {
    el.innerHTML = data.staat.bezig || !data.staat.boom
      ? '<p class="leeg-tekst"><span class="draaier"></span> Recepten ophalen…</p>'
      : `<div class="leeg-tekst"><p>Nog geen recepten.</p><a class="knop hoofd" href="#/nieuw">Eerste recept toevoegen</a></div>`;
    return;
  }
  if (!lijst.length) { el.innerHTML = '<p class="leeg-tekst">Niets gevonden.</p>'; return; }
  el.innerHTML = lijst.map((r) => `
    <a class="kaart" href="#/r/${encodeURIComponent(r.id)}">
      ${fotoBlok(r)}
      <div class="kaart-tekst">
        <h3>${esc(r.titel)}</h3>
        <p>${[r.categorie, tijdTekst(r.tijd)].filter(Boolean).map(esc).join(' · ')}</p>
      </div>
    </a>`).join('');
  laadFotos(el);
}

// ---------- receptweergave ----------
function factorVoor(r) {
  const p = personenKeuze.get(r.id) ?? r.personen;
  return { p, factor: r.personen && p ? p / r.personen : 1 };
}

function ingredientenHtml(r, factor, afvinkbaar = false) {
  return (r.ingredienten || []).map((i, n) => {
    if (i.kop) return `<li class="kop">${esc(i.kop)}</li>`;
    const s = schaal(i, factor);
    return `<li ${afvinkbaar ? `data-ing="${n}"` : ''}><span class="hv">${esc(toonHoeveelheid(s))}</span><span class="nm">${esc(s.naam)}</span></li>`;
  }).join('');
}

function stappenHtml(r) {
  let n = 0;
  return (r.stappen || []).map((s) => /:$/.test(s) && s.length < 60
    ? `<li class="kop">${esc(s.replace(/:$/, ''))}</li>`
    : `<li><span class="nr">${++n}</span><p>${esc(s)}</p></li>`).join('');
}

function personenKnop(r, p) {
  if (!r.personen) return '';
  return `<div class="stapper" aria-label="Aantal personen">
    <button class="knop rond" data-actie="min" aria-label="Minder personen">−</button>
    <span><b>${p}</b> ${p === 1 ? 'persoon' : 'personen'}</span>
    <button class="knop rond" data-actie="plus" aria-label="Meer personen">+</button>
  </div>`;
}

function schermRecept(id) {
  const teken = () => {
    const r = data.recept(id);
    if (!r) {
      zetKop({ titel: '', terug: '#/' });
      inhoud.innerHTML = `<p class="leeg-tekst">${data.staat.bezig ? '<span class="draaier"></span> Laden…' : 'Dit recept bestaat niet (meer).'}</p>`;
      return;
    }
    const { p, factor } = factorVoor(r);
    zetKop({
      titel: r.titel, terug: '#/',
      acties: `<a class="knop" href="#/bewerk/${encodeURIComponent(id)}">Bewerken</a>`,
    });
    const bron = r.bron?.url
      ? `<a href="${esc(r.bron.url)}" target="_blank" rel="noopener">${esc(r.bron.naam || 'bron')}</a>`
      : esc(r.bron?.naam || '');
    inhoud.innerHTML = `
      <article class="recept">
        <div class="recept-kop">
          ${r.foto ? fotoBlok(r, 'groot') : ''}
          <div class="recept-info">
            <h1>${esc(r.titel)}</h1>
            <p class="meta">${[esc(r.categorie), esc(tijdTekst(r.tijd)), bron].filter(Boolean).join(' · ')}</p>
            ${r.tags?.length ? `<p class="chips">${r.tags.map((t) => `<span class="chip tag">#${esc(t)}</span>`).join('')}</p>` : ''}
            ${r.beschrijving ? `<p class="beschrijving">${esc(r.beschrijving)}</p>` : ''}
            <div class="knoppen">
              <a class="knop hoofd" href="#/r/${encodeURIComponent(id)}/koken">
                <svg viewBox="0 0 24 24"><path d="M4 11h16v2a7 7 0 0 1-7 7h-2a7 7 0 0 1-7-7v-2z"/><path d="M9 4c0 2 2 2 2 4M13 4c0 2 2 2 2 4"/></svg> Kookstand</a>
              <button class="knop" data-actie="boodschappen">
                <svg viewBox="0 0 24 24"><path d="M4 5h2l2 11h10l2-8H7"/><circle cx="9.5" cy="19.5" r="1.3"/><circle cx="16.5" cy="19.5" r="1.3"/></svg> Op de lijst</button>
            </div>
          </div>
        </div>
        <div class="recept-kolommen">
          <section class="ingredienten">
            <div class="sectie-kop"><h2>Ingrediënten</h2>${personenKnop(r, p)}</div>
            <ul class="ing-lijst">${ingredientenHtml(r, factor)}</ul>
          </section>
          <section class="bereiding">
            <h2>Bereiding</h2>
            <ol class="stappen">${stappenHtml(r)}</ol>
          </section>
        </div>
        <section class="notities">
          <h2>Notities</h2>
          ${(r.notities || []).map((n, i) => `
            <div class="notitie">
              <p>${esc(n.tekst)}</p>
              <small>${esc([n.door, datumTekst(n.datum)].filter(Boolean).join(' · '))}</small>
              <button class="knop klein licht" data-actie="wis-notitie" data-i="${i}" aria-label="Notitie verwijderen">×</button>
            </div>`).join('') || '<p class="zacht">Nog geen notities. Bijvoorbeeld: “volgende keer minder zout”.</p>'}
          <form class="notitie-nieuw">
            <textarea name="tekst" rows="2" placeholder="Notitie toevoegen…"></textarea>
            <button class="knop" type="submit">Bewaar</button>
          </form>
        </section>
      </article>`;
    laadFotos();
  };
  teken();
  opruimen.push(data.opWijziging(() => { if (!document.activeElement?.matches('textarea')) teken(); }));

  inhoud.onclick = async (e) => {
    const a = e.target.closest('[data-actie]')?.dataset.actie;
    const r = data.recept(id);
    if (!a || !r) return;
    if (a === 'min' || a === 'plus') {
      const { p } = factorVoor(r);
      personenKeuze.set(id, Math.max(1, p + (a === 'plus' ? 1 : -1)));
      teken();
    }
    if (a === 'boodschappen') kiesBoodschappen(r);
    if (a === 'wis-notitie') {
      if (!confirm('Deze notitie verwijderen?')) return;
      const kopie = structuredClone(r);
      kopie.notities.splice(+e.target.closest('[data-i]').dataset.i, 1);
      try { await data.bewaarRecept(kopie, { origineleSha: data.receptSha(id), forceer: true }); meld('Notitie verwijderd'); }
      catch (err) { meld(err.message, true); }
    }
  };
  inhoud.onsubmit = async (e) => {
    e.preventDefault();
    const tekst = e.target.tekst.value.trim();
    if (!tekst) return;
    const r = structuredClone(data.recept(id));
    r.notities = [...(r.notities || []), { tekst, door: instellingen().naam, datum: new Date().toISOString() }];
    const klaar = bezigKnop(e.target.querySelector('button'), 'Bewaren…');
    try {
      await data.bewaarRecept(r, { origineleSha: data.receptSha(id), forceer: true });
      meld('Notitie bewaard');
    } catch (err) { meld(err.message, true); klaar(); }
  };
}

// ---------- ingrediënten naar boodschappenlijst ----------
function kiesBoodschappen(r) {
  const { p, factor } = factorVoor(r);
  const items = (r.ingredienten || []).map((i, n) => ({ i: schaal(i, factor), n })).filter((x) => !x.i.kop);
  const v = $('#venster');
  v.innerHTML = `
    <form method="dialog" class="venster-inhoud">
      <h2>Op de boodschappenlijst</h2>
      <p class="zacht">${esc(r.titel)}${r.personen ? ` · ${p} personen` : ''}. Haal weg wat je al in huis hebt.</p>
      <ul class="keuzelijst">
        ${items.map(({ i, n }) => `<li><label><input type="checkbox" name="i" value="${n}" checked>
          <span class="hv">${esc(toonHoeveelheid(i))}</span> <span>${esc(i.naam)}</span></label></li>`).join('')}
      </ul>
      <div class="knoppen">
        <button class="knop" value="nee">Annuleren</button>
        <button class="knop hoofd" value="ja">Toevoegen</button>
      </div>
    </form>`;
  v.showModal();
  v.onclose = async () => {
    if (v.returnValue !== 'ja') return;
    const gekozen = $$('input[name=i]:checked', v).map((x) => +x.value);
    const nieuw = items.filter((x) => gekozen.includes(x.n)).map(({ i }) => ({
      id: Math.random().toString(36).slice(2, 10),
      naam: i.naam, hoeveelheid: i.hoeveelheid, eenheid: i.eenheid,
      sleutel: sleutelVan(i), recept: r.titel, gedaan: false,
    }));
    if (!nieuw.length) return;
    await data.wijzigBoodschappen({ soort: 'toevoegen', items: nieuw });
    meld(`${nieuw.length} ${nieuw.length === 1 ? 'ingrediënt' : 'ingrediënten'} op de lijst`);
  };
}

// ---------- kookstand ----------
async function schermKookstand(id) {
  const r = data.recept(id);
  if (!r) { location.replace('#/r/' + encodeURIComponent(id)); return; }
  document.body.classList.add('kookstand-aan');
  let stap = 0;
  const stappen = (r.stappen || []).filter((s) => !(/:$/.test(s) && s.length < 60));
  const afgevinkt = new Set();
  let toonIng = false;
  const timers = [];

  // scherm aan houden
  let wakeLock = null;
  const vraagWakeLock = async () => {
    try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { wakeLock = null; }
    const s = $('.wake');
    if (s) s.textContent = wakeLock ? 'Scherm blijft aan' : '';
  };
  const zichtbaar = () => { if (document.visibilityState === 'visible') vraagWakeLock(); };
  document.addEventListener('visibilitychange', zichtbaar);
  opruimen.push(() => { document.removeEventListener('visibilitychange', zichtbaar); wakeLock?.release?.(); });

  const tijdenIn = (tekst) => {
    const uit = [];
    const re = /(\d+(?:[.,]5)?|een half|half|een|anderhalf)\s*(?:(?:-|–|tot|à)\s*(\d+)\s*)?(minuten|minuut|min\b|uur|uren|kwartier|seconden)/gi;
    let m;
    while ((m = re.exec(tekst))) {
      const woorden = { 'een half': 0.5, half: 0.5, een: 1, anderhalf: 1.5 };
      let n = woorden[m[1].toLowerCase()] ?? parseFloat(m[1].replace(',', '.'));
      if (m[2]) n = +m[2];
      const eenheid = m[3].toLowerCase();
      const sec = eenheid.startsWith('uur') || eenheid === 'uren' ? n * 3600 : eenheid === 'kwartier' ? n * 900 : eenheid === 'seconden' ? n : n * 60;
      if (sec > 0 && sec <= 6 * 3600) uit.push({ sec, label: m[0] });
    }
    return uit;
  };

  const teken = () => {
    const { p, factor } = factorVoor(r);
    const tekst = stappen[stap] || 'Geen bereidingsstappen.';
    inhoud.innerHTML = `
      <div class="koken">
        <div class="koken-balk">
          <a class="knop" href="#/r/${encodeURIComponent(id)}">✕ Sluiten</a>
          <h1>${esc(r.titel)}</h1>
          <span class="wake zacht"></span>
          <button class="knop ing-knop" data-actie="ing">${toonIng ? 'Stappen' : 'Ingrediënten'}</button>
        </div>
        <div class="koken-vlak ${toonIng ? 'toon-ing' : ''}">
          <aside class="koken-ing">
            <div class="sectie-kop"><h2>Ingrediënten</h2>${personenKnop(r, p)}</div>
            <ul class="ing-lijst groot">${ingredientenHtml(r, factor, true)}</ul>
          </aside>
          <section class="koken-stap">
            <p class="stapnr">Stap ${stappen.length ? stap + 1 : 0} van ${stappen.length}</p>
            <p class="staptekst ${tekst.length > 260 ? 'lang' : ''}">${esc(tekst)}</p>
            <div class="timer-knoppen">${tijdenIn(tekst).map((t) => `<button class="knop" data-timer="${t.sec}" data-label="${esc(t.label)}">⏱ ${esc(t.label)}</button>`).join('')}</div>
            <div class="timers"></div>
          </section>
        </div>
        <div class="koken-nav">
          <button class="knop groot" data-actie="vorige" ${stap === 0 ? 'disabled' : ''}>‹ Vorige</button>
          <div class="puntjes">${stappen.map((_, i) => `<span class="${i === stap ? 'aan' : i < stap ? 'klaar' : ''}"></span>`).join('')}</div>
          <button class="knop hoofd groot" data-actie="volgende" ${stap >= stappen.length - 1 ? 'disabled' : ''}>Volgende ›</button>
        </div>
      </div>`;
    $$('[data-ing]').forEach((li) => li.classList.toggle('af', afgevinkt.has(li.dataset.ing)));
    $('.wake').textContent = wakeLock && !wakeLock.released ? 'Scherm blijft aan' : '';
    tekenTimers();
  };

  const tekenTimers = () => {
    const el = $('.timers');
    if (!el) return;
    el.innerHTML = timers.map((t, i) => {
      const rest = Math.max(0, Math.round((t.eind - Date.now()) / 1000));
      const mm = Math.floor(rest / 60), ss = String(rest % 60).padStart(2, '0');
      return `<div class="timer ${rest === 0 ? 'af' : ''}"><span>${esc(t.label)}</span><b>${rest === 0 ? 'Klaar!' : `${mm}:${ss}`}</b><button class="knop klein licht" data-stop="${i}">✕</button></div>`;
    }).join('');
  };
  let audio;
  const piep = () => {
    try {
      audio ||= new AudioContext();
      for (let i = 0; i < 3; i++) {
        const o = audio.createOscillator(), g = audio.createGain();
        o.frequency.value = 880; o.connect(g); g.connect(audio.destination);
        g.gain.setValueAtTime(0.3, audio.currentTime + i * 0.4);
        o.start(audio.currentTime + i * 0.4); o.stop(audio.currentTime + i * 0.4 + 0.25);
      }
    } catch { /* geen geluid mogelijk */ }
  };
  const tik = setInterval(() => {
    for (const t of timers) if (!t.gemeld && t.eind <= Date.now()) { t.gemeld = true; piep(); meld(`Timer klaar: ${t.label}`); }
    if (timers.length) tekenTimers();
  }, 1000);
  opruimen.push(() => clearInterval(tik));

  const naar = (n) => { stap = Math.max(0, Math.min(stappen.length - 1, n)); teken(); };
  inhoud.onclick = (e) => {
    const a = e.target.closest('[data-actie]')?.dataset.actie;
    if (a === 'vorige') naar(stap - 1);
    if (a === 'volgende') naar(stap + 1);
    if (a === 'ing') { toonIng = !toonIng; teken(); }
    if (a === 'min' || a === 'plus') { const { p } = factorVoor(r); personenKeuze.set(id, Math.max(1, p + (a === 'plus' ? 1 : -1))); teken(); }
    const li = e.target.closest('[data-ing]');
    if (li) { afgevinkt.has(li.dataset.ing) ? afgevinkt.delete(li.dataset.ing) : afgevinkt.add(li.dataset.ing); li.classList.toggle('af'); }
    const t = e.target.closest('[data-timer]');
    if (t) {
      audio ||= new (window.AudioContext || window.webkitAudioContext)();
      timers.push({ eind: Date.now() + t.dataset.timer * 1000, label: t.dataset.label });
      tekenTimers();
    }
    const s = e.target.closest('[data-stop]');
    if (s) { timers.splice(+s.dataset.stop, 1); tekenTimers(); }
    const vlak = e.target.closest('.koken-stap');
    if (vlak && !e.target.closest('button')) naar(stap + 1); // tik op de staptekst = volgende
  };
  const toets = (e) => {
    if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); naar(stap + 1); }
    if (e.key === 'ArrowLeft') naar(stap - 1);
    if (e.key === 'Escape') location.hash = '#/r/' + encodeURIComponent(id);
  };
  document.addEventListener('keydown', toets);
  opruimen.push(() => document.removeEventListener('keydown', toets));
  // vegen
  let startX = null;
  const ts = (e) => { startX = e.touches[0].clientX; };
  const te = (e) => {
    if (startX === null) return;
    const dx = e.changedTouches[0].clientX - startX;
    if (Math.abs(dx) > 70 && e.target.closest('.koken-stap')) naar(stap + (dx < 0 ? 1 : -1));
    startX = null;
  };
  inhoud.addEventListener('touchstart', ts, { passive: true });
  inhoud.addEventListener('touchend', te);
  opruimen.push(() => { inhoud.removeEventListener('touchstart', ts); inhoud.removeEventListener('touchend', te); });

  kop.innerHTML = '';
  teken();
  await vraagWakeLock();
}

// ---------- nieuw recept ----------
function schermNieuw() {
  zetKop({ titel: 'Nieuw recept' });
  inhoud.innerHTML = `
    <div class="smal">
      <a class="optie" href="#/bewerk/nieuw">
        <svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13 7l4 4"/></svg>
        <div><h2>Zelf invullen</h2><p>Typ het recept in of neem het over.</p></div>
      </a>
      <form class="optie" id="via-url">
        <svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>
        <div>
          <h2>Van een website</h2>
          <p>Plak het webadres van een receptpagina. Ophalen duurt ongeveer een halve minuut.</p>
          <div class="rij">
            <input type="url" name="url" placeholder="https://…" required inputmode="url" autocapitalize="off">
            <button class="knop hoofd" type="submit">Ophalen</button>
          </div>
          <p class="voortgang zacht" hidden></p>
        </div>
      </form>
      <form class="optie" id="via-foto">
        <svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="14" rx="2"/><circle cx="12" cy="12" r="3.2"/><path d="M8 5l1.5-2h5L16 5"/></svg>
        <div>
          <h2>Uit foto's (kookboek, papiertje)</h2>
          <p>Kies de foto('s) van het recept, en eventueel een foto van het gerecht. Neem daarna de tekst over en tik op <i>Indelen</i>; je controleert het voorstel daarna.</p>
          <label class="knop foto-knop">Foto's kiezen<input type="file" accept="image/*" multiple name="fotos" hidden></label>
          <div class="fotostrook"></div>
          <ol class="uitleg klein">
            <li>Gebruik de opdracht <b>Recept herkennen</b> (Apple Intelligence): die leest de foto's en zet het recept klaar. Of: tik op een foto om hem groot te zien, houd je vinger op de tekst → <i>Selecteer alles</i> → <i>Kopieer</i>.</li>
            <li>Tik op <b>Plak</b>. Bij twee foto's: herhaal voor de tweede foto.</li>
            <li>Tik bij de foto van het gerecht op <b>Receptfoto</b>.</li>
          </ol>
          <div class="rij">
            <button type="button" class="knop" data-actie="plak">Plak</button>
            <button type="button" class="knop licht" data-actie="leeg">Tekst wissen</button>
          </div>
          <textarea name="tekst" rows="7" placeholder="Hier komt de tekst van het recept…"></textarea>
          <button class="knop hoofd" type="submit">Indelen</button>
        </div>
      </form>
    </div>`;
  $('#via-url').onsubmit = async (e) => {
    e.preventDefault();
    const url = e.target.url.value.trim();
    const v = $('.voortgang', e.target);
    const klaar = bezigKnop(e.submitter || $('button', e.target), 'Bezig…');
    v.hidden = false;
    v.textContent = 'Opdracht verstuurd…';
    try {
      const res = await data.importeer(url, (s) => { v.textContent = `Bezig met ophalen… ${s} s`; });
      if (res.status !== 'ok') {
        data.ruimOp([res.pad]).catch(() => {});
        throw new Error(res.melding || 'Ophalen mislukt.');
      }
      const i = res.recept;
      const cat = CATEGORIEEN.find((c) => i.categorie?.some((x) => normaal(x).startsWith(normaal(c).slice(0, 5)))) || '';
      concept = {
        recept: {
          titel: i.titel, personen: i.personen, tijd: i.tijd, categorie: cat,
          tags: (i.tags || []).map((t) => t.toLowerCase()), bron: i.bron, beschrijving: i.beschrijving,
          ingredienten: (i.ingredienten || []).map(leesRegel).filter(Boolean),
          stappen: i.stappen || [], foto: res.foto || '', notities: [],
        },
        opruimen: [res.pad, ...(res.foto ? [res.foto] : [])],
      };
      location.hash = '#/bewerk/nieuw';
    } catch (err) {
      v.textContent = err.message;
      klaar();
    }
  };
  // ---- uit foto's ----
  const fForm = $('#via-foto');
  const fotos = []; // { bestand, url }
  let receptfoto = -1;
  let herkend = null; // recept uit de opdracht "Recept herkennen"
  let herkendTekst = '';
  const tekenFotos = () => {
    $('.fotostrook', fForm).innerHTML = fotos.map((f, i) => `
      <div class="strookfoto ${i === receptfoto ? 'gekozen' : ''}">
        <img src="${f.url}" alt="Foto ${i + 1}" data-groot="${i}">
        <div class="strook-knoppen">
          <button type="button" class="knop klein ${i === receptfoto ? 'hoofd' : ''}" data-receptfoto="${i}">${i === receptfoto ? '✓ Receptfoto' : 'Receptfoto'}</button>
          <button type="button" class="knop klein licht" data-weg="${i}" aria-label="Foto weghalen">×</button>
        </div>
      </div>`).join('');
  };
  fForm.fotos.onchange = () => {
    for (const b of fForm.fotos.files) fotos.push({ bestand: b, url: URL.createObjectURL(b) });
    fForm.fotos.value = '';
    tekenFotos();
  };
  const plakTekst = (t) => {
    const ta = fForm.tekst;
    ta.value = ta.value.trim() ? `${ta.value.trimEnd()}\n\n${t.trim()}` : t.trim();
    ta.style.height = 'auto';
    ta.style.height = ta.scrollHeight + 4 + 'px';
  };
  fForm.onclick = async (e) => {
    const g = e.target.closest('[data-groot]');
    if (g) {
      const v = $('#venster');
      v.innerHTML = `<form method="dialog" class="venster-inhoud groot-beeld">
        <img src="${fotos[+g.dataset.groot].url}" alt="">
        <p class="zacht">Houd je vinger op de tekst → Selecteer alles → Kopieer. Sluit dan en tik op Plak.</p>
        <div class="knoppen"><button class="knop" value="dicht">Sluiten</button><button class="knop hoofd" value="plak">Plak en sluit</button></div>
      </form>`;
      v.showModal();
      v.onclose = () => { if (v.returnValue === 'plak') $('[data-actie=plak]', fForm).click(); };
      return;
    }
    const rf = e.target.closest('[data-receptfoto]');
    if (rf) { receptfoto = receptfoto === +rf.dataset.receptfoto ? -1 : +rf.dataset.receptfoto; tekenFotos(); }
    const w = e.target.closest('[data-weg]');
    if (w) {
      const i = +w.dataset.weg;
      URL.revokeObjectURL(fotos[i].url);
      fotos.splice(i, 1);
      if (receptfoto === i) receptfoto = -1; else if (receptfoto > i) receptfoto--;
      tekenFotos();
    }
    const a = e.target.closest('[data-actie]')?.dataset.actie;
    if (a === 'plak') {
      try {
        const t = await navigator.clipboard.readText();
        if (!t.trim()) return meld('Het klembord is leeg. Kopieer eerst de tekst uit de foto.');
        const r = leesReceptJson(t);
        if (r) {
          herkend = r;
          fForm.tekst.value = '';
          plakTekst(receptAlsTekst(r));
          herkendTekst = fForm.tekst.value;
          meld(`Recept herkend: ${r.titel || 'zonder titel'}. Kies eventueel een receptfoto en tik op Indelen.`);
        } else {
          plakTekst(t);
          meld('Tekst geplakt');
        }
      } catch {
        fForm.tekst.focus();
        meld('Plakken lukte niet automatisch: houd je vinger in het tekstvak en kies Plak.');
      }
    }
    if (a === 'leeg') { fForm.tekst.value = ''; herkend = null; }
  };
  fForm.onsubmit = async (e) => {
    e.preventDefault();
    const tekst = fForm.tekst.value;
    if (!tekst.trim() && receptfoto < 0) return meld('Plak eerst de tekst van het recept', true);
    const klaar = bezigKnop(e.submitter || $('button[type=submit]', fForm), 'Bezig…');
    // volgorde: herkend recept (ongewijzigd), met de hand geplakte JSON, anders zelf indelen
    const json = herkend && tekst === herkendTekst ? herkend : leesReceptJson(tekst);
    const d = json || deelIn(tekst);
    let nieuweFoto = null;
    if (receptfoto >= 0) {
      try { nieuweFoto = await data.verklein(fotos[receptfoto].bestand); } catch { meld('De receptfoto kon niet worden gelezen', true); }
    }
    klaar();
    concept = {
      recept: {
        titel: d.titel, personen: d.personen, tijd: json?.tijd ?? null,
        categorie: CATEGORIEEN.includes(json?.categorie) ? json.categorie : '',
        tags: json?.tags || [], beschrijving: json?.beschrijving || '',
        bron: { naam: json?.bron || '', url: '' },
        ingredienten: d.ingredienten.map(leesRegel).filter(Boolean), stappen: d.stappen, notities: [],
      },
      nieuweFoto,
      opruimen: [],
    };
    location.hash = '#/bewerk/nieuw';
  };
  opruimen.push(() => fotos.forEach((f) => URL.revokeObjectURL(f.url)));
}

// ---------- bewerken ----------
function schermBewerk(id) {
  const nieuw = id === 'nieuw';
  const bestaand = nieuw ? null : data.recept(id);
  if (!nieuw && !bestaand) { location.replace('#/'); return; }
  const c = nieuw ? concept : null;
  concept = null;
  const r = structuredClone(bestaand || c?.recept || { titel: '', personen: 4, categorie: '', tags: [], bron: { naam: '', url: '' }, ingredienten: [], stappen: [], notities: [] });
  const origineleSha = nieuw ? null : data.receptSha(id);
  const opruimLijst = c?.opruimen || [];
  let nieuweFoto = c?.nieuweFoto || null;
  let verwijderFoto = false;
  let opgeslagen = false;
  opruimen.push(() => { if (!opgeslagen && opruimLijst.length) data.ruimOp(opruimLijst).catch(() => {}); });

  zetKop({ titel: nieuw ? 'Nieuw recept' : 'Bewerken', terug: nieuw ? '#/nieuw' : `#/r/${encodeURIComponent(id)}` });
  inhoud.innerHTML = `
    <form id="bewerk" class="formulier bewerk" autocomplete="off">
      <div class="bewerk-boven">
        <div class="foto-kiezer">
          <div class="foto ${r.foto ? '' : 'leeg'}">${r.foto ? `<img data-foto="${esc(r.foto)}" alt="">` : '<span>Geen foto</span>'}</div>
          <label class="knop">Foto kiezen<input type="file" accept="image/*" name="foto" hidden></label>
          <button type="button" class="knop licht" data-actie="geen-foto" ${r.foto ? '' : 'hidden'}>Foto weghalen</button>
        </div>
        <div class="velden">
          <label>Titel <input name="titel" value="${esc(r.titel)}" required autocapitalize="sentences"></label>
          <div class="rij3">
            <label>Personen <input name="personen" type="number" inputmode="numeric" min="1" max="100" value="${esc(r.personen ?? '')}"></label>
            <label>Tijd (min) <input name="tijd" type="number" inputmode="numeric" min="0" value="${esc(r.tijd ?? '')}"></label>
            <label>Categorie
              <select name="categorie"><option value="">—</option>${CATEGORIEEN.map((k) => `<option ${k === r.categorie ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select>
            </label>
          </div>
          <label>Tags <small>(met komma's, bijv. vegetarisch, snel, kerst)</small>
            <input name="tags" value="${esc((r.tags || []).join(', '))}" autocapitalize="off"></label>
          <div class="rij2">
            <label>Bron <input name="bronnaam" value="${esc(r.bron?.naam || '')}" placeholder="Bijv. Oma, of het kookboek"></label>
            <label>Webadres bron <input name="bronurl" type="url" value="${esc(r.bron?.url || '')}" placeholder="https://…" autocapitalize="off"></label>
          </div>
          <label>Korte omschrijving <textarea name="beschrijving" rows="2">${esc(r.beschrijving || '')}</textarea></label>
        </div>
      </div>
      <div class="rij2 tekstvakken">
        <label>Ingrediënten <small>(één per regel, bijv. “200 g bloem”; een regel met “:” aan het eind wordt een kopje)</small>
          <textarea name="ingredienten" rows="12">${esc((r.ingredienten || []).map(regelTekst).join('\n'))}</textarea>
          <div class="voorbeeld"></div>
        </label>
        <label>Bereiding <small>(één stap per regel)</small>
          <textarea name="stappen" rows="12">${esc((r.stappen || []).join('\n\n'))}</textarea>
        </label>
      </div>
      <div class="knoppen onder">
        ${nieuw ? '' : '<button type="button" class="knop gevaar" data-actie="verwijder">Recept verwijderen</button>'}
        <span class="vul"></span>
        <a class="knop" href="${nieuw ? '#/nieuw' : `#/r/${encodeURIComponent(id)}`}">Annuleren</a>
        <button class="knop hoofd" type="submit">Opslaan</button>
      </div>
    </form>`;
  laadFotos();
  const f = $('#bewerk');
  if (nieuweFoto) {
    const vak = $('.foto-kiezer .foto', f);
    vak.classList.remove('leeg');
    vak.innerHTML = `<img src="${URL.createObjectURL(nieuweFoto)}" alt="">`;
    $('[data-actie=geen-foto]', f).hidden = false;
  }
  const voorbeeld = () => {
    const regels = leesRegels(f.ingredienten.value);
    $('.voorbeeld', f).innerHTML = regels.length
      ? `<table>${regels.map((i) => i.kop
        ? `<tr class="kop"><td colspan="2">${esc(i.kop)}</td></tr>`
        : `<tr><td class="hv">${esc(toonHoeveelheid(i)) || '<span class="zacht">—</span>'}</td><td>${esc(i.naam)}</td></tr>`).join('')}</table>`
      : '';
  };
  voorbeeld();
  f.ingredienten.oninput = voorbeeld;
  // tekstvakken laten meegroeien
  const groei = (t) => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 4 + 'px'; };
  $$('textarea', f).forEach((t) => { groei(t); t.addEventListener('input', () => groei(t)); });

  f.foto.onchange = async () => {
    const bestand = f.foto.files[0];
    if (!bestand) return;
    try {
      nieuweFoto = await data.verklein(bestand);
      verwijderFoto = false;
      const vak = $('.foto-kiezer .foto', f);
      vak.classList.remove('leeg');
      vak.innerHTML = `<img src="${URL.createObjectURL(nieuweFoto)}" alt="">`;
      $('[data-actie=geen-foto]', f).hidden = false;
    } catch { meld('Deze foto kan niet worden gelezen', true); }
  };
  f.onclick = async (e) => {
    const a = e.target.closest('[data-actie]')?.dataset.actie;
    if (a === 'geen-foto') {
      nieuweFoto = null; verwijderFoto = true;
      const vak = $('.foto-kiezer .foto', f);
      vak.classList.add('leeg'); vak.innerHTML = '<span>Geen foto</span>';
      e.target.hidden = true;
    }
    if (a === 'verwijder') {
      if (!confirm(`"${bestaand.titel}" verwijderen? (Via de geschiedenis op GitHub is het later nog terug te halen.)`)) return;
      const klaar = bezigKnop(e.target, 'Verwijderen…');
      try { await data.verwijderRecept(id); meld('Recept verwijderd'); location.hash = '#/'; }
      catch (err) { meld(err.message, true); klaar(); }
    }
  };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const nieuwR = {
      ...r,
      id: nieuw ? undefined : id,
      titel: f.titel.value.trim(),
      personen: f.personen.value ? +f.personen.value : null,
      tijd: f.tijd.value ? +f.tijd.value : null,
      categorie: f.categorie.value,
      tags: [...new Set(f.tags.value.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean))],
      bron: { naam: f.bronnaam.value.trim(), url: f.bronurl.value.trim() },
      beschrijving: f.beschrijving.value.trim(),
      ingredienten: leesRegels(f.ingredienten.value),
      stappen: f.stappen.value.split(/\n+/).map((s) => s.trim()).filter(Boolean),
      door: r.door || instellingen().naam,
    };
    const klaar = bezigKnop(e.submitter || $('button[type=submit]', f), 'Opslaan…');
    const opslaan = (forceer) => data.bewaarRecept(nieuwR, { origineleSha, nieuweFoto, verwijderFoto, opruimen: opruimLijst, forceer });
    try {
      let nieuwId;
      try { nieuwId = await opslaan(false); }
      catch (err) {
        if (!(err instanceof gh.Conflict)) throw err;
        if (!confirm('Dit recept is intussen op een ander apparaat gewijzigd. Wil je jouw versie toch opslaan? De andere versie blijft terug te vinden in de geschiedenis.')) { klaar(); return; }
        nieuwId = await opslaan(true);
      }
      opgeslagen = true;
      meld('Opgeslagen');
      location.hash = '#/r/' + encodeURIComponent(nieuwId);
    } catch (err) {
      meld(err.message, true);
      klaar();
    }
  };
}

// ---------- boodschappenlijst ----------
function itemTekst(i) {
  const h = toonHoeveelheid(i);
  return h ? `${h} ${i.naam}` : i.naam;
}

function schermBoodschappen() {
  zetKop({
    titel: 'Boodschappen',
    acties: `<button class="knop" data-actie="deel"><svg viewBox="0 0 24 24"><path d="M12 15V4M8 8l4-4 4 4"/><path d="M6 12v7h12v-7"/></svg> Delen</button>`,
  });
  inhoud.innerHTML = `
    <div class="smal">
      <form id="toevoegen" class="rij">
        <input name="tekst" placeholder="Iets toevoegen, bijv. 2 l melk" autocomplete="off" enterkeyhint="done">
        <button class="knop hoofd" type="submit">Voeg toe</button>
      </form>
      <div id="boodschappen"></div>
      <p class="status zacht"></p>
    </div>`;
  const teken = () => {
    const items = data.staat.boodschappen.items;
    const open = items.filter((i) => !i.gedaan);
    const klaar = items.filter((i) => i.gedaan);
    const regel = (i) => `
      <li class="${i.gedaan ? 'af' : ''}">
        <label><input type="checkbox" data-id="${esc(i.id)}" ${i.gedaan ? 'checked' : ''}>
          <span class="tekst">${esc(itemTekst(i))}${i.recepten?.length ? `<small>${esc(i.recepten.join(', '))}</small>` : ''}</span>
        </label>
        <button class="knop klein licht" data-wis="${esc(i.id)}" aria-label="Verwijderen">×</button>
      </li>`;
    $('#boodschappen').innerHTML = !items.length
      ? '<p class="leeg-tekst">De lijst is leeg. Voeg hierboven iets toe, of kies bij een recept “Op de lijst”.</p>'
      : `<ul class="boodschappen">${open.map(regel).join('')}</ul>
         ${klaar.length ? `<h3 class="zacht">In het mandje (${klaar.length})</h3><ul class="boodschappen">${klaar.map(regel).join('')}</ul>` : ''}
         <div class="knoppen">
           ${klaar.length ? '<button class="knop" data-actie="wis-gedaan">Afgevinkte weghalen</button>' : ''}
           <button class="knop" data-actie="kopieer">Kopiëren</button>
           <button class="knop licht gevaar" data-actie="wis-alles">Lijst leegmaken</button>
         </div>`;
    const s = data.staat;
    $('.status').textContent = s.wachtrij.length
      ? (navigator.onLine ? 'Bezig met opslaan…' : 'Nog niet opgeslagen: wordt verstuurd zodra er weer internet is.')
      : s.fout ? `Let op: ${s.fout}` : '';
  };
  teken();
  opruimen.push(data.opWijziging(teken));
  // bij openen de nieuwste stand ophalen
  data.synchroniseer().catch(() => {});

  const tekst = () => data.staat.boodschappen.items.filter((i) => !i.gedaan).map(itemTekst).join('\n');
  const kopieer = async () => {
    try { await navigator.clipboard.writeText(tekst()); meld('Gekopieerd. Plak het in Herinneringen: elke regel wordt een los item.'); }
    catch { meld('Kopiëren lukte niet', true); }
  };
  $('#toevoegen').onsubmit = async (e) => {
    e.preventDefault();
    const t = e.target.tekst.value.trim();
    if (!t) return;
    const i = leesRegel(t);
    await data.wijzigBoodschappen({ soort: 'toevoegen', items: [{
      id: Math.random().toString(36).slice(2, 10), naam: i.naam, hoeveelheid: i.hoeveelheid, eenheid: i.eenheid,
      sleutel: sleutelVan(i), recept: '', gedaan: false,
    }] });
    e.target.tekst.value = '';
  };
  inhoud.onchange = (e) => {
    const c = e.target.closest('input[data-id]');
    if (c) data.wijzigBoodschappen({ soort: 'afvinken', id: c.dataset.id, gedaan: c.checked });
  };
  inhoud.onclick = async (e) => {
    const w = e.target.closest('[data-wis]');
    if (w) data.wijzigBoodschappen({ soort: 'verwijder', ids: [w.dataset.wis] });
    const a = e.target.closest('[data-actie]')?.dataset.actie;
    if (a === 'wis-gedaan') data.wijzigBoodschappen({ soort: 'wisGedaan' });
    if (a === 'wis-alles' && confirm('De hele lijst leegmaken?')) data.wijzigBoodschappen({ soort: 'wisAlles' });
    if (a === 'kopieer') kopieer();
  };
  kop.onclick = async (e) => {
    if (!e.target.closest('[data-actie=deel]')) return;
    const t = tekst();
    if (!t) return meld('Er staat niets op de lijst');
    if (navigator.share) {
      try { await navigator.share({ title: 'Boodschappen', text: t }); } catch { /* geannuleerd */ }
    } else kopieer();
  };
}

// ---------- meer / instellingen ----------
function schermMeer() {
  const s = instellingen();
  zetKop({ titel: 'Meer' });
  const verval = vervaldatum();
  const st = data.staat;
  inhoud.innerHTML = `
    <div class="smal">
      <a class="optie" href="#/kookboek">
        <svg viewBox="0 0 24 24"><path d="M6 4h10l3 3v13H6z"/><path d="M9 10h7M9 14h7M9 18h4"/></svg>
        <div><h2>Kookboek maken</h2><p>Alle of een deel van de recepten als pdf of op papier, met voorkant en inhoudsopgave.</p></div>
      </a>
      <section class="kaartje">
        <h2>Dit apparaat</h2>
        <form id="naam" class="rij"><input name="naam" value="${esc(s.naam)}" placeholder="Je naam"><button class="knop">Bewaar naam</button></form>
        <dl>
          <dt>Recepten</dt><dd>${st.recepten.size}</dd>
          <dt>Laatst bijgewerkt</dt><dd>${st.laatsteSync ? st.laatsteSync.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' }) : '—'}</dd>
          <dt>Sleutel</dt><dd>${verval ? `geldig tot ${datumTekst(verval)}` : 'ingesteld'}</dd>
          <dt>Opslag</dt><dd><a href="https://github.com/${esc(s.eigenaar)}/${esc(s.repo)}/commits" target="_blank" rel="noopener">${esc(s.eigenaar)}/${esc(s.repo)}</a> (geschiedenis)</dd>
        </dl>
        <div class="knoppen">
          <button class="knop" data-actie="sync">Nu bijwerken</button>
          <a class="knop" href="#/instellen">Sleutel vervangen</a>
          <button class="knop licht gevaar" data-actie="afmelden">Afmelden op dit apparaat</button>
        </div>
      </section>
      <section class="kaartje">
        <h2>Op het beginscherm zetten</h2>
        <ol class="uitleg">
          <li>Open deze pagina in <b>Safari</b>.</li>
          <li>Tik op de deelknop <span class="icoontje">⬆︎</span> en kies <b>Zet op beginscherm</b>.</li>
          <li>Open de app voortaan via het icoon en vul daar één keer de sleutel in.</li>
        </ol>
      </section>
      <p class="zacht klein-tekst">Versie ${VERSIE}</p>
    </div>`;
  $('#naam').onsubmit = (e) => { e.preventDefault(); bewaarInstellingen({ naam: e.target.naam.value.trim() }); meld('Naam bewaard'); };
  inhoud.onclick = async (e) => {
    const a = e.target.closest('[data-actie]')?.dataset.actie;
    if (a === 'sync') {
      const klaar = bezigKnop(e.target, 'Bijwerken…');
      try { await data.synchroniseer(); meld('Bijgewerkt'); schermMeer(); } catch (err) { meld(err.message, true); klaar(); }
    }
    if (a === 'afmelden' && confirm('De sleutel en alle opgeslagen recepten van dit apparaat verwijderen? (De recepten zelf blijven bewaard.)')) {
      wisInstellingen();
      await db.wisAlles();
      location.hash = '#/instellen';
      location.reload();
    }
  };
}

function schermKookboek() {
  zetKop({ titel: 'Kookboek', terug: '#/meer' });
  const alle = data.recepten();
  const cats = [...CATEGORIEEN.filter((c) => alle.some((r) => r.categorie === c)), ...(alle.some((r) => !r.categorie) ? [''] : [])];
  inhoud.innerHTML = `
    <form id="kookboek" class="formulier smal">
      <label>Titel <input name="titel" value="Onze recepten"></label>
      <label>Ondertitel <input name="ondertitel" placeholder="Bijv. Kerst ${new Date().getFullYear()}"></label>
      <fieldset>
        <legend>Welke recepten?</legend>
        ${cats.map((c) => `<label class="vink"><input type="checkbox" name="cat" value="${esc(c)}" checked> ${esc(c || 'Zonder categorie')} <span class="zacht">(${alle.filter((r) => (r.categorie || '') === c).length})</span></label>`).join('')}
      </fieldset>
      <label class="vink"><input type="checkbox" name="fotos" checked> Met foto's</label>
      <label class="vink"><input type="checkbox" name="notities" checked> Met notities</label>
      <button class="knop hoofd groot" type="submit">Maak kookboek</button>
      <p class="hulp">Er opent een afdrukvenster. Wil je een pdf? Kies dan op iPad/iPhone in het afdrukvenster de deelknop en <i>Bewaar in Bestanden</i>; op een Mac kies je <i>Bewaar als pdf</i>.</p>
    </form>`;
  $('#kookboek').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    const gekozen = $$('input[name=cat]:checked', f).map((x) => x.value);
    const lijst = alle.filter((r) => gekozen.includes(r.categorie || ''));
    if (!lijst.length) return meld('Kies minstens één categorie', true);
    const klaar = bezigKnop(e.submitter || $('button[type=submit]', f), 'Voorbereiden…');
    try {
      await maakKookboek(lijst, {
        titel: f.titel.value, ondertitel: f.ondertitel.value,
        fotos: f.fotos.checked, notities: f.notities.checked, volgorde: CATEGORIEEN,
      });
    } catch (err) { meld(err.message, true); }
    klaar();
  };
}

// ---------- start ----------
async function start() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  window.addEventListener('hashchange', toon);
  await data.laadLokaal().catch(() => {});
  telBoodschappen();
  toon();
  if (isIngesteld()) {
    data.synchroniseer().catch((e) => { if (e.status === 401) meld('De sleutel werkt niet meer. Vul een nieuwe in via Meer → Sleutel vervangen.', true); });
    let laatst = Date.now();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Date.now() - laatst > 30000 && isIngesteld()) {
        laatst = Date.now();
        data.synchroniseer().catch(() => {});
      }
    });
    window.addEventListener('online', () => data.synchroniseer().catch(() => {}));
  }
}

start();
