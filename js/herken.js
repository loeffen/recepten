// Recept herkennen uit foto's, helemaal op het apparaat (Tesseract.js, Nederlands).
// - leest de tekst met de positie van elke regel;
// - vindt de titel (grootste letters bovenin de tekst), de bijschriften, de ingrediënten en de bereiding;
// - kiest de receptfoto: een foto met (bijna) geen tekst, of anders het tekstvrije deel van een pagina.

import { deelIn } from './indeling.js';

const TESSERACT = 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js';
let werker = null;

function laadScript(src) {
  return new Promise((ok, nee) => {
    if (window.Tesseract) return ok();
    const s = document.createElement('script');
    s.src = src;
    s.onload = ok;
    s.onerror = () => nee(new Error('De tekstherkenning kon niet worden geladen. Is er internet?'));
    document.head.appendChild(s);
  });
}

async function geefWerker(voortgang) {
  if (werker) return werker;
  voortgang('Tekstherkenning klaarzetten…');
  await laadScript(TESSERACT);
  werker = await window.Tesseract.createWorker('nld');
  return werker;
}

// Foto inlezen, rechtop (EXIF) en verkleind tot max. `max` pixels.
async function naarCanvas(bron, max = 2400) {
  const bmp = await createImageBitmap(bron);
  const f = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * f);
  c.height = Math.round(bmp.height * f);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return c;
}

const woorden = (t) => t.trim().split(/\s+/).filter(Boolean).length;
const LETTER = /[\p{L}\d]/u;

