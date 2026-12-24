// Toegang tot de privé gegevens-repo via de GitHub REST API.
// Lezen: één boomoverzicht (git/trees) + blobs op SHA (onveranderlijk, dus goed te cachen).
// Schrijven: Git Data API, zodat meerdere bestanden (recept + foto) samen één commit worden.
// Een ref-update zonder "force" mislukt als iemand anders intussen een commit deed;
// dan wordt de wijziging opnieuw opgebouwd op de nieuwste stand.

import { instellingen } from './instellingen.js';

export class GitHubFout extends Error {
  constructor(status, bericht) { super(bericht); this.status = status; }
}
export class Conflict extends Error {}

async function api(pad, { method = 'GET', body, cache = 'no-store' } = {}) {
  const s = instellingen();
  if (!s.token) throw new GitHubFout(401, 'Geen sleutel ingesteld');
  const url = pad.startsWith('http') ? pad : `${s.api}${pad}`;
  let res;
  try {
    res = await fetch(url, {
      method, cache,
      headers: {
        Authorization: `Bearer ${s.token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    throw new GitHubFout(0, 'Geen verbinding met GitHub');
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    let msg = data?.message || `Fout ${res.status}`;
    if (res.status === 401) msg = 'De sleutel klopt niet of is verlopen';
    if (res.status === 403 || res.status === 404) msg = `Geen toegang (${res.status}): controleer de sleutel en de repo-naam`;
    throw new GitHubFout(res.status, msg);
  }
  return data;
}

const repoPad = () => { const s = instellingen(); return `/repos/${s.eigenaar}/${s.repo}`; };

export async function repoInfo() {
  return api(repoPad());
}

// Boom van de huidige stand: { commit, map: {pad: blobSha} }
export async function boom() {
  const s = instellingen();
  const ref = await api(`${repoPad()}/git/ref/heads/${s.tak}`);
  const commitSha = ref.object.sha;
  const commit = await api(`${repoPad()}/git/commits/${commitSha}`, { cache: 'force-cache' });
  const tree = await api(`${repoPad()}/git/trees/${commit.tree.sha}?recursive=1`, { cache: 'force-cache' });
  const map = {};
  for (const e of tree.tree) if (e.type === 'blob') map[e.path] = e.sha;
  return { commit: commitSha, tree: commit.tree.sha, map };
}

function base64NaarBytes(b64) {
  const bin = atob(b64.replace(/\n/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function bytesNaarBase64(bytes) {
  let bin = '';
  const stap = 0x8000;
  for (let i = 0; i < bytes.length; i += stap) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + stap));
  return btoa(bin);
}

export async function blobBytes(sha) {
  const b = await api(`${repoPad()}/git/blobs/${sha}`, { cache: 'force-cache' });
  return base64NaarBytes(b.content);
}

export async function blobTekst(sha) {
  return new TextDecoder().decode(await blobBytes(sha));
}

export async function blobJson(sha) {
  return JSON.parse(await blobTekst(sha));
}

// wijzigingen(map) geeft een lijst { pad, inhoud } terug; inhoud = string, Uint8Array/Blob, of null (verwijderen).
// Wordt opnieuw aangeroepen bij een gelijktijdige wijziging.
let schrijvend = 0;
export const isAanHetSchrijven = () => schrijvend > 0;
export async function schrijf(...args) {
  schrijvend++;
  try { return await schrijfNu(...args); } finally { schrijvend--; }
}
async function schrijfNu(wijzigingen, bericht, pogingen = 4) {
  const s = instellingen();
  for (let poging = 1; ; poging++) {
    const huidig = await boom();
    const lijst = await wijzigingen(huidig.map);
    if (!lijst.length) return huidig;
    const entries = [];
    for (const w of lijst) {
      if (w.inhoud === null) {
        if (huidig.map[w.pad]) entries.push({ path: w.pad, mode: '100644', type: 'blob', sha: null });
        continue;
      }
      let b64;
      if (typeof w.inhoud === 'string') b64 = bytesNaarBase64(new TextEncoder().encode(w.inhoud));
      else if (w.inhoud instanceof Blob) b64 = bytesNaarBase64(new Uint8Array(await w.inhoud.arrayBuffer()));
      else b64 = bytesNaarBase64(w.inhoud);
      const blob = await api(`${repoPad()}/git/blobs`, { method: 'POST', body: { content: b64, encoding: 'base64' } });
      entries.push({ path: w.pad, mode: '100644', type: 'blob', sha: blob.sha });
    }
    if (!entries.length) return huidig;
    const tree = await api(`${repoPad()}/git/trees`, { method: 'POST', body: { base_tree: huidig.tree, tree: entries } });
    const naam = s.naam || 'Receptenapp';
    const commit = await api(`${repoPad()}/git/commits`, {
      method: 'POST',
      body: {
        message: bericht,
        tree: tree.sha,
        parents: [huidig.commit],
        author: { name: naam, email: 'recepten-app@users.noreply.github.com' },
      },
    });
    try {
      await api(`${repoPad()}/git/refs/heads/${s.tak}`, { method: 'PATCH', body: { sha: commit.sha, force: false } });
      return commit;
    } catch (e) {
      if (e instanceof GitHubFout && (e.status === 422 || e.status === 409) && poging < pogingen) continue;
      throw e;
    }
  }
}

export async function startImport(url, id) {
  const s = instellingen();
  await api(`${repoPad()}/actions/workflows/importeer.yml/dispatches`, {
    method: 'POST',
    body: { ref: s.tak, inputs: { url, id } },
  });
}
