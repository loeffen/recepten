// Gegevenslaag: recepten en boodschappenlijst, met lokale cache (offline) en synchronisatie met GitHub.

import * as gh from './gh.js';
import * as db from './db.js';

export const staat = {
  recepten: new Map(), // id -> { pad, sha, data }
  boom: null, // { commit, tree, map }
  boodschappen: { items: [] },
  wachtrij: [], // boodschappen-wijzigingen die nog niet bij GitHub zijn
  bezig: false,
  fout: null,
  laatsteSync: null,
};

const luisteraars = new Set();
export const opWijziging = (f) => { luisteraars.add(f); return () => luisteraars.delete(f); };
const meld = () => luisteraars.forEach((f) => f());

const RECEPT = /^recepten\/(.+)\.json$/;
const BOODSCHAPPEN = 'boodschappen.json';

export async function laadLokaal() {
  const boom = await db.lees('boom');
  staat.wachtrij = (await db.lees('wachtrij')) || [];
  staat.boodschappen = (await db.lees('boodschappen')) || { items: [] };
  if (boom) {
    staat.boom = boom;
    for (const [pad, sha] of Object.entries(boom.map)) {
      const m = pad.match(RECEPT);
      if (!m) continue;
      const r = await db.lees('r:' + pad);
      if (r && r.sha === sha) staat.recepten.set(m[1], { pad, sha, data: r.data });
    }
  }
  meld();
}

async function inParallel(taken, n = 6) {
  const rij = [...taken];
  await Promise.all(Array.from({ length: n }, async () => { while (rij.length) await rij.shift()(); }));
}

export async function synchroniseer() {
  if (staat.bezig) return;
  staat.bezig = true;
  meld();
  try {
    await verstuurWachtrij();
    const boom = await gh.boom();
    const nieuw = new Map();
    const taken = [];
    for (const [pad, sha] of Object.entries(boom.map)) {
      const m = pad.match(RECEPT);
      if (!m) continue;
      const oud = staat.recepten.get(m[1]);
      if (oud && oud.sha === sha) { nieuw.set(m[1], oud); continue; }
      taken.push(async () => {
        try {
          const data = await gh.blobJson(sha);
          data.id = m[1];
          nieuw.set(m[1], { pad, sha, data });
          await db.bewaar('r:' + pad, { sha, data });
        } catch (e) {
          console.warn('Recept niet te lezen', pad, e);
        }
      });
    }
    await inParallel(taken);
    for (const [id, r] of staat.recepten) if (!nieuw.has(id)) db.wis('r:' + r.pad);
    staat.recepten = nieuw;
    if (boom.map[BOODSCHAPPEN] && boom.map[BOODSCHAPPEN] !== staat.boom?.map?.[BOODSCHAPPEN]) {
      staat.boodschappen = await gh.blobJson(boom.map[BOODSCHAPPEN]);
    } else if (!boom.map[BOODSCHAPPEN]) {
      staat.boodschappen = { items: [] };
    }
    if (!staat.wachtrij.length) await db.bewaar('boodschappen', staat.boodschappen);
    staat.boom = boom;
    await db.bewaar('boom', boom);
    staat.fout = null;
    staat.laatsteSync = new Date();
  } catch (e) {
    staat.fout = e.message;
    throw e;
  } finally {
    staat.bezig = false;
    meld();
  }
}

export const recepten = () =>
  [...staat.recepten.values()].map((r) => r.data).sort((a, b) => a.titel.localeCompare(b.titel, 'nl'));

export const recept = (id) => staat.recepten.get(id)?.data;
export const receptSha = (id) => staat.recepten.get(id)?.sha;

// ---------- foto's ----------
const fotoUrls = new Map();
export async function fotoUrl(pad) {
  const sha = staat.boom?.map?.[pad];
  if (!sha) return null;
  if (fotoUrls.has(sha)) return fotoUrls.get(sha);
  let blob = await db.lees('f:' + sha);
  if (!blob) {
    const bytes = await gh.blobBytes(sha);
    blob = new Blob([bytes], { type: pad.endsWith('.png') ? 'image/png' : 'image/jpeg' });
    await db.bewaar('f:' + sha, blob);
  }
  const url = URL.createObjectURL(blob);
  fotoUrls.set(sha, url);
  return url;
}

