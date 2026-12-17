// Gebaren zoals in een echte app: terugvegen vanaf de linkerrand, omlaag trekken om te vernieuwen,
// en een licht tikje (trilling) op iPhone.

// In Safari zelf (niet op het beginscherm) is vegen vanaf de rand al "terug" van de browser.
const losseApp = navigator.standalone !== false;

// Licht tikje op iPhone (iOS 18+): een verborgen schakelaar aanklikken geeft een haptisch tikje.
// Werkt alleen direct na een aanraking; elders gebeurt er gewoon niets.
let schakelaar;
export function tik() {
  if (!schakelaar) {
    schakelaar = document.createElement('label');
    schakelaar.setAttribute('aria-hidden', 'true');
    schakelaar.style.cssText = 'position:fixed;left:-100px;top:0;width:1px;height:1px;opacity:0;pointer-events:none';
    schakelaar.innerHTML = '<input type="checkbox" switch tabindex="-1">';
    document.body.append(schakelaar);
  }
  schakelaar.click();
}

// Vegen vanaf de linkerrand = de Terug-knop bovenin.
export function terugVegen({ pagina, kop, naVegen }) {
  if (!losseApp) return;
  let x0 = 0, y0 = 0, t0 = 0, dx = 0, actief = false, besloten = false, doel = null;
  const breedte = () => pagina.getBoundingClientRect().width;

  addEventListener('touchstart', (e) => {
    actief = besloten = false;
    if (e.touches.length !== 1) return;
    // vanaf de schermrand, of (iPad) vanaf de rand van de pagina naast het menu
    const x = e.touches[0].clientX, links = pagina.getBoundingClientRect().left;
    if (x > 24 && (x < links || x > links + 24)) return;
    if (document.body.classList.contains('kookstand-aan') || document.querySelector('dialog[open]')) return;
    doel = kop.querySelector('a.terug');
    if (!doel) return;
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = performance.now(); dx = 0; actief = true;
  }, { passive: true });

  addEventListener('touchmove', (e) => {
    if (!actief) return;
    const t = e.touches[0];
    dx = Math.max(0, t.clientX - x0);
    if (!besloten) {
      if (Math.abs(t.clientY - y0) > 12 && Math.abs(t.clientY - y0) > dx) { actief = false; return; }
      if (dx < 8) return;
      besloten = true;
      pagina.style.transition = 'none';
      pagina.classList.add('wordt-geveegd');
    }
    e.preventDefault();
    pagina.style.transform = `translateX(${dx}px)`;
  }, { passive: false });

  const los = () => {
    if (!actief || !besloten) { actief = false; return; }
    actief = false;
    const snel = dx / (performance.now() - t0) > 0.5 && dx > 40;
    const verder = dx > breedte() * 0.33 || snel;
    pagina.style.transition = 'transform .22s ease-out';
    pagina.style.transform = verder ? `translateX(${breedte()}px)` : 'translateX(0)';
    setTimeout(() => {
      if (verder) {
        tik();
        naVegen(doel.getAttribute('href'));
        // nieuwe inhoud schuift niet: zonder overgang terugzetten
        requestAnimationFrame(() => { pagina.style.transition = 'none'; pagina.style.transform = ''; pagina.classList.remove('wordt-geveegd'); });
      } else {
        pagina.style.transform = '';
        pagina.classList.remove('wordt-geveegd');
      }
    }, 220);
  };
  addEventListener('touchend', los);
  addEventListener('touchcancel', los);
}

// Omlaag trekken bovenaan het scherm = vernieuwen. Geeft een opruimfunctie terug.
export function trekVernieuw(vernieuw) {
  const DREMPEL = 70;
  const el = document.createElement('div');
  el.className = 'trekker';
  el.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 5v14"/><path d="M6 13l6 6 6-6"/></svg>';
  document.body.append(el);
  let y0 = null, afstand = 0, bezig = false;

  const zet = (a) => {
    el.style.setProperty('--a', `${a}px`);
    el.style.opacity = Math.min(1, a / DREMPEL);
    el.classList.toggle('klaar', a >= DREMPEL);
  };
  const start = (e) => {
    if (bezig || e.touches.length !== 1 || scrollY > 0 || e.target.closest('input, textarea, select, dialog')) { y0 = null; return; }
    y0 = e.touches[0].clientY; afstand = 0;
    el.style.setProperty('--top', `${document.querySelector('#kop')?.getBoundingClientRect().bottom ?? 70}px`);
    el.style.transition = 'none';
  };
  const beweeg = (e) => {
    if (y0 === null) return;
    const dy = e.touches[0].clientY - y0;
    if (dy < -10 && afstand === 0) { y0 = null; return; } // omhoog = gewoon scrollen
    afstand = Math.max(0, Math.min(dy * 0.55, 110));
    zet(afstand);
  };
  const los = async () => {
    if (y0 === null) return;
    y0 = null;
    el.style.transition = '';
    if (afstand < DREMPEL) { zet(0); return; }
    tik();
    bezig = true;
    el.classList.add('bezig');
    zet(DREMPEL);
    try { await vernieuw(); } finally {
      bezig = false;
      el.classList.remove('bezig');
      zet(0);
    }
  };
  addEventListener('touchstart', start, { passive: true });
  addEventListener('touchmove', beweeg, { passive: true });
  addEventListener('touchend', los);
  addEventListener('touchcancel', los);
  return () => {
    removeEventListener('touchstart', start);
    removeEventListener('touchmove', beweeg);
    removeEventListener('touchend', los);
    removeEventListener('touchcancel', los);
    el.remove();
  };
}
