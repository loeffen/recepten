// Renée's Kookboek – schermen en navigatie.

import { instellingen, bewaarInstellingen, wisInstellingen, isIngesteld } from './instellingen.js';
import * as gh from './gh.js';
import * as data from './data.js';
import * as db from './db.js';
import { leesRegel, leesRegels, regelTekst, schaal, toonHoeveelheid, sleutelVan } from './ingr.js';
import { herkenRecept } from './herken.js';
import { raadSoort } from './indeling.js';
import { bijsnijden } from './bijsnijden.js';
import { alleFotos, galerijHtml, zetGalerijOp, openFotoscherm } from './fotos.js';
import { maakKookboek } from './kookboek.js';
import { terugVegen, trekVernieuw, tik } from './gebaren.js';
import { KEUKEN_SVG } from './keuken.js';
import { tekening } from './tekeningen.js';
import { tijdenIn, tijdKnoppen, zetTimersOp, houdSchermAan, schermBlijftAan, timersLopen } from './timers.js';

const VERSIE = '2.7.1';
export const APPNAAM = 'Renée’s Kookboek';
export const CATEGORIEEN = ['Voorgerecht', 'Hoofdgerecht', 'Bijgerecht', 'Soep', 'Salade', 'Nagerecht', 'Bakken', 'Ontbijt & lunch', 'Overig'];

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
// getal en eenheid op één regel houden ("200 °C", "8 minuten")
const bijElkaar = (s) => s.replace(/(\d)\s+(?=°|graden|min|minuten|uur|sec|g\b|kg\b|ml\b|l\b|cm\b)/g, '$1\u00a0');
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const normaal = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const kop = $('#kop');
const inhoud = $('#inhoud');

let opruimen = []; // functies die bij het verlaten van een scherm draaien
let lijstY = 0; // waar je in de receptenlijst was, voor als je terugkomt
let herkomst = '#/recepten'; // waar Terug in een recept naartoe gaat (start of lijst)
let geveegd = false; // net teruggeveegd: geen extra overgang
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

function zetKop({ titel = '', terug = null, acties = '', groot = false }) {
  kop.classList.toggle('groot', groot);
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
  return `<div class="foto leeg ${klasse}">${tekening(r.categorie)}</div>`;
}

const HART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.2-4.4-9.3-9.1A5 5 0 0 1 12 6.2a5 5 0 0 1 9.3 4.7C19.2 15.6 12 20 12 20z"/></svg>';