// Foto verkleinen tot max 1600 px, als JPEG.
export async function verklein(bestand, max = 1600) {
  const bmp = await createImageBitmap(bestand);
  const f = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * f);
  c.height = Math.round(bmp.height * f);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.82));
}

// ---------- recepten opslaan ----------
const willekeurig = () => Math.random().toString(36).slice(2, 6);
export function maakId(titel) {
  const slug = titel.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'recept';
  return `${slug}-${willekeurig()}`;
}

// opties: { origineleSha, nieuweFoto (Blob), verwijderFoto, opruimen: [paden], forceer }
export async function bewaarRecept(invoer, opties = {}) {
  const r = structuredClone(invoer);
  const nieuw = !r.id;
  if (nieuw) r.id = maakId(r.titel);
  const pad = `recepten/${r.id}.json`;
  const oudeFoto = r.foto;
  if (opties.nieuweFoto) r.foto = `fotos/${r.id}-${willekeurig()}.jpg`;
  else if (opties.verwijderFoto) r.foto = '';
  const nu = new Date().toISOString();
  if (!opties.behoudGewijzigd || !r.gewijzigd) r.gewijzigd = nu;
  if (nieuw) r.aangemaakt = nu;
  const { id, ...opslag } = r;
  await gh.schrijf(async (map) => {
    if (!opties.forceer && opties.origineleSha && map[pad] && map[pad] !== opties.origineleSha) throw new gh.Conflict();
    const w = [{ pad, inhoud: JSON.stringify(opslag, null, 2) + '\n' }];
    if (opties.nieuweFoto) w.push({ pad: r.foto, inhoud: opties.nieuweFoto });
    if (oudeFoto && oudeFoto !== r.foto) w.push({ pad: oudeFoto, inhoud: null });
    for (const p of opties.opruimen || []) if (p !== r.foto) w.push({ pad: p, inhoud: null });
    return w;
  }, opties.bericht || `${nieuw ? 'Nieuw recept' : 'Recept bijgewerkt'}: ${r.titel}`);
  await synchroniseer();
  return r.id;
}

// Kleine kenmerken (favoriet, gekookt): meteen zichtbaar, daarna opslaan. Lukt dat niet, dan terugzetten.
export async function wijzigKenmerk(id, wijzig, bericht) {
  const item = staat.recepten.get(id);
  if (!item) return;
  const oud = item.data;
  const nieuwR = structuredClone(oud);
  wijzig(nieuwR);
  item.data = nieuwR;
  meld();
  try {
    await bewaarRecept(nieuwR, { forceer: true, behoudGewijzigd: true, bericht: `${bericht}: ${nieuwR.titel}` });
  } catch (e) {
    const nu = staat.recepten.get(id);
    if (nu && nu.data === nieuwR) nu.data = oud;
    meld();
    throw e;
  }
}

// datums (JJJJ-MM-DD) waarop een recept gekookt is, nieuwste eerst
export const gekookt = (r) => [...(r?.gekookt || [])].sort().reverse();
export const laatstGekookt = (r) => gekookt(r)[0] || '';
export const vandaag = () => new Date().toLocaleDateString('sv-SE'); // JJJJ-MM-DD in eigen tijdzone

export async function verwijderRecept(id) {
  const r = recept(id);
  const pad = `recepten/${id}.json`;
  await gh.schrijf(async () => [{ pad, inhoud: null }, ...(r?.foto ? [{ pad: r.foto, inhoud: null }] : [])],
    `Recept verwijderd: ${r?.titel || id}`);
  await synchroniseer();
}

// foto van de kok op de beginpagina (privé, in de gegevens-repo)
export const KOKFOTO = 'beginpagina/kok.jpg';
export async function bewaarKokFoto(blob) {
  await gh.schrijf(async () => [{ pad: KOKFOTO, inhoud: blob }], 'Foto beginpagina gewijzigd');
  await synchroniseer();
}