// Regels opbouwen uit betrouwbare woorden; rommel uit het fotogedeelte valt zo weg.
function regelsVan(data) {
  const uit = [];
  for (const b of data.blocks || []) {
    for (const p of b.paragraphs || []) {
      for (const l of p.lines || []) {
        // cijfers (hoeveelheden) krijgen vaak een lagere zekerheid; daar zijn we soepeler
        const goed = (l.words || [])
          .map((w) => ({ ...w, text: w.text.replace(/^[*+•·®©"“”'’]+/, '') })) // opsommingsteken plakt soms aan het getal
          .filter((w) => w.text && w.confidence >= (/^[\d½¼¾/,.-]+$/.test(w.text) ? 30 : 58) &&
            LETTER.test(w.text) && (w.text.replace(/[^\p{L}\d°]/gu, '').length / w.text.length) >= 0.5);
        if (!goed.length) continue;
        // woorden in groepjes die dicht bij elkaar staan (een regel kan over foto én tekst lopen)
        const h = Math.max(...goed.map((w) => w.bbox.y1 - w.bbox.y0));
        const groepen = [];
        for (const w of goed.sort((x, y) => x.bbox.x0 - y.bbox.x0)) {
          const laatste = groepen[groepen.length - 1];
          if (laatste && w.bbox.x0 - laatste[laatste.length - 1].bbox.x1 < h * 2.2) laatste.push(w);
          else groepen.push([w]);
        }
        for (const g of groepen) {
          const tekst = g.map((w) => w.text).join(' ').replace(/\s+/g, ' ').trim();
          const letters = tekst.replace(/[^\p{L}]/gu, '').length;
          if (letters < 2 && !/\d/.test(tekst)) continue;
          if (g.length === 1 && tekst.length < 3) continue;
          const box = { x0: Math.min(...g.map((w) => w.bbox.x0)), x1: Math.max(...g.map((w) => w.bbox.x1)),
            y0: Math.min(...g.map((w) => w.bbox.y0)), y1: Math.max(...g.map((w) => w.bbox.y1)) };
          uit.push({ tekst, box, hoogte: box.y1 - box.y0, n: g.length });
        }
      }
    }
  }
  return uit;
}

// Hoeveel regels lopende tekst er boven elk punt (x) of naast elk punt (y) staan.
function dekking(regels, lengte, as) {
  const d = new Uint16Array(lengte);
  for (const r of regels) {
    if (r.n < 2) continue;
    const [a, z] = as === 'x' ? [r.box.x0, r.box.x1] : [r.box.y0, r.box.y1];
    for (let i = Math.max(0, Math.floor(a)); i < Math.min(lengte, Math.ceil(z)); i++) d[i]++;
  }
  return d;
}

// Kolom(men) waar de meeste tekst staat: x-posities met minstens 15% van de hoogste dekking.
function tekstKolom(regels, b) {
  const d = dekking(regels, b, 'x');
  const max = Math.max(0, ...d);
  if (max < 4) return null;
  const drempel = Math.max(3, max * 0.15);
  let x0 = -1, x1 = -1;
  for (let i = 0; i < b; i++) if (d[i] >= drempel) { if (x0 < 0) x0 = i; x1 = i; }
  return { x0, x1, d, drempel };
}

// Grootste strook zonder lopende tekst (naast of boven de tekstkolom), als uitsnede voor de receptfoto.
function tekstvrijeUitsnede(regels, b, h) {
  const strook = (d, drempel) => {
    let beste = [0, 0], start = -1;
    for (let i = 0; i <= d.length; i++) {
      if (i < d.length && d[i] < drempel) { if (start < 0) start = i; } else if (start >= 0) {
        if (i - start > beste[1] - beste[0]) beste = [start, i];
        start = -1;
      }
    }
    return beste;
  };
  const dx = dekking(regels, b, 'x');
  const mx = Math.max(0, ...dx);
  if (mx < 4) return null;
  const x = strook(dx, Math.max(3, mx * 0.15));
  // rijen: bezet als er lopende tekst staat; ruimte tussen regels telt mee als bezet
  const romp = regels.filter((r) => r.n >= 2);
  const regelH = romp.map((r) => r.hoogte).sort((p, q) => p - q)[Math.floor(romp.length / 2)] || 20;
  const dy = new Uint16Array(h);
  for (const r of romp) for (let i = Math.max(0, Math.floor(r.box.y0 - regelH * 1.5)); i < Math.min(h, r.box.y1 + regelH * 1.5); i++) dy[i] = 1;
  const y = strook(dy, 1);
  const kandidaten = [
    { x: x[0], y: 0, b: x[1] - x[0], h, deel: (x[1] - x[0]) / b },
    { x: 0, y: y[0], b, h: y[1] - y[0], deel: (y[1] - y[0]) / h },
  ].filter((k) => k.deel >= 0.3);
  if (!kandidaten.length) return null;
  const k = kandidaten.sort((p, q) => q.b * q.h - p.b * p.h)[0];
  const rand = Math.round(Math.min(b, h) * 0.02);
  return { x: k.x + rand, y: k.y + rand, b: k.b - 2 * rand, h: k.h - 2 * rand };
}


export async function snijUit(canvas, u, max = 1600) {
  const f = Math.min(1, max / Math.max(u.b, u.h));
  const c = document.createElement('canvas');
  c.width = Math.round(u.b * f);
  c.height = Math.round(u.h * f);
  c.getContext('2d').drawImage(canvas, u.x, u.y, u.b, u.h, 0, 0, c.width, c.height);
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85));
}

// bestanden: File[]  →  { recept: {titel, personen, tijd, beschrijving, ingredienten[], stappen[]}, foto: Blob|null, bron: Blob|null,
//   meerFotos: Blob[] (overige foto's zonder tekst), bladzijden: Blob[] (de gelezen bladzijden zelf) }
export async function herkenRecept(bestanden, voortgang = () => {}) {
  const w = await geefWerker(voortgang);
  const pagina = [];
  for (let i = 0; i < bestanden.length; i++) {
    voortgang(bestanden.length > 1 ? `Foto ${i + 1} van ${bestanden.length} lezen…` : 'Foto lezen…');
    const canvas = await naarCanvas(bestanden[i]);
    const { data } = await w.recognize(canvas, {}, { text: true, blocks: true });
    const regels = regelsVan(data);
    const tekens = regels.filter((r) => r.n >= 3).reduce((n, r) => n + r.tekst.length, 0);
    const p = { canvas, regels, tekens, kolom: null, hoofd: null };
    // tweede ronde: alleen de tekstkolom lezen (naast een foto mist de eerste ronde soms regels)
    const kolom = tekens >= 60 ? tekstKolom(regels, canvas.width) : null;
    if (kolom && kolom.x1 - kolom.x0 < canvas.width * 0.85) {
      const marge = Math.round(canvas.width * 0.03);
      const x0 = Math.max(0, kolom.x0 - marge), x1 = Math.min(canvas.width, kolom.x1 + marge);
      const strook = document.createElement('canvas');
      strook.width = x1 - x0;
      strook.height = canvas.height;
      strook.getContext('2d').drawImage(canvas, x0, 0, strook.width, strook.height, 0, 0, strook.width, strook.height);
      const tweede = await w.recognize(strook, {}, { text: true, blocks: true });
      p.kolom = { x0, x1 };
      p.hoofd = regelsVan(tweede.data).map((r) => ({ ...r, box: { ...r.box, x0: r.box.x0 + x0, x1: r.box.x1 + x0 } }));
    }
    pagina.push(p);
  }
  voortgang('Recept indelen…');

  const tekstPaginas = pagina.filter((p) => p.tekens >= 60);
  const fotoPaginas = pagina.filter((p) => p.tekens < 60);

  let titel = '';
  const bijschrift = [];
  const regelsPerPagina = tekstPaginas.map((p, pi) => {
    const kolom = p.kolom;
    const binnen = (r) => {
      if (!kolom) return true;
      const cx = (r.box.x0 + r.box.x1) / 2;
      return cx >= kolom.x0 && cx <= kolom.x1;
    };
    // leesvolgorde van de herkenning (houdt rekening met kolommen)
    const hoofd = p.hoofd ? [...p.hoofd] : p.regels.filter(binnen);
    for (const r of p.regels) if (!binnen(r) && r.n >= 3) bijschrift.push(r.tekst);
    // titel: grootste letters bovenin de tekstkolom van de eerste pagina
    if (pi === 0 && hoofd.length > 3) {
      const bovenin = hoofd.slice(0, Math.max(3, Math.ceil(hoofd.length * 0.3)));
      const grootste = Math.max(...bovenin.map((r) => r.hoogte));
      const gemiddeld = [...hoofd.map((r) => r.hoogte)].sort((x, y) => x - y)[Math.floor(hoofd.length / 2)];
      if (grootste > gemiddeld * 1.3) {
        // eerste grote regel, plus grote regels die er direct onder (of naast) staan
        const groot = hoofd.filter((r) => r.hoogte >= grootste * 0.75).sort((p, q) => p.box.y0 - q.box.y0);
        const titelRegels = [groot[0]];
        for (const r of groot.slice(1)) {
          const vorige = titelRegels[titelRegels.length - 1];
          if (r.box.y0 - vorige.box.y1 < grootste * 1.2) titelRegels.push(r); else break;
        }
        titel = titelRegels.map((r) => r.tekst).join(' ');
        for (const r of titelRegels) hoofd.splice(hoofd.indexOf(r), 1);
      }
    }
    return hoofd.map((r) => r.tekst);
  });

  const alleRegels = regelsPerPagina.flat();
  if (titel) titel = netteTitel(titel);
  const d = deelIn((titel ? titel + '\n' : '') + alleRegels.join('\n'));

  // receptfoto: een foto zonder tekst, anders het tekstvrije deel van de eerste pagina
  let foto = null;
  if (fotoPaginas.length) foto = await snijUit(fotoPaginas[0].canvas, { x: 0, y: 0, b: fotoPaginas[0].canvas.width, h: fotoPaginas[0].canvas.height });
  else if (tekstPaginas.length) {
    const p = tekstPaginas[0];
    const u = tekstvrijeUitsnede(p.regels, p.canvas.width, p.canvas.height);
    if (u) foto = await snijUit(p.canvas, u);
  }
  const bronCanvas = (fotoPaginas[0] || tekstPaginas[0] || pagina[0])?.canvas;
  const bron = bronCanvas ? await snijUit(bronCanvas, { x: 0, y: 0, b: bronCanvas.width, h: bronCanvas.height }, 2400) : null;

  const heel = (p) => snijUit(p.canvas, { x: 0, y: 0, b: p.canvas.width, h: p.canvas.height });
  const meerFotos = await Promise.all(fotoPaginas.slice(1).map(heel));
  const bladzijden = await Promise.all(tekstPaginas.map(heel));

  return {
    recept: {
      titel: d.titel || titel,
      personen: d.personen,
      tijd: d.tijd,
      beschrijving: netteZin(bijschrift.join(' ')).slice(0, 300),
      ingredienten: d.ingredienten,
      stappen: d.stappen,
      voeding: d.voeding,
    },
    foto,
    bron,
    meerFotos,
    bladzijden,
    gelezen: alleRegels.length,
  };
}

// HOOFDLETTERTITEL → Gewone titel
function netteTitel(t) {
  t = t.replace(/\s+/g, ' ').replace(/[,;:]$/, '').trim();
  if (t === t.toUpperCase()) t = t.charAt(0) + t.slice(1).toLowerCase();
  return t;
}
function netteZin(t) {
  t = t.replace(/\s+/g, ' ').trim();
  if (t && t === t.toUpperCase()) t = t.charAt(0) + t.slice(1).toLowerCase();
  return t;
}
