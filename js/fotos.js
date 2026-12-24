// Meerdere foto's bij een recept: de galerij bovenaan het recept (vegen) en het fotoscherm (schermvullend, met inzoomen).
// Een recept heeft `foto` (hoofdfoto) en optioneel `fotos` (de extra foto's, op volgorde).

export const alleFotos = (r) => [r?.foto, ...(r?.fotos || [])].filter(Boolean);

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nummer = (rol) => Math.round(rol.scrollLeft / (rol.clientWidth || 1));

// Bij één foto geen stippen of teller. De <img>'s worden door laadFotos() gevuld.
export function galerijHtml(pads) {
  const meer = pads.length > 1;
  return `<div class="galerij held-foto">
    <div class="galerij-rol">${pads.map((p, i) => `<button type="button" class="foto" data-foto-nr="${i}" aria-label="Foto ${i + 1} van ${pads.length} groot bekijken"><img data-foto="${esc(p)}" alt=""></button>`).join('')}</div>
    ${meer ? `<span class="galerij-teller"></span><div class="galerij-stippen" aria-hidden="true">${pads.map(() => '<i></i>').join('')}</div>` : ''}
  </div>`;
}

// Houdt stippen en teller bij; `begin` is de foto die in beeld moet staan, `bij(nr)` meldt welke dat wordt.
export function zetGalerijOp(el, begin = 0, bij = () => {}) {
  const rol = el?.querySelector('.galerij-rol');
  const stippen = el ? [...el.querySelectorAll('.galerij-stippen i')] : [];
  if (!rol || stippen.length < 2) return;
  const teken = (n) => {
    stippen.forEach((s, i) => s.classList.toggle('aan', i === n));
    el.querySelector('.galerij-teller').textContent = `${n + 1} van ${stippen.length}`;
  };
  begin = Math.min(begin, stippen.length - 1);
  rol.scrollLeft = begin * rol.clientWidth;
  teken(begin);
  rol.addEventListener('scroll', () => {
    if (!rol.clientWidth) return;
    const n = Math.max(0, Math.min(stippen.length - 1, nummer(rol)));
    teken(n);
    bij(n);
  }, { passive: true });
}

// Schermvullend bekijken. haalUrl(pad) geeft (een belofte van) het adres van de foto. Geeft een sluitfunctie terug.
export function openFotoscherm(pads, begin, haalUrl) {
  const d = document.createElement('dialog');
  d.className = 'fotoscherm';
  d.setAttribute('aria-label', 'Foto’s');
  d.innerHTML = `
    <div class="fs-rol">${pads.map(() => '<div class="fs-vak"><img alt=""></div>').join('')}</div>
    <p class="fs-teller"></p>
    <button type="button" class="fs-knop fs-dicht" aria-label="Sluiten"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    ${pads.length > 1 ? `<button type="button" class="fs-knop fs-vorige" aria-label="Vorige foto"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
    <button type="button" class="fs-knop fs-volgende" aria-label="Volgende foto"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>` : ''}`;
  document.body.append(d);
  const rol = d.querySelector('.fs-rol');
  const vakken = [...d.querySelectorAll('.fs-vak')];
  let nr = begin;

  const klein = () => { vakken.forEach((v) => v.classList.remove('groot')); rol.classList.remove('vast'); };
  const teken = () => {
    d.querySelector('.fs-teller').textContent = pads.length > 1 ? `${nr + 1} van ${pads.length}` : '';
    const vorige = d.querySelector('.fs-vorige'), volgende = d.querySelector('.fs-volgende');
    if (vorige) { vorige.disabled = nr === 0; volgende.disabled = nr === pads.length - 1; }
  };
  const ga = (n) => {
    klein();
    rol.scrollTo({ left: Math.max(0, Math.min(pads.length - 1, n)) * rol.clientWidth, behavior: 'smooth' });
  };
  // tik = inzoomen op die plek, nog een tik = weer passend
  const zoom = (vak, e) => {
    if (vak.classList.contains('groot')) { klein(); return; }
    const img = vak.firstElementChild;
    const r = img.getBoundingClientRect();
    const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
    vak.style.setProperty('--breed', `${r.width * 2.5}px`);
    vak.classList.add('groot');
    rol.classList.add('vast');
    vak.scrollLeft = fx * img.offsetWidth - vak.clientWidth / 2;
    vak.scrollTop = fy * img.offsetHeight - vak.clientHeight / 2;
  };

  pads.forEach(async (p, i) => {
    const url = await Promise.resolve(haalUrl(p)).catch(() => null);
    if (url) vakken[i].firstElementChild.src = url;
    else vakken[i].innerHTML = '<p>Deze foto kan nu niet worden geladen.</p>';
  });
  rol.addEventListener('scroll', () => {
    if (rol.classList.contains('vast') || !rol.clientWidth) return;
    nr = Math.max(0, Math.min(pads.length - 1, nummer(rol)));
    teken();
  }, { passive: true });
  d.addEventListener('click', (e) => {
    if (e.target.closest('.fs-dicht')) { d.close(); return; }
    if (e.target.closest('.fs-vorige')) { ga(nr - 1); return; }
    if (e.target.closest('.fs-volgende')) { ga(nr + 1); return; }
    const vak = e.target.closest('.fs-vak');
    if (e.target.matches('.fs-vak img')) zoom(vak, e);
    else if (vak) d.close();
  });
  d.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') ga(nr - 1);
    if (e.key === 'ArrowRight') ga(nr + 1);
  });
  // iPad draaien: dezelfde foto in beeld houden
  const draai = () => { const n = nr; klein(); rol.scrollLeft = n * rol.clientWidth; };
  addEventListener('resize', draai);
  d.addEventListener('close', () => { removeEventListener('resize', draai); d.remove(); });
  d.showModal();
  rol.scrollLeft = begin * rol.clientWidth;
  teken();
  return () => { if (d.open) d.close(); };
}