export async function ruimOp(paden) {
  await gh.schrijf(async () => paden.map((pad) => ({ pad, inhoud: null })), 'Import opgeruimd');
}

// ---------- boodschappenlijst ----------
// Wijzigingen gaan eerst lokaal (direct zichtbaar, ook offline) en daarna gebundeld naar GitHub.
// Ze worden opnieuw toegepast op de nieuwste versie, dus wijzigingen van de ander gaan niet verloren.

export function pasToe(lijst, op) {
  const items = lijst.items;
  switch (op.soort) {
    case 'toevoegen':
      for (const n of op.items) {
        const zelfde = items.find((i) => !i.gedaan && i.sleutel && i.sleutel === n.sleutel && i.hoeveelheid !== null && n.hoeveelheid !== null);
        if (zelfde) {
          zelfde.hoeveelheid += n.hoeveelheid;
          if (n.recept && !(zelfde.recepten || []).includes(n.recept)) zelfde.recepten = [...(zelfde.recepten || []), n.recept];
        } else if (!items.some((i) => i.id === n.id)) items.push({ ...n, recepten: n.recept ? [n.recept] : [] });
      }
      break;
    case 'afvinken': {
      const i = items.find((x) => x.id === op.id);
      if (i) i.gedaan = op.gedaan;
      break;
    }
    case 'verwijder':
      lijst.items = items.filter((i) => !op.ids.includes(i.id));
      break;
    case 'wisGedaan':
      lijst.items = items.filter((i) => !i.gedaan);
      break;
    case 'wisAlles':
      lijst.items = [];
      break;
  }
  return lijst;
}

let verzendTimer;
export async function wijzigBoodschappen(op) {
  pasToe(staat.boodschappen, op);
  staat.wachtrij.push(op);
  await db.bewaar('boodschappen', staat.boodschappen);
  await db.bewaar('wachtrij', staat.wachtrij);
  meld();
  clearTimeout(verzendTimer);
  verzendTimer = setTimeout(() => verstuurWachtrij().catch(() => {}), 1500);
}

let verzenden = null;
export async function verstuurWachtrij() {
  if (verzenden) return verzenden;
  if (!staat.wachtrij.length) return;
  verzenden = (async () => {
    const ops = [...staat.wachtrij];
    let resultaat;
    try {
      await gh.schrijf(async (map) => {
        const basis = map[BOODSCHAPPEN] ? await gh.blobJson(map[BOODSCHAPPEN]) : { items: [] };
        resultaat = ops.reduce(pasToe, basis);
        return [{ pad: BOODSCHAPPEN, inhoud: JSON.stringify(resultaat, null, 1) + '\n' }];
      }, 'Boodschappenlijst bijgewerkt');
      staat.wachtrij = staat.wachtrij.slice(ops.length);
      staat.boodschappen = staat.wachtrij.reduce(pasToe, structuredClone(resultaat));
      await db.bewaar('wachtrij', staat.wachtrij);
      await db.bewaar('boodschappen', staat.boodschappen);
      staat.fout = null;
    } catch (e) {
      staat.fout = e.message;
      throw e;
    } finally {
      verzenden = null;
      meld();
    }
  })();
  return verzenden;
}

// ---------- importeren van een website (via GitHub Action in de gegevens-repo) ----------
export async function importeer(url, voortgang = () => {}) {
  const id = 'imp-' + Date.now().toString(36) + willekeurig();
  await gh.startImport(url, id);
  const pad = `import/${id}.json`;
  const start = Date.now();
  while (Date.now() - start < 180000) {
    await new Promise((ok) => setTimeout(ok, 4000));
    voortgang(Math.round((Date.now() - start) / 1000));
    const boom = await gh.boom();
    if (boom.map[pad]) {
      const res = await gh.blobJson(boom.map[pad]);
      staat.boom = { ...staat.boom, map: { ...staat.boom?.map, ...boom.map } };
      return { ...res, pad };
    }
  }
  throw new Error('Het ophalen duurde te lang. Probeer het later nog eens of plak de tekst.');
}
