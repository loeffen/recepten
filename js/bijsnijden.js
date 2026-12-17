// Foto bijsnijden: kader slepen of aan de hoeken groter/kleiner maken. Geeft een JPEG-Blob terug (of null).

export function bijsnijden(url, beginKader = null, uitleg = 'Sleep het kader naar het gerecht; maak het groter of kleiner met de hoeken.') {
  return new Promise((klaar) => {
    const v = document.getElementById('venster');
    v.innerHTML = `
      <div class="venster-inhoud snij">
        <h2>Foto bijsnijden</h2>
        <p class="zacht">${uitleg}</p>
        <div class="snij-vlak">
          <img src="${url}" alt="" draggable="false">
          <div class="snij-kader"><i data-h="nw"></i><i data-h="ne"></i><i data-h="sw"></i><i data-h="se"></i></div>
        </div>
        <div class="knoppen">
          <button type="button" class="knop" data-k="nee">Annuleren</button>
          <span class="vul"></span>
          <button type="button" class="knop" data-k="heel">Hele foto</button>
          <button type="button" class="knop hoofd" data-k="ja">Gebruik uitsnede</button>
        </div>
      </div>`;
    const img = v.querySelector('img');
    const vlak = v.querySelector('.snij-vlak');
    const kader = v.querySelector('.snij-kader');
    let k = beginKader || { x: 0.08, y: 0.08, b: 0.84, h: 0.84 }; // in fracties van de foto
    const teken = () => {
      kader.style.left = k.x * 100 + '%';
      kader.style.top = k.y * 100 + '%';
      kader.style.width = k.b * 100 + '%';
      kader.style.height = k.h * 100 + '%';
    };
    teken();

    let sleep = null;
    vlak.addEventListener('pointerdown', (e) => {
      const r = vlak.getBoundingClientRect();
      const greep = e.target.dataset?.h || (e.target === kader ? 'verplaats' : null);
      if (!greep) return;
      e.preventDefault();
      vlak.setPointerCapture(e.pointerId);
      sleep = { greep, x: e.clientX, y: e.clientY, k: { ...k }, r };
    });
    vlak.addEventListener('pointermove', (e) => {
      if (!sleep) return;
      const dx = (e.clientX - sleep.x) / sleep.r.width;
      const dy = (e.clientY - sleep.y) / sleep.r.height;
      const o = sleep.k;
      const min = 0.1;
      let { x, y, b, h } = o;
      if (sleep.greep === 'verplaats') {
        x = Math.min(1 - b, Math.max(0, o.x + dx));
        y = Math.min(1 - h, Math.max(0, o.y + dy));
      } else {
        if (sleep.greep.includes('w')) { x = Math.min(o.x + o.b - min, Math.max(0, o.x + dx)); b = o.x + o.b - x; }
        if (sleep.greep.includes('e')) b = Math.min(1 - o.x, Math.max(min, o.b + dx));
        if (sleep.greep.includes('n')) { y = Math.min(o.y + o.h - min, Math.max(0, o.y + dy)); h = o.y + o.h - y; }
        if (sleep.greep.includes('s')) h = Math.min(1 - o.y, Math.max(min, o.h + dy));
      }
      k = { x, y, b, h };
      teken();
    });
    const los = () => { sleep = null; };
    vlak.addEventListener('pointerup', los);
    vlak.addEventListener('pointercancel', los);

    const maak = (u) => {
      const W = img.naturalWidth, H = img.naturalHeight;
      const sx = u.x * W, sy = u.y * H, sb = u.b * W, sh = u.h * H;
      const f = Math.min(1, 1600 / Math.max(sb, sh));
      const c = document.createElement('canvas');
      c.width = Math.round(sb * f);
      c.height = Math.round(sh * f);
      c.getContext('2d').drawImage(img, sx, sy, sb, sh, 0, 0, c.width, c.height);
      return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85));
    };
    let uitkomst = null;
    v.querySelector('.knoppen').onclick = async (e) => {
      const keuze = e.target.closest('[data-k]')?.dataset.k;
      if (!keuze) return;
      if (keuze === 'ja') uitkomst = await maak(k);
      if (keuze === 'heel') uitkomst = await maak({ x: 0, y: 0, b: 1, h: 1 });
      v.close();
    };
    v.onclose = () => klaar(uitkomst);
    v.showModal();
  });
}
