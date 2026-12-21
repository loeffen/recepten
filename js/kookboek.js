// Kookboek: voorkant, inhoudsopgave en één recept per pagina, via het afdrukvenster (pdf of papier).

import * as data from './data.js';
import { toonHoeveelheid } from './ingr.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function maakKookboek(recepten, { titel, ondertitel, fotos, notities, volgorde }) {
  const groepen = new Map();
  const sorteer = (c) => { const i = volgorde.indexOf(c); return i < 0 ? 99 : i; };
  for (const r of [...recepten].sort((a, b) => sorteer(a.categorie) - sorteer(b.categorie) || a.titel.localeCompare(b.titel, 'nl'))) {
    const c = r.categorie || 'Overig';
    if (!groepen.has(c)) groepen.set(c, []);
    groepen.get(c).push(r);
  }
  const fotoUrls = new Map();
  if (fotos) {
    await Promise.all(recepten.filter((r) => r.foto).map(async (r) => {
      try { fotoUrls.set(r.id, await data.fotoUrl(r.foto)); } catch { /* zonder foto verder */ }
    }));
  }
  let nr = 0;
  const nummer = new Map();
  for (const lijst of groepen.values()) for (const r of lijst) nummer.set(r.id, ++nr);

  const receptHtml = (r) => {
    let s = 0;
    return `
    <section class="ab-recept">
      <header>
        <span class="ab-nr">${nummer.get(r.id)}</span>
        <h2>${esc(r.titel)}</h2>
        <p class="ab-meta">${[r.categorie, r.personen ? `${r.personen} personen` : '', r.tijd ? `${r.tijd} min` : '', r.voeding?.kcal ? `${Math.round(r.voeding.kcal)} kcal per ${r.voeding.per || 'persoon'}` : '', r.bron?.naam].filter(Boolean).map(esc).join(' · ')}</p>
      </header>
      ${fotoUrls.get(r.id) ? `<img class="ab-foto" src="${fotoUrls.get(r.id)}" alt="">` : ''}
      ${r.beschrijving ? `<p class="ab-beschrijving">${esc(r.beschrijving)}</p>` : ''}
      <div class="ab-kolommen">
        <div class="ab-ing"><h3>Ingrediënten</h3><ul>${(r.ingredienten || []).map((i) => i.kop
          ? `<li class="kop">${esc(i.kop)}</li>`
          : `<li><b>${esc(toonHoeveelheid(i))}</b> ${esc(i.naam)}</li>`).join('')}</ul></div>
        <div class="ab-ber"><h3>Bereiding</h3><ol>${(r.stappen || []).map((t) => /:$/.test(t) && t.length < 60
          ? `<li class="kop">${esc(t.replace(/:$/, ''))}</li>`
          : `<li><span>${++s}</span>${esc(t)}</li>`).join('')}</ol></div>
      </div>
      ${notities && r.notities?.length ? `<div class="ab-notities"><h3>Notities</h3>${r.notities.map((n) => `<p>${esc(n.tekst)}</p>`).join('')}</div>` : ''}
    </section>`;
  };

  const el = document.getElementById('afdruk');
  el.innerHTML = `
    <section class="ab-voorkant">
      <h1>${esc(titel || 'Kookboek')}</h1>
      ${ondertitel ? `<p class="ab-ondertitel">${esc(ondertitel)}</p>` : ''}
      <p class="ab-datum">${recepten.length} recepten · ${new Date().toLocaleDateString('nl-NL', { month: 'long', year: 'numeric' })}</p>
    </section>
    <section class="ab-inhoud">
      <h2>Inhoud</h2>
      ${[...groepen].map(([c, lijst]) => `<h3>${esc(c)}</h3><ol>${lijst.map((r) => `<li><span>${esc(r.titel)}</span><b>${nummer.get(r.id)}</b></li>`).join('')}</ol>`).join('')}
    </section>
    ${[...groepen.values()].flat().map(receptHtml).join('')}`;
  await Promise.all([...el.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
  document.title = titel || 'Kookboek';
  window.print();
  setTimeout(() => { document.title = 'Renée’s Kookboek'; }, 1000);
}