// "3 dagen geleden", "2 weken geleden" … voor laatst gekookt
function geledenTekst(dag) {
  if (!dag) return '';
  const n = Math.round((new Date(data.vandaag() + 'T12:00') - new Date(dag + 'T12:00')) / 864e5);
  if (n <= 0) return 'vandaag';
  if (n === 1) return 'gisteren';
  if (n < 14) return `${n} dagen geleden`;
  if (n < 61) return `${Math.round(n / 7)} weken geleden`;
  if (n < 365) return `${Math.floor(n / 30.4)} maanden geleden`;
  const j = Math.floor(n / 365);
  return `${j} jaar geleden`;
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
  if (naam === '' || naam === 'recepten') herkomst = naam ? '#/recepten' : '#/';
  const tab = { '': 'start', recepten: 'recepten', r: 'recepten', menu: 'menu', boodschappen: 'boodschappen', nieuw: 'recepten', bewerk: 'recepten', meer: 'meer', kookboek: 'meer', instellen: 'meer' }[naam];
  $$('#tabs a').forEach((a) => a.classList.toggle('actief', a.dataset.tab === tab));
  document.body.dataset.scherm = naam || 'start';
  window.scrollTo(0, 0);
  try {
    if (naam === 'instellen') return schermInstellen();
    if (naam === '') return schermStart();
    if (naam === 'recepten') return schermLijst();
    if (naam === 'r' && sub === 'koken') return schermKookstand(id);
    if (naam === 'r') return schermRecept(id);
    if (naam === 'bewerk') return schermBewerk(id);
    if (naam === 'nieuw') return schermNieuw();
    if (naam === 'boodschappen') return schermBoodschappen();
    if (naam === 'menu') return schermMenu();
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
        <img src="icons/icon.svg" alt="" width="84" height="84" class="welkom-icoon">
        <h2>${esc(APPNAAM)}</h2>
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

// ---------- beginpagina ----------
function groet() {
  const u = new Date().getHours();
  const naam = instellingen().naam;
  return (u < 6 ? 'Goedenacht' : u < 12 ? 'Goedemorgen' : u < 18 ? 'Goedemiddag' : 'Goedenavond') + (naam ? `, ${naam}` : '');
}

let suggestieStap = 0; // "Andere suggestie" schuift door; zonder klikken elke dag een ander recept
function suggestie(alle) {
  const week = new Date(Date.now() - 7 * 864e5).toLocaleDateString('sv-SE');
  const niet = alle.filter((r) => !(data.laatstGekookt(r) > week));
  if (niet.length) alle = niet;
  if (!alle.length) return null;
  const d = new Date();
  const dag = d.getFullYear() * 400 + d.getMonth() * 31 + d.getDate();
  return alle[(dag * 7919 + suggestieStap) % alle.length];
}

function kaartHtml(r, { gekookt = false } = {}) {
  const onder = gekookt && data.laatstGekookt(r)
    ? [`Gekookt ${geledenTekst(data.laatstGekookt(r))}`]
    : [r.categorie, tijdTekst(r.tijd)];
  return `
    <a class="kaart" href="#/r/${encodeURIComponent(r.id)}">
      ${fotoBlok(r)}
      ${r.favoriet ? `<span class="kaart-hart" aria-label="Favoriet">${HART}</span>` : ''}
      <div class="kaart-tekst">
        <h3>${esc(r.titel)}</h3>
        <p>${onder.filter(Boolean).map(esc).join(' · ')}</p>
      </div>
    </a>`;
}

function schermStart() {
  zetKop({ titel: '' });
  inhoud.innerHTML = `
    <div class="begin">
      <header class="begin-held">
        <figure class="portret">
          <div class="lijst"><img alt="Renée" hidden><img class="geen-foto" src="icons/icon.svg" alt="" hidden></div>
          <figcaption>uit de keuken van Renée</figcaption>
        </figure>
        <div class="begin-tekst">
          <p class="bovenschrift">${esc(groet())}</p>
          <h1 class="sierletter">Renée’s Kookboek</h1>
          <p class="ondertitel" id="aantal"></p>
          <div class="sier" aria-hidden="true"><span></span>❦\uFE0E<span></span></div>
          <div id="suggestie"></div>
        </div>
      </header>
      <div class="keuken-plank">${KEUKEN_SVG}</div>
      <div id="begin-meer"></div>
    </div>`;

  const portret = async () => {
    const [foto, leeg] = $$('.portret img');
    const url = await data.fotoUrl(data.KOKFOTO).catch(() => null);
    if (url) { foto.src = url; foto.hidden = false; leeg.hidden = true; } else if (data.staat.boom) { leeg.hidden = false; }
  };

  const teken = () => {
    const alle = data.recepten();
    $('#aantal').textContent = alle.length ? `${alle.length} ${alle.length === 1 ? 'recept' : 'recepten'} om te koesteren` : 'Recepten om te koesteren';
    const [vd, mg] = data.dagenVanaf(data.vandaag(), 2);
    const gepland = data.menuVoor(vd).map(data.recept).filter(Boolean);
    const morgen = data.menuVoor(mg).map(data.recept).filter(Boolean);
    const s = gepland[0] || suggestie(alle);
    $('#suggestie').innerHTML = s ? `
      <p class="suggestie-kop">${gepland.length ? 'Vandaag op het menu' : 'Wat eten we vandaag?'}</p>
      <div class="suggestie">
        <a href="#/r/${encodeURIComponent(s.id)}" class="suggestie-foto">${fotoBlok(s)}</a>
        <div class="suggestie-tekst">
          <h2><a href="#/r/${encodeURIComponent(s.id)}">${esc(s.titel)}</a></h2>
          <p class="zacht">${[s.categorie, tijdTekst(s.tijd), s.personen ? `${s.personen} pers.` : ''].filter(Boolean).map(esc).join(' · ')}</p>
          <div class="rij">
            <a class="knop hoofd" href="#/r/${encodeURIComponent(s.id)}">Bekijken</a>
            ${gepland.length ? '<a class="knop" href="#/menu">Menu</a>' : alle.length > 1 ? '<button class="knop" data-actie="ander" aria-label="Andere suggestie"><svg viewBox="0 0 24 24"><path d="M4 7h11l-3-3M20 17H9l3 3"/></svg> Andere</button>' : ''}
          </div>
        </div>
      </div>
      <p class="morgen-regel">${morgen.length ? `Morgen: <a href="#/r/${encodeURIComponent(morgen[0].id)}">${esc(morgen.map((r) => r.titel).join(' + '))}</a>` : `Morgen nog niets gepland · <a href="#/menu">Kies iets</a>`}</p>`
      : data.staat.boom && !data.staat.bezig ? `
      <div class="rij"><a class="knop hoofd groot" href="#/nieuw">Eerste recept toevoegen</a></div>` : '';

    const nieuwste = [...alle].sort((a, b) => (b.aangemaakt || '').localeCompare(a.aangemaakt || '')).slice(0, 8);
    const favorieten = alle.filter((r) => r.favoriet);
    const tweeMaanden = new Date(Date.now() - 60 * 864e5).toLocaleDateString('sv-SE');
    const langNiet = alle.filter((r) => data.laatstGekookt(r) && data.laatstGekookt(r) < tweeMaanden)
      .sort((a, b) => data.laatstGekookt(a).localeCompare(data.laatstGekookt(b))).slice(0, 10);
    const soorten = CATEGORIEEN.map((c) => [c, alle.filter((r) => r.categorie === c).length]).filter(([, n]) => n);
    const rij = (titel, lijst, sort, opties) => `
      <section class="begin-sectie">
        <div class="sectie-kop"><h2>${titel}</h2><a href="#/recepten" data-sort="${sort}">Alles</a></div>
        <div class="rij-kaarten">${lijst.map((r) => kaartHtml(r, opties)).join('')}</div>
      </section>`;
    $('#begin-meer').innerHTML = alle.length ? `
      ${favorieten.length ? rij('Favorieten', favorieten, 'favoriet') : ''}
      ${rij('Laatst toegevoegd', nieuwste, 'nieuw')}
      ${langNiet.length ? rij('Al lang niet gemaakt', langNiet, 'langniet', { gekookt: true }) : ''}
      ${soorten.length ? `<section class="begin-sectie">
        <div class="sectie-kop"><h2>Wat wil je maken?</h2></div>
        <div class="soorten">${soorten.map(([c, n]) => `<button class="soort" data-soort="${esc(c)}"><b>${esc(c)}</b><span>${n} ${n === 1 ? 'recept' : 'recepten'}</span></button>`).join('')}</div>
      </section>` : ''}
      <p class="begin-alles"><a class="knop groot" href="#/recepten">Alle recepten bekijken</a></p>` : '';
    laadFotos(inhoud);
    portret();
  };

  inhoud.onclick = (e) => {
    if (e.target.closest('[data-actie=ander]')) { suggestieStap++; tik(); teken(); return; }
    const soort = e.target.closest('[data-soort]');
    if (soort) { Object.assign(filter, { cat: soort.dataset.soort, tag: '', zoek: '' }); lijstY = 0; location.hash = '#/recepten'; return; }
    const alles = e.target.closest('[data-sort]');
    if (alles) {
      const sort = alles.dataset.sort;
      Object.assign(filter, { cat: '', tag: '', zoek: '', fav: sort === 'favoriet', sort: sort === 'favoriet' ? 'naam' : sort });
      lijstY = 0;
    }
  };
  teken();
  opruimen.push(data.opWijziging(teken));
  opruimen.push(trekVernieuw(async () => {
    zoekNieuweVersie();
    try { await data.synchroniseer(); meld('Bijgewerkt'); } catch (err) { meld(err.message, true); }
  }));
}

// ---------- receptenlijst ----------
const filter = JSON.parse(sessionStorage.getItem('filter') || '{"zoek":"","cat":"","tag":"","sort":"naam"}');

function schermLijst() {
  zetKop({
    titel: APPNAAM,
    groot: true,
    acties: `<a class="knop rond" href="#/nieuw" aria-label="Recept toevoegen"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></a><button class="knop rond" data-actie="sync" aria-label="Vernieuwen"><svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.3 4.9L20 16"/><path d="M20 20v-4h-4"/></svg></button>`,
  });
  inhoud.innerHTML = `
    <div id="waarschuwing"></div>
    <div class="zoekbalk">
      <input type="search" id="zoek" placeholder="Zoek recept, ingrediënt of tag" value="${esc(filter.zoek)}" enterkeyhint="search">
      <select id="sort" aria-label="Sorteren">
        <option value="naam">A–Z</option>
        <option value="nieuw">Nieuw toegevoegd</option>
        <option value="gekookt">Laatst gekookt</option>
        <option value="langniet">Al lang niet gemaakt</option>
        <option value="gewijzigd">Laatst gewijzigd</option>
      </select>
    </div>
    <div id="filters" class="chips filterrij"></div>
    <div id="meer-filters"></div>
    <p id="resultaat" class="resultaat" hidden></p>
    <div id="lijst" class="raster"></div>`;
  $('#sort').value = filter.sort;
  const teken = () => tekenLijst();
  $('#zoek').oninput = (e) => { filter.zoek = e.target.value; teken(); };
  $('#sort').onchange = (e) => { filter.sort = e.target.value; teken(); };
  kop.onclick = async (e) => {
    if (!e.target.closest('[data-actie=sync]')) return;
    const k = e.target.closest('button');
    k.classList.add('draait');
    zoekNieuweVersie();
    try { await data.synchroniseer(); meld('Bijgewerkt'); } catch (err) { meld(err.message, true); }
    k.classList.remove('draait');
  };
  inhoud.onclick = (e) => {
    const c = e.target.closest('[data-cat]');
    if (c) { filter.cat = filter.cat === c.dataset.cat ? '' : c.dataset.cat; teken(); }
    const t = e.target.closest('[data-tag]');
    if (t) { filter.tag = filter.tag === t.dataset.tag ? '' : t.dataset.tag; teken(); }
    if (e.target.closest('[data-fav]')) { filter.fav = !filter.fav; teken(); }
    if (e.target.closest('[data-meer]')) { filter.meer = !filter.meer; tik(); teken(); }
    if (e.target.closest('[data-wis]')) {
      Object.assign(filter, { zoek: '', cat: '', tag: '', fav: false, meer: false });
      $('#zoek').value = '';
      teken();
    }
  };
  teken();
  opruimen.push(data.opWijziging(teken));
  opruimen.push(trekVernieuw(async () => {
    zoekNieuweVersie();
    try { await data.synchroniseer(); meld('Bijgewerkt'); } catch (err) { meld(err.message, true); }
  }));
  if (lijstY) requestAnimationFrame(() => window.scrollTo(0, lijstY));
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
    (!filter.fav || r.favoriet) &&
    termen.every((t) => zoekTekst(r).includes(t)));
  if (filter.sort === 'nieuw') lijst.sort((a, b) => (b.aangemaakt || '').localeCompare(a.aangemaakt || ''));
  if (filter.sort === 'gewijzigd') lijst.sort((a, b) => (b.gewijzigd || '').localeCompare(a.gewijzigd || ''));
  // laatst gekookt bovenaan; nooit gekookt onderaan (A–Z)
  if (filter.sort === 'gekookt') lijst.sort((a, b) => data.laatstGekookt(b).localeCompare(data.laatstGekookt(a)));
  // al lang niet gemaakt: eerst wat het langst geleden is, dan wat nog nooit gemaakt is
  if (filter.sort === 'langniet') lijst.sort((a, b) => (data.laatstGekookt(a) || '9').localeCompare(data.laatstGekookt(b) || '9'));
  const metGekookt = filter.sort === 'gekookt' || filter.sort === 'langniet';

  const cats = CATEGORIEEN.filter((c) => alle.some((r) => r.categorie === c));
  // tags (met aantallen) staan rustig achter "Meer filters"; soorten en favorieten blijven in beeld
  const tagTelling = new Map();
  for (const r of alle) for (const t of r.tags || []) tagTelling.set(t, (tagTelling.get(t) || 0) + 1);
  const tags = [...tagTelling.keys()].sort((a, b) => a.localeCompare(b, 'nl'));
  const favs = alle.some((r) => r.favoriet);
  const tagChip = (t, tel = false) => `<button class="chip tag ${filter.tag === t ? 'aan' : ''}" data-tag="${esc(t)}">#${esc(t)}${tel ? ` <small>${tagTelling.get(t) || 0}</small>` : ''}</button>`;
  $('#filters').innerHTML =
    (favs || filter.fav ? `<button class="chip fav ${filter.fav ? 'aan' : ''}" data-fav>${HART} Favorieten</button>` : '') +
    cats.map((c) => `<button class="chip ${filter.cat === c ? 'aan' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('') +
    (filter.tag && !filter.meer ? tagChip(filter.tag) : '') +
    (tags.length ? `<button class="chip meer ${filter.meer ? 'open' : ''}" data-meer aria-expanded="${!!filter.meer}">Meer filters<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>` : '');
  $('#meer-filters').innerHTML = filter.meer && tags.length
    ? `<div class="meer-filters"><p class="zacht">Kenmerken</p><div class="chips">${tags.map((t) => tagChip(t, true)).join('')}</div></div>` : '';
  const actief = filter.zoek.trim() || filter.cat || filter.tag || filter.fav;
  const res = $('#resultaat');
  res.hidden = !actief || !alle.length;
  res.innerHTML = actief ? `${lijst.length} van ${alle.length} recepten <button class="knop klein licht" data-wis>Wis filters</button>` : '';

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
      : `<div class="leeg-staat">
          <img src="icons/icon.svg" alt="" width="96" height="96">
          <h2>Nog geen recepten</h2>
          <p>Voeg een recept toe vanaf een foto, een website of typ het zelf in.</p>
          <a class="knop hoofd groot" href="#/nieuw">Recept toevoegen</a>
        </div>`;
    return;
  }
  if (!lijst.length) { el.innerHTML = `<p class="leeg-tekst">${filter.fav && !favs ? 'Nog geen favorieten. Tik in een recept op het hartje.' : 'Niets gevonden.'}</p>`; return; }
  el.innerHTML = lijst.map((r) => kaartHtml(r, { gekookt: metGekookt })).join('');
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

function stappenHtml(r, timers = false) {
  let n = 0;
  return (r.stappen || []).map((s) => /:$/.test(s) && s.length < 60
    ? `<li class="kop">${esc(s.replace(/:$/, ''))}</li>`
    : `<li><span class="nr">${++n}</span><p>${timers ? tijdKnoppen(esc(bijElkaar(s)), r.titel) : esc(bijElkaar(s))}</p></li>`).join('');
}

// ---------- voedingswaarde ----------
const VOEDING = [['kcal', 'kcal', ''], ['eiwit', 'eiwit', 'g'], ['koolhydraten', 'koolhydraten', 'g'], ['vet', 'vet', 'g']];
const getal = (n) => (n == null || n === '' ? '' : String(Math.round(n * 10) / 10).replace('.', ','));
function heeftVoeding(r) { return !!(r.voeding && VOEDING.some(([k]) => r.voeding[k] != null)); }
function voedingPer(r) { return r.voeding?.per || 'persoon'; }
function voedingHtml(r) {
  if (!heeftVoeding(r)) return '';
  const v = r.voeding;
  const bron = { recept: 'Volgens het recept', verpakking: 'Volgens de verpakking', geschat: 'Geschat uit de ingrediënten', deels: 'Deels volgens het recept, deels geschat' }[v.bron] || '';
  return `<section class="voeding" aria-label="Voedingswaarde">
    <h3>Voedingswaarde <span>per ${esc(voedingPer(r))}</span></h3>
    <div class="voeding-rij">${VOEDING.filter(([k]) => v[k] != null).map(([k, naam, eenheid]) =>
      `<div class="voeding-${k}"><b>${getal(v[k])}${eenheid ? `<small> ${eenheid}</small>` : ''}</b><span>${naam}</span></div>`).join('')}</div>
    ${bron ? `<p class="zacht">${bron}${v.bron === 'geschat' || v.bron === 'deels' ? ', dus bij benadering' : ''}.</p>` : ''}
  </section>`;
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
  let fotoNr = 0; // welke foto in beeld is (blijft staan als de pagina opnieuw wordt getekend)
  const teken = () => {
    const r = data.recept(id);
    if (!r) {
      zetKop({ titel: '', terug: herkomst });
      inhoud.innerHTML = `<p class="leeg-tekst">${data.staat.bezig ? '<span class="draaier"></span> Laden…' : 'Dit recept bestaat niet (meer).'}</p>`;
      return;
    }
    const { p, factor } = factorVoor(r);
    zetKop({
      titel: '', terug: herkomst,
      acties: `<button class="knop rond hart ${r.favoriet ? 'aan' : ''}" data-actie="favoriet" aria-pressed="${!!r.favoriet}" aria-label="${r.favoriet ? 'Geen favoriet meer' : 'Favoriet maken'}">${HART}</button>
        <a class="knop" href="#/bewerk/${encodeURIComponent(id)}">Bewerken</a>`,
    });
    const keren = data.gekookt(r);
    const vandaagGekookt = keren[0] === data.vandaag();
    const bron = r.bron?.url
      ? `<a href="${esc(r.bron.url)}" target="_blank" rel="noopener">${esc(r.bron.naam || 'Bron')}</a>`
      : esc(r.bron?.naam || '');
    const kenmerk = (icoon, tekst) => `<span class="kenmerk">${icoon}${tekst}</span>`;
    const ICOON = {
      tijd: '<svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/></svg>',
      gekookt: '<svg viewBox="0 0 24 24"><path d="M4 11h16v2a7 7 0 0 1-7 7h-2a7 7 0 0 1-7-7v-2z"/><path d="M9 4c0 2 2 2 2 4M13 4c0 2 2 2 2 4"/></svg>',
      kcal: '<svg viewBox="0 0 24 24"><path d="M12 3c1 3.5 5 6 5 10.5A5 5 0 0 1 7 13.5C7 11 8.5 9.5 9.5 8c.3 1.8 1.2 2.8 2.2 3.2C11.2 8.5 11.3 5.5 12 3z"/></svg>',
      bron: '<svg viewBox="0 0 24 24"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/></svg>',
    };
    inhoud.innerHTML = `
      <article class="recept">
        <header class="recept-held met-foto">
          ${r.foto ? galerijHtml(alleFotos(r)) : fotoBlok(r, 'held-foto')}
          <div class="held-tekst">
            ${r.categorie ? `<p class="bovenschrift">${esc(r.categorie)}</p>` : ''}
            <h1>${esc(r.titel)}</h1>
            ${r.beschrijving ? `<p class="beschrijving">${esc(r.beschrijving)}</p>` : ''}
            <div class="kenmerken">
              ${r.tijd ? kenmerk(ICOON.tijd, esc(tijdTekst(r.tijd))) : ''}
              ${r.voeding?.kcal ? kenmerk(ICOON.kcal, `${r.voeding.bron === 'geschat' ? 'ca. ' : ''}${getal(r.voeding.kcal)} kcal${voedingPer(r) === 'persoon' ? ' p.p.' : ` per ${esc(voedingPer(r))}`}`) : ''}
              ${bron ? kenmerk(ICOON.bron, bron) : ''}
              ${keren.length ? kenmerk(ICOON.gekookt, `${keren.length}× gekookt, laatst ${esc(geledenTekst(keren[0]))}`) : ''}
            </div>
            ${r.tags?.length ? `<p class="chips">${r.tags.map((t) => `<span class="chip tag">#${esc(t)}</span>`).join('')}</p>` : ''}
            <div class="knoppen">
              <a class="knop hoofd groot" href="#/r/${encodeURIComponent(id)}/koken">
                <svg viewBox="0 0 24 24"><path d="M4 11h16v2a7 7 0 0 1-7 7h-2a7 7 0 0 1-7-7v-2z"/><path d="M9 4c0 2 2 2 2 4M13 4c0 2 2 2 2 4"/></svg> Gaan koken</a>
              <button class="knop groot" data-actie="boodschappen">
                <svg viewBox="0 0 24 24"><path d="M4 5h2l2 11h10l2-8H7"/><circle cx="9.5" cy="19.5" r="1.3"/><circle cx="16.5" cy="19.5" r="1.3"/></svg> Op de boodschappenlijst</button>
              <button class="knop groot" data-actie="menu">${KALENDER} ${data.opMenu(id) ? `Op het menu: ${esc(dagTekst(data.opMenu(id)).toLowerCase())}` : 'Op het menu'}</button>
              <button class="knop groot gekookt-knop ${vandaagGekookt ? 'aan' : ''}" data-actie="gekookt" aria-pressed="${vandaagGekookt}">
                <svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg> ${vandaagGekookt ? 'Vandaag gekookt' : 'Gekookt'}</button>
            </div>
          </div>
        </header>
        <div class="recept-kolommen">
          <section class="ingredienten papier">
            <div class="sectie-kop"><h2>Ingrediënten</h2>${personenKnop(r, p)}</div>
            <ul class="ing-lijst">${ingredientenHtml(r, factor) || '<li class="zacht">Nog geen ingrediënten.</li>'}</ul>
            ${voedingHtml(r)}
          </section>
          <section class="bereiding">
            <h2>Bereiding</h2>
            <ol class="stappen">${stappenHtml(r, true) || '<li class="zacht">Nog geen bereiding.</li>'}</ol>
          </section>
        </div>
        <section class="notities">
          <h2>Notities</h2>
          ${(r.notities || []).map((n, i) => `
            <div class="notitie">
              <p>${esc(n.tekst)}</p>
              <small>${esc([n.door, datumTekst(n.datum)].filter(Boolean).join(' · '))}</small>
              <button class="knop klein licht" data-actie="wis-notitie" data-i="${i}" aria-label="Notitie verwijderen">×</button>
            </div>`).join('')}
          <form class="notitie-nieuw">
            <textarea name="tekst" rows="1" placeholder="Notitie toevoegen, bijv. “volgende keer minder zout”"></textarea>
            <button class="knop" type="submit">Bewaar</button>
          </form>
        </section>
      </article>`;
    laadFotos();
    zetGalerijOp($('.galerij', inhoud), fotoNr, (n) => { fotoNr = n; });
    // alle foto's alvast ophalen, dan zijn ze er ook zonder internet
    for (const p of (r.fotos || [])) data.fotoUrl(p).catch(() => {});
  };
  teken();
  opruimen.push(data.opWijziging(() => { if (!document.activeElement?.matches('textarea')) teken(); }));

  const kenmerkActie = async (a) => {
    const r = data.recept(id);
    if (!r) return;
    try {
      if (a === 'favoriet') {
        const aan = !r.favoriet;
        tik();
        await data.wijzigKenmerk(id, (x) => { if (aan) x.favoriet = true; else delete x.favoriet; }, aan ? 'Favoriet' : 'Geen favoriet meer');
      }
      if (a === 'gekookt') {
        const dag = data.vandaag();
        const al = data.gekookt(r)[0] === dag;
        if (al && !confirm('“Vandaag gekookt” weer weghalen?')) return;
        tik();
        await data.wijzigKenmerk(id, (x) => {
          x.gekookt = al ? data.gekookt(x).filter((d) => d !== dag) : [dag, ...data.gekookt(x)];
          if (!x.gekookt.length) delete x.gekookt;
        }, al ? 'Gekookt weggehaald' : 'Gekookt');
        if (!al) meld('Fijn! Bewaard dat je dit vandaag gekookt hebt');
      }
    } catch (err) { meld(navigator.onLine ? err.message : 'Geen verbinding: probeer het straks nog eens', true); }
  };
  kop.onclick = (e) => { if (e.target.closest('[data-actie=favoriet]')) kenmerkActie('favoriet'); };
  inhoud.onclick = async (e) => {
    const a = e.target.closest('[data-actie]')?.dataset.actie;
    const r = data.recept(id);
    const groot = e.target.closest('[data-foto-nr]');
    if (groot && r) { opruimen.push(openFotoscherm(alleFotos(r), +groot.dataset.fotoNr, data.fotoUrl)); return; }
    if (!a || !r) return;
    if (a === 'gekookt') return kenmerkActie(a);
    if (a === 'min' || a === 'plus') {
      const { p } = factorVoor(r);
      personenKeuze.set(id, Math.max(1, p + (a === 'plus' ? 1 : -1)));
      teken();
    }
    if (a === 'boodschappen') kiesBoodschappen(r);
    if (a === 'menu') kiesDag(r);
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

// ---------- weekmenu ----------
const KALENDER = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/></svg>';
function dagTekst(dag, kort = false) {
  const d = data.dagenVanaf(data.vandaag(), 2);
  if (dag === d[0]) return 'Vandaag';
  if (dag === d[1]) return 'Morgen';
  const [j, m, dd] = dag.split('-').map(Number);
  return new Date(j, m - 1, dd).toLocaleDateString('nl-NL', kort ? { weekday: 'long' } : { weekday: 'long', day: 'numeric', month: 'short' });
}
const metHoofdletter = (t) => t[0].toUpperCase() + t.slice(1);
const menuMeta = (r) => [r.categorie, tijdTekst(r.tijd), r.voeding?.kcal ? `${r.voeding.bron === 'geschat' ? 'ca. ' : ''}${Math.round(r.voeding.kcal)} kcal` : ''].filter(Boolean).map(esc).join(' · ');

// venster: op welke dag komt dit recept?
function kiesDag(r) {
  const v = $('#venster');
  const dagen = data.dagenVanaf();
  v.innerHTML = `
    <form method="dialog" class="venster-inhoud">
      <h2>Wanneer eten we dit?</h2>
      <p class="zacht">${esc(r.titel)}</p>
      <ul class="dagkeuze">${dagen.map((d) => {
        const al = data.menuVoor(d).map((id) => data.recept(id)?.titel).filter(Boolean);
        const hier = data.menuVoor(d).includes(r.id);
        return `<li><button class="${hier ? 'aan' : ''}" value="${d}" ${hier ? 'disabled' : ''}><b>${esc(metHoofdletter(dagTekst(d)))}</b>
          <small>${hier ? 'Staat er al' : al.length ? esc(al.join(', ')) : 'Nog niets gepland'}</small></button></li>`;
      }).join('')}</ul>
      <div class="knoppen"><button class="knop" value="nee">Annuleren</button></div>
    </form>`;
  v.showModal();
  v.onclose = async () => {
    const dag = v.returnValue;
    if (!/^\d{4}-/.test(dag)) return;
    tik();
    await data.wijzigMenu({ soort: 'zet', dag, id: r.id });
    meld(`Op het menu: ${dagTekst(dag).toLowerCase()}`);
  };
}

// venster: welk recept op deze dag? (favorieten eerst, met zoeken)
function kiesRecept(dag) {
  const v = $('#venster');
  const al = data.menuVoor(dag);
  const alle = data.recepten().filter((r) => !al.includes(r.id));
  const favs = alle.filter((r) => r.favoriet).sort((a, b) => data.laatstGekookt(a).localeCompare(data.laatstGekookt(b)));
  const rest = alle.filter((r) => !r.favoriet);
  const item = (r) => `<li data-titel="${esc(normaal(r.titel + ' ' + (r.categorie || '') + ' ' + (r.tags || []).join(' ')))}"><button value="${esc(r.id)}">
      ${fotoBlok(r, 'mini')}<span><b>${esc(r.titel)}</b><small>${r.favoriet ? `${HART} ` : ''}${menuMeta(r)}${data.laatstGekookt(r) ? ` · ${esc(geledenTekst(data.laatstGekookt(r)))}` : ''}</small></span></button></li>`;
  v.innerHTML = `
    <form method="dialog" class="venster-inhoud kies-recept">
      <h2>Wat eten we ${esc(dagTekst(dag).toLowerCase())}?</h2>
      <input type="search" placeholder="Zoek recept" class="kies-zoek" enterkeyhint="search">
      <div class="kies-lijsten">
        ${favs.length ? `<p class="kies-kop">Favorieten <small>(wat het langst geleden is bovenaan)</small></p><ul class="receptkeuze">${favs.map(item).join('')}</ul>` : ''}
        <p class="kies-kop">${favs.length ? 'Alle andere recepten' : 'Alle recepten'}</p><ul class="receptkeuze">${rest.map(item).join('')}</ul>
      </div>
      <div class="knoppen"><button class="knop" value="nee">Annuleren</button></div>
    </form>`;
  v.showModal();
  laadFotos(v);
  const zoek = $('.kies-zoek', v);
  zoek.oninput = () => {
    const t = normaal(zoek.value).split(/\s+/).filter(Boolean);
    $$('.receptkeuze li', v).forEach((li) => { li.hidden = !t.every((w) => li.dataset.titel.includes(w)); });
    $$('.receptkeuze', v).forEach((ul) => { ul.previousElementSibling.hidden = ul.hidden = !$$('li:not([hidden])', ul).length; });
  };
  v.onclose = async () => {
    const id = v.returnValue;
    if (!id || id === 'nee' || !data.recept(id)) return;
    tik();
    await data.wijzigMenu({ soort: 'zet', dag, id });
  };
}

// venster: boodschappen voor de geplande recepten van de komende week
function menuBoodschappen() {
  const gepland = data.dagenVanaf().flatMap((d) => data.menuVoor(d).map((id) => ({ d, r: data.recept(id) }))).filter((x) => x.r);
  if (!gepland.length) { meld('Er staat nog niets op het menu'); return; }
  const v = $('#venster');
  const lijst = gepland.map(({ d, r }, nr) => ({ d, r, nr, items: (r.ingredienten || []).map((i, n) => ({ i: schaal(i, factorVoor(r).factor), n })).filter((x) => !x.i.kop) }));
  v.innerHTML = `
    <form method="dialog" class="venster-inhoud">
      <h2>Boodschappen voor het menu</h2>
      <p class="zacht">Haal weg wat je al in huis hebt.</p>
      <div class="keuze-groepen">${lijst.map(({ d, r, nr, items }) => `
        <label class="kies-kop groep-kop"><input type="checkbox" data-groep="${nr}" checked> ${esc(metHoofdletter(dagTekst(d)))}: ${esc(r.titel)}${r.personen ? ` <small>(${factorVoor(r).p} pers.)</small>` : ''}</label>
        <ul class="keuzelijst" data-groep-lijst="${nr}">${items.map(({ i, n }) => `<li><label><input type="checkbox" name="i" value="${nr}:${n}" checked>
          <span class="hv">${esc(toonHoeveelheid(i))}</span> <span>${esc(i.naam)}</span></label></li>`).join('')}</ul>`).join('')}
      </div>
      <div class="knoppen">
        <button class="knop" value="nee">Annuleren</button>
        <button class="knop hoofd" value="ja">Toevoegen</button>
      </div>
    </form>`;
  v.showModal();
  $('.keuze-groepen', v).onchange = (e) => {
    const g = e.target.dataset.groep;
    if (g) $$(`[data-groep-lijst="${g}"] input`, v).forEach((x) => { x.checked = e.target.checked; });
  };
  v.onclose = async () => {
    if (v.returnValue !== 'ja') return;
    const gekozen = new Set($$('input[name=i]:checked', v).map((x) => x.value));
    const nieuw = lijst.flatMap(({ r, nr, items }) => items.filter(({ n }) => gekozen.has(`${nr}:${n}`)).map(({ i }) => ({
      id: Math.random().toString(36).slice(2, 10),
      naam: i.naam, hoeveelheid: i.hoeveelheid, eenheid: i.eenheid,
      sleutel: sleutelVan(i), recept: r.titel, gedaan: false,
    })));
    if (!nieuw.length) return;
    await data.wijzigBoodschappen({ soort: 'toevoegen', items: nieuw });
    meld(`${nieuw.length} ${nieuw.length === 1 ? 'ingrediënt' : 'ingrediënten'} op de lijst`);
  };
}

function schermMenu() {
  zetKop({
    titel: 'Menu', groot: true,
    acties: `<button class="knop" data-actie="boodschappen"><svg viewBox="0 0 24 24"><path d="M4 5h2l2 11h10l2-8H7"/><circle cx="9.5" cy="19.5" r="1.3"/><circle cx="16.5" cy="19.5" r="1.3"/></svg> <span class="breed-alleen">Boodschappen voor het menu</span><span class="smal-alleen">Boodschappen</span></button>`,
  });
  const teken = () => {
    const alle = data.recepten();
    const dagen = data.dagenVanaf();
    const favs = alle.filter((r) => r.favoriet)
      .sort((a, b) => data.laatstGekookt(a).localeCompare(data.laatstGekookt(b)) || a.titel.localeCompare(b.titel, 'nl'));
    inhoud.innerHTML = `
      <div class="menu-scherm">
        <section class="menu-week">
          <h2>De komende week</h2>
          <ol class="dagen">${dagen.map((d, i) => {
            const ids = data.menuVoor(d);
            return `<li class="dag ${i < 2 ? 'dichtbij' : ''}">
              <p class="dag-naam"><b>${esc(metHoofdletter(dagTekst(d, i > 1)))}</b>${i > 1 ? `<small>${esc(new Date(...d.split('-').map((x, k) => +x - (k === 1))).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' }))}</small>` : ''}</p>
              <div class="dag-inhoud">
                ${ids.map((id) => { const r = data.recept(id); return r ? `
                  <div class="gepland">
                    <a href="#/r/${encodeURIComponent(id)}">${fotoBlok(r, 'mini')}<span><b>${esc(r.titel)}</b><small>${menuMeta(r)}</small></span></a>
                    <button class="knop rond klein licht" data-weg="${esc(id)}" data-dag="${d}" aria-label="Van het menu halen">×</button>
                  </div>` : ''; }).join('')}
                <button class="${ids.length ? 'nog-een' : 'leeg-dag'}" data-kies="${d}">${ids.length ? '+ Nog iets' : '+ Kies een recept'}</button>
              </div>
            </li>`;
          }).join('')}</ol>
        </section>
        <section class="menu-favorieten">
          <div class="sectie-kop"><h2>Favorieten</h2>${favs.length ? '<span class="zacht">langst niet gegeten bovenaan</span>' : ''}</div>
          ${favs.length ? `<div class="raster menu-raster">${favs.map((r) => `
            <div class="menu-kaart">
              ${kaartHtml(r, { gekookt: true })}
              <button class="knop klein" data-plan="${esc(r.id)}">${KALENDER} ${data.opMenu(r.id) ? esc(metHoofdletter(dagTekst(data.opMenu(r.id)))) : 'Op het menu'}</button>
            </div>`).join('')}</div>`
            : `<p class="leeg-tekst">Nog geen favorieten. Tik bij een recept op het ${HART} om het hier te zien.</p>`}
        </section>
      </div>`;
    laadFotos(inhoud);
  };
  inhoud.onclick = async (e) => {
    const kies = e.target.closest('[data-kies]');
    if (kies) return kiesRecept(kies.dataset.kies);
    const plan = e.target.closest('[data-plan]');
    if (plan) return kiesDag(data.recept(plan.dataset.plan));
    const weg = e.target.closest('[data-weg]');
    if (weg) { tik(); await data.wijzigMenu({ soort: 'weg', dag: weg.dataset.dag, id: weg.dataset.weg }); }
  };
  kop.onclick = (e) => { if (e.target.closest('[data-actie=boodschappen]')) menuBoodschappen(); };
  teken();
  opruimen.push(data.opWijziging(teken));
  opruimen.push(trekVernieuw(async () => {
    zoekNieuweVersie();
    try { await data.synchroniseer(); meld('Bijgewerkt'); } catch (err) { meld(err.message, true); }
  }));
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

  // scherm aan houden zolang je kookt
  houdSchermAan('kookstand', true);
  opruimen.push(() => houdSchermAan('kookstand', false));
  const schermAan = () => { const w = $('.wake'); if (w) w.textContent = schermBlijftAan() ? 'Scherm blijft aan' : ''; };
  document.addEventListener('schermaan', schermAan);
  opruimen.push(() => document.removeEventListener('schermaan', schermAan));
  const laatste = () => stap >= stappen.length - 1;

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
            <p class="staptekst ${tekst.length > 260 ? 'lang' : ''}">${esc(bijElkaar(tekst))}</p>
            <div class="timer-knoppen">${tijdenIn(tekst).map((t) => `<button class="knop" data-timer="${t.sec}" data-label="${esc(t.label)}" data-titel="${esc(r.titel)}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/></svg> Timer ${esc(t.label)}</button>`).join('')}</div>
          </section>
        </div>
        <div class="koken-nav">
          <button class="knop groot" data-actie="vorige" ${stap === 0 ? 'disabled' : ''}>‹ Vorige</button>
          <div class="puntjes">${stappen.map((_, i) => `<span class="${i === stap ? 'aan' : i < stap ? 'klaar' : ''}"></span>`).join('')}</div>
          ${laatste() ? `<button class="knop hoofd groot" data-actie="klaar">${data.gekookt(r)[0] === data.vandaag() ? 'Klaar' : 'Klaar, gekookt!'}</button>`
            : '<button class="knop hoofd groot" data-actie="volgende">Volgende ›</button>'}
        </div>
      </div>`;
    $$('[data-ing]').forEach((li) => li.classList.toggle('af', afgevinkt.has(li.dataset.ing)));
    schermAan();
  };

  const naar = (n) => { stap = Math.max(0, Math.min(stappen.length - 1, n)); teken(); };
  inhoud.onclick = (e) => {
    const a = e.target.closest('[data-actie]')?.dataset.actie;
    if (a === 'vorige') naar(stap - 1);
    if (a === 'volgende') naar(stap + 1);
    if (a === 'ing') { toonIng = !toonIng; teken(); }
    if (a === 'min' || a === 'plus') { const { p } = factorVoor(r); personenKeuze.set(id, Math.max(1, p + (a === 'plus' ? 1 : -1))); teken(); }
    const li = e.target.closest('[data-ing]');
    if (li) { afgevinkt.has(li.dataset.ing) ? afgevinkt.delete(li.dataset.ing) : afgevinkt.add(li.dataset.ing); li.classList.toggle('af'); }
    if (a === 'klaar') {
      const dag = data.vandaag();
      if (data.gekookt(r)[0] !== dag) {
        data.wijzigKenmerk(id, (x) => { x.gekookt = [dag, ...data.gekookt(x)]; }, 'Gekookt')
          .then(() => meld('Eet smakelijk! Bewaard dat je dit vandaag gekookt hebt'))
          .catch(() => meld('Niet bewaard (geen verbinding). Tik later in het recept op “Gekookt”.', true));
      }
      location.hash = '#/r/' + encodeURIComponent(id);
      return;
    }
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
}

// ---------- nieuw recept ----------
function schermNieuw() {
  zetKop({ titel: 'Recept toevoegen', terug: '#/recepten' });
  inhoud.innerHTML = `
    <div class="smal toevoegen">
      <label class="tegel hoofdtegel">
        <input type="file" accept="image/*" multiple hidden id="fotos-kiezen">
        <span class="tegel-icoon"><svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="14" rx="3"/><circle cx="12" cy="13" r="3.6"/><path d="M8.5 6l1.4-2.2h4.2L15.5 6"/></svg></span>
        <span class="tegel-tekst"><b>Van een foto</b>
          <small>Kookboek, tijdschrift of papiertje. Kies één of meer foto’s tegelijk, ook van het gerecht zelf. De app leest de tekst en zet de foto’s van het gerecht erbij.</small></span>
        <span class="tegel-pijl">›</span>
      </label>
      <form class="tegel" id="via-url">
        <span class="tegel-icoon"><svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg></span>
        <span class="tegel-tekst"><b>Van een website</b>
          <small>Plak het webadres van een receptpagina.</small>
          <span class="rij">
            <input type="url" name="url" placeholder="https://…" required inputmode="url" autocapitalize="off">
            <button class="knop hoofd" type="submit">Ophalen</button>
          </span>
          <small class="voortgang" hidden></small>
        </span>
      </form>
      <a class="tegel" href="#/bewerk/nieuw">
        <span class="tegel-icoon"><svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13 7l4 4"/></svg></span>
        <span class="tegel-tekst"><b>Zelf typen</b><small>Begin met een leeg recept.</small></span>
        <span class="tegel-pijl">›</span>
      </a>
    </div>`;

  $('#fotos-kiezen').onchange = async (e) => {
    const bestanden = [...e.target.files];
    if (!bestanden.length) return;
    const urls = bestanden.map((b) => URL.createObjectURL(b));
    opruimen.push(() => urls.forEach((u) => URL.revokeObjectURL(u)));
    inhoud.innerHTML = `
      <div class="smal bezig-scherm">
        <div class="mini-fotos">${urls.map((u) => `<img src="${u}" alt="">`).join('')}</div>
        <h2>Recept lezen</h2>
        <p class="stap zacht">Even geduld…</p>
        <div class="voortgangsbalk"><span></span></div>
        <p class="zacht klein-tekst">Dit gebeurt op je eigen apparaat. De eerste keer duurt het wat langer.</p>
      </div>`;
    try {
      const res = await herkenRecept(bestanden, (t) => { const el = $('.bezig-scherm .stap'); if (el) el.textContent = t; });
      const r = res.recept;
      const soort = raadSoort(r);
      concept = {
        recept: {
          titel: r.titel, personen: r.personen, tijd: r.tijd, categorie: soort, tags: [],
          bron: { naam: '', url: '' }, beschrijving: r.beschrijving,
          ingredienten: r.ingredienten.map(leesRegel).filter(Boolean), stappen: r.stappen, notities: [],
          ...(r.voeding ? { voeding: r.voeding } : {}),
        },
        // meer foto's gekozen = alles bewaren, ook de bladzijden met tekst; bij één foto is dat een keuze (knop)
        fotos: [...(res.foto ? [{ blob: res.foto, bron: res.bron }] : []),
          ...[...res.meerFotos, ...(bestanden.length > 1 ? res.bladzijden : [])].map((blob) => ({ blob, bron: blob }))],
        bladzijden: bestanden.length > 1 ? [] : res.bladzijden,
        opruimen: [],
        melding: r.ingredienten.length || r.stappen.length
          ? `Gelezen uit je foto. Kijk alles even na, vooral de hoeveelheden${soort ? `; de soort (${soort}) is geraden en kun je hieronder wijzigen` : ''}. Tik dan op Opslaan.`
          : 'Er is weinig tekst gevonden. Vul het recept aan, of probeer een scherpere foto.',
      };
      location.hash = '#/bewerk/nieuw';
    } catch (err) {
      console.error(err);
      inhoud.innerHTML = `
        <div class="smal leeg-staat">
          <h2>Dat lukte niet</h2>
          <p>${esc(err.message || 'De foto kon niet worden gelezen.')}</p>
          <div class="knoppen"><a class="knop" href="#/bewerk/nieuw">Zelf typen</a><button class="knop hoofd" data-actie="opnieuw">Opnieuw</button></div>
        </div>`;
      inhoud.onclick = (ev) => { if (ev.target.closest('[data-actie=opnieuw]')) schermNieuw(); };
    }
  };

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
      const vanSite = CATEGORIEEN.find((c) => i.categorie?.some((x) => normaal(x).startsWith(normaal(c).slice(0, 5))));
      const cat = vanSite || raadSoort({ titel: i.titel, beschrijving: i.beschrijving, ingredienten: i.ingredienten });
      concept = {
        recept: {
          titel: i.titel, personen: i.personen, tijd: i.tijd, categorie: cat,
          tags: (i.tags || []).map((t) => t.toLowerCase()), bron: i.bron, beschrijving: i.beschrijving,
          ingredienten: (i.ingredienten || []).map(leesRegel).filter(Boolean),
          stappen: i.stappen || [], foto: res.foto || '', notities: [],
          ...(i.voeding ? { voeding: i.voeding } : {}),
        },
        opruimen: [res.pad, ...(res.foto ? [res.foto] : [])],
        melding: !vanSite && cat ? `De soort (${cat}) is geraden; je kunt hem hieronder wijzigen.` : '',
      };
      location.hash = '#/bewerk/nieuw';
    } catch (err) {
      v.textContent = err.message;
      klaar();
    }
  };
}

// ---------- bewerken ----------
// voedingswaarde uit het bewerkscherm; bij een wijziging geldt de bron niet meer
function leesVoeding(f, oud) {
  const v = { ...(oud || {}) };
  let anders = false;
  for (const [k] of VOEDING) {
    const tekst = f[`v-${k}`].value.trim().replace(',', '.');
    const n = tekst === '' ? null : Math.max(0, +tekst);
    if ((oud?.[k] ?? null) !== n) anders = true;
    if (n == null || Number.isNaN(n)) delete v[k]; else v[k] = n;
  }
  if (!VOEDING.some(([k]) => v[k] != null)) return undefined;
  if (anders) delete v.bron;
  return v;
}

function schermBewerk(id) {
  const nieuw = id === 'nieuw';
  const bestaand = nieuw ? null : data.recept(id);
  if (!nieuw && !bestaand) { location.replace('#/'); return; }
  const c = nieuw ? concept : null;
  concept = null;
  const r = structuredClone(bestaand || c?.recept || { titel: '', personen: 4, categorie: '', tags: [], bron: { naam: '', url: '' }, ingredienten: [], stappen: [], notities: [] });
  const origineleSha = nieuw ? null : data.receptSha(id);
  const opruimLijst = c?.opruimen || [];
  // foto's op volgorde (de eerste is de hoofdfoto): { pad } = staat al opgeslagen, { blob, bron } = nieuw
  // (bron = de volledige foto, om opnieuw bij te snijden)
  const fotos = c?.fotos || alleFotos(r).map((pad) => ({ pad }));
  let bladzijden = c?.bladzijden || []; // gelezen bladzijden, op verzoek mee te bewaren
  let gekozenFoto = 0;
  let opgeslagen = false;
  opruimen.push(() => { if (!opgeslagen && opruimLijst.length) data.ruimOp(opruimLijst).catch(() => {}); });

  zetKop({ titel: nieuw ? 'Nieuw recept' : 'Bewerken', terug: nieuw ? '#/nieuw' : `#/r/${encodeURIComponent(id)}` });
  inhoud.innerHTML = `
    <form id="bewerk" class="formulier bewerk" autocomplete="off">
      ${c?.melding ? `<p class="banner">${esc(c.melding)}</p>` : ''}
      <div class="bewerk-boven">
        <div class="foto-kiezer">
          <div id="foto-vak"></div>
          <label class="knop hoofd foto-erbij"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg> Foto’s toevoegen<input type="file" accept="image/*" name="foto" multiple hidden></label>
          <button type="button" class="knop" data-actie="bladzijden" hidden></button>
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
          <fieldset class="voeding-velden">
            <legend>Voedingswaarde per ${esc(voedingPer(r))} <small>(mag leeg blijven)</small></legend>
            ${VOEDING.map(([k, naam, eenheid]) => `<label>${k === 'kcal' ? 'Calorieën (kcal)' : `${naam[0].toUpperCase() + naam.slice(1)} (${eenheid})`}
              <input name="v-${k}" type="number" inputmode="decimal" min="0" step="any" value="${esc(r.voeding?.[k] ?? '')}"></label>`).join('')}
          </fieldset>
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
  const f = $('#bewerk');
  const fotoAdres = (x) => (x.url ||= URL.createObjectURL(x.blob));
  opruimen.push(() => fotos.forEach((x) => { if (x.url) URL.revokeObjectURL(x.url); }));
  const fotoImg = (x) => (x.blob ? `<img src="${fotoAdres(x)}" alt="">` : `<img data-foto="${esc(x.pad)}" alt="">`);
  const tekenFotos = () => {
    gekozenFoto = Math.max(0, Math.min(gekozenFoto, fotos.length - 1));
    const x = fotos[gekozenFoto];
    $('#foto-vak', f).innerHTML = x ? `
      <div class="foto">${fotoImg(x)}${gekozenFoto === 0 && fotos.length > 1 ? '<span class="foto-label">Hoofdfoto</span>' : ''}</div>
      ${fotos.length > 1 ? `<div class="foto-strook">${fotos.map((y, i) => `<button type="button" class="foto ${i === gekozenFoto ? 'aan' : ''}" data-kies-foto="${i}" aria-label="Foto ${i + 1}${i ? '' : ' (hoofdfoto)'}">${fotoImg(y)}</button>`).join('')}</div>` : ''}
      <div class="foto-knoppen">
        ${gekozenFoto > 0 ? '<button type="button" class="knop" data-actie="hoofdfoto">Maak hoofdfoto</button>' : ''}
        <button type="button" class="knop" data-actie="snij">Bijsnijden</button>
        <button type="button" class="knop licht" data-actie="geen-foto">Weghalen</button>
      </div>` : '<div class="foto leeg"><span>Geen foto</span></div>';
    const b = $('[data-actie=bladzijden]', f);
    b.hidden = !bladzijden.length;
    b.textContent = bladzijden.length === 1 ? 'Bewaar ook de gelezen bladzijde' : `Bewaar ook de ${bladzijden.length} gelezen bladzijden`;
    laadFotos($('#foto-vak', f));
  };
  tekenFotos();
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
    const bestanden = [...f.foto.files];
    f.foto.value = ''; // zo kan dezelfde foto later nog eens gekozen worden
    if (!bestanden.length) return;
    const eerste = fotos.length;
    let mislukt = 0;
    for (const b of bestanden) {
      try {
        const blob = await data.verklein(b);
        if (!blob) throw new Error('leeg');
        fotos.push({ blob, bron: blob });
      } catch { mislukt++; }
    }
    if (!f.isConnected) return;
    if (fotos.length > eerste) gekozenFoto = eerste;
    tekenFotos();
    if (mislukt) meld(mislukt === 1 ? 'Eén foto kan niet worden gelezen' : `${mislukt} foto’s kunnen niet worden gelezen`, true);
  };
  f.onclick = async (e) => {
    const kies = e.target.closest('[data-kies-foto]');
    if (kies) { gekozenFoto = +kies.dataset.kiesFoto; tekenFotos(); return; }
    const a = e.target.closest('[data-actie]')?.dataset.actie;
    if (a === 'snij') {
      const x = fotos[gekozenFoto];
      const bron = x.bron ? URL.createObjectURL(x.bron) : x.blob ? fotoAdres(x) : await data.fotoUrl(x.pad).catch(() => null);
      if (!bron) { meld('Deze foto kan nu niet worden geladen', true); return; }
      const uit = await bijsnijden(bron);
      const nr = fotos.indexOf(x);
      if (uit && nr >= 0) { fotos[nr] = { blob: uit, bron: x.bron }; tekenFotos(); }
    }
    if (a === 'hoofdfoto') {
      fotos.unshift(...fotos.splice(gekozenFoto, 1));
      gekozenFoto = 0;
      tekenFotos();
    }
    if (a === 'geen-foto') { fotos.splice(gekozenFoto, 1); tekenFotos(); }
    if (a === 'bladzijden') {
      fotos.push(...bladzijden.map((blob) => ({ blob, bron: blob })));
      bladzijden = [];
      tekenFotos();
    }
    if (a === 'verwijder') {
      if (!confirm(`"${bestaand.titel}" verwijderen? (Via de geschiedenis op GitHub is het later nog terug te halen.)`)) return;
      const klaar = bezigKnop(e.target, 'Verwijderen…');
      try { await data.verwijderRecept(id); meld('Recept verwijderd'); location.hash = '#/recepten'; }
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
      voeding: leesVoeding(f, r.voeding),
      ingredienten: leesRegels(f.ingredienten.value),
      stappen: f.stappen.value.split(/\n+/).map((s) => s.trim()).filter(Boolean),
      door: r.door || instellingen().naam,
    };
    const klaar = bezigKnop(e.submitter || $('button[type=submit]', f), 'Opslaan…');
    const opslaan = (forceer) => data.bewaarRecept(nieuwR, { origineleSha, fotos, opruimen: opruimLijst, forceer });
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
  opruimen.push(trekVernieuw(async () => {
    zoekNieuweVersie();
    try { await data.synchroniseer(); meld('Bijgewerkt'); } catch (err) { meld(err.message, true); }
  }));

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
    if (c) { tik(); data.wijzigBoodschappen({ soort: 'afvinken', id: c.dataset.id, gedaan: c.checked }); }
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
      <section class="kaartje begin-foto">
        <h2>Foto op de beginpagina</h2>
        <div class="rij">
          <img id="kok-klein" alt="" hidden>
          <label class="knop">Andere foto kiezen<input type="file" accept="image/*" id="kok-kiezen" hidden></label>
        </div>
      </section>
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
  data.fotoUrl(data.KOKFOTO).then((u) => { if (u) { $('#kok-klein').src = u; $('#kok-klein').hidden = false; } }).catch(() => {});
  $('#kok-kiezen').onchange = async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    const url = URL.createObjectURL(f);
    const uit = await bijsnijden(url, null, 'Kies het stuk van de foto dat op de beginpagina komt; maak het kader groter of kleiner met de hoeken.');
    URL.revokeObjectURL(url);
    if (!uit) return;
    meld('Foto opslaan…');
    try {
      await data.bewaarKokFoto(await data.verklein(uit, 1200));
      meld('Foto op de beginpagina gewijzigd');
      schermMeer();
    } catch (err) { meld(err.message, true); }
  };
  $('#naam').onsubmit = (e) => { e.preventDefault(); bewaarInstellingen({ naam: e.target.naam.value.trim() }); meld('Naam bewaard'); };
  inhoud.onclick = async (e) => {
    const a = e.target.closest('[data-actie]')?.dataset.actie;
    if (a === 'sync') {
      zoekNieuweVersie();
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
      <label>Titel <input name="titel" value="${esc(APPNAAM)}"></label>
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

// ---------- nieuwe versie ----------
// De app blijft op iPad/iPhone lang open staan. Daarom zelf kijken of er een nieuwe versie is en dan opnieuw laden,
// maar alleen als er niets verloren kan gaan; anders bij het eerstvolgende gewone scherm.
let nieuweVersie = '';
async function zoekNieuweVersie() {
  try {
    const res = await fetch('sw.js', { cache: 'no-store' });
    const v = res.ok && (await res.text()).match(/CACHE = 'kookboek-([\d.]+)'/)?.[1];
    if (!v || v === VERSIE) return;
    nieuweVersie = v;
    laadNieuweVersie();
  } catch { /* geen internet: later nog eens */ }
}
function laadNieuweVersie() {
  if (!nieuweVersie) return false;
  const vorige = JSON.parse(sessionStorage.getItem('bijgewerkt') || '{}');
  if (vorige.v === nieuweVersie && Date.now() - vorige.t < 600e3) return false; // nooit blijven herladen
  if (!['', 'recepten', 'menu', 'boodschappen', 'meer'].includes(route().naam)) return false;
  if ($('dialog[open]') || timersLopen() || gh.isAanHetSchrijven()) return false;
  if (document.activeElement?.matches('input, textarea, select')) return false;
  if ($$('textarea, input:not([type=search])', inhoud).some((x) => x.value !== x.defaultValue)) return false;
  sessionStorage.setItem('bijgewerkt', JSON.stringify({ v: nieuweVersie, t: Date.now() }));
  location.reload();
  return true;
}

// ---------- start ----------
async function start() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  window.addEventListener('hashchange', () => {
    if (laadNieuweVersie()) return;
    if (document.body.dataset.scherm === 'recepten') lijstY = window.scrollY;
    const overgang = document.startViewTransition && !geveegd && document.visibilityState === 'visible' &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches;
    geveegd = false;
    // Altijd precies één keer tekenen, ook als de browser de overgang afbreekt (bijv. app op de achtergrond).
    let getekend = false;
    const teken = () => { if (!getekend) { getekend = true; toon(); } };
    if (overgang) {
      const vt = document.startViewTransition(teken);
      vt.ready.catch(() => {});
      vt.finished.catch(() => {}).then(teken);
      setTimeout(teken, 600);
    } else teken();
  });
  terugVegen({ pagina: $('#pagina'), kop, naVegen: (href) => { geveegd = true; location.hash = href; } });
  // nogmaals op de actieve tab tikken = terug naar boven (zoals in iOS-apps)
  $('#tabs').addEventListener('click', (e) => {
    const a = e.target.closest('a.actief');
    if (a && (location.hash || '#/') === a.getAttribute('href') && window.scrollY > 0) { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  });
  zetTimersOp();
  await data.laadLokaal().catch(() => {});
  telBoodschappen();
  toon();
  const bij = JSON.parse(sessionStorage.getItem('bijgewerkt') || '{}');
  if (bij.v === VERSIE && !bij.gemeld) {
    sessionStorage.setItem('bijgewerkt', JSON.stringify({ ...bij, gemeld: true }));
    meld(`De app is bijgewerkt (versie ${VERSIE})`);
  }
  zoekNieuweVersie();
  if (isIngesteld()) {
    data.synchroniseer().catch((e) => { if (e.status === 401) meld('De sleutel werkt niet meer. Vul een nieuwe in via Meer → Sleutel vervangen.', true); });
    let laatst = Date.now();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Date.now() - laatst > 30000 && isIngesteld()) {
        laatst = Date.now();
        zoekNieuweVersie();
        data.synchroniseer().catch(() => {});
      }
    });
    window.addEventListener('online', () => data.synchroniseer().catch(() => {}));
  }
}

start();
