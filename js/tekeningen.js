// Tekeningetjes per soort gerecht, voor recepten zonder foto. Zelfde stijl en kleuren als de keuken
// op de beginpagina (klassen uit .keuken in de CSS): l = lijn, v = vlak, h = hout, k = koper/rood,
// e = licht, g = groen, s = schaduw.

const schaduw = (rx = 64) => `<ellipse class="s" cx="100" cy="132" rx="${rx}" ry="6"/>`;
const stoom = (...xs) => xs.map((x) => `<path class="l dun" d="M${x} 58q-7-8 0-16t0-16"/>`).join('');

const TEKENINGEN = {
  Soep: `
    ${schaduw(56)}
    ${stoom(80, 100, 120)}
    <path class="l" d="M126 74L160 24"/><circle class="v" cx="162" cy="21" r="4"/>
    <rect class="v" x="80" y="114" width="40" height="13" rx="4"/>
    <path class="v" d="M38 76H162A62 44 0 0 1 38 76Z"/>
    <path class="l dun" d="M47 94Q100 112 153 94"/>
    <ellipse class="v" cx="100" cy="76" rx="62" ry="10"/>
    <ellipse class="k" cx="100" cy="77" rx="54" ry="7"/>
    <g class="g"><ellipse cx="88" cy="76" rx="4" ry="2"/><ellipse cx="104" cy="78" rx="4" ry="2" transform="rotate(20 104 78)"/><ellipse cx="116" cy="75" rx="4" ry="2"/></g>`,

  Hoofdgerecht: `
    ${schaduw(70)}
    <path class="l" d="M18 54v18a6 6 0 0 0 12 0V54M24 54v18M24 78v48"/>
    <path class="v" d="M176 52q10 12 4 34h-5z"/><rect class="h" x="174" y="86" width="7" height="40" rx="3"/>
    <ellipse class="v" cx="100" cy="96" rx="64" ry="26"/>
    <ellipse class="l dun" cx="100" cy="94" rx="46" ry="17"/>
    <ellipse class="k" cx="86" cy="89" rx="20" ry="10"/>
    <path class="l dun" d="M74 86l8 6M84 84l8 6M94 85l6 5"/>
    <g class="h"><circle cx="108" cy="99" r="6"/><circle cx="119" cy="96" r="6"/><circle cx="113" cy="88" r="5.5"/></g>
    <g class="g"><ellipse cx="124" cy="86" rx="7" ry="3.5" transform="rotate(-25 124 86)"/><ellipse cx="132" cy="92" rx="7" ry="3.5" transform="rotate(15 132 92)"/><ellipse cx="96" cy="103" rx="6" ry="3" transform="rotate(10 96 103)"/></g>`,

  Voorgerecht: `
    ${schaduw(70)}
    <ellipse class="v" cx="100" cy="102" rx="72" ry="24"/>
    <ellipse class="l dun" cx="100" cy="100" rx="54" ry="16"/>
    ${[[64, 92, -10], [100, 86, 0], [136, 92, 10]].map(([x, y, d]) => `
      <g transform="rotate(${d} ${x} ${y})">
        <rect class="h" x="${x - 18}" y="${y - 8}" width="36" height="16" rx="5"/>
        <circle class="k" cx="${x - 8}" cy="${y - 2}" r="4"/><circle class="k" cx="${x + 2}" cy="${y - 3}" r="4"/><circle class="k" cx="${x + 11}" cy="${y - 1}" r="3.5"/>
        <ellipse class="g" cx="${x - 1}" cy="${y - 7}" rx="4" ry="2.2" transform="rotate(-20 ${x - 1} ${y - 7})"/>
      </g>`).join('')}`,

  Bijgerecht: `
    ${schaduw(70)}
    <path class="h dik" d="M146 96L192 76"/>
    <ellipse class="v" cx="88" cy="100" rx="62" ry="24"/>
    <ellipse class="e" cx="88" cy="98" rx="50" ry="17"/>
    <g class="h"><rect x="56" y="90" width="16" height="11" rx="4"/><rect x="76" y="94" width="16" height="11" rx="4" transform="rotate(12 84 99)"/><rect x="96" y="88" width="16" height="11" rx="4" transform="rotate(-10 104 93)"/><rect x="108" y="99" width="15" height="10" rx="4"/><rect x="68" y="102" width="15" height="10" rx="4" transform="rotate(-6 75 107)"/></g>
    <g class="g"><ellipse cx="90" cy="90" rx="3.5" ry="2"/><ellipse cx="72" cy="98" rx="3.5" ry="2" transform="rotate(30 72 98)"/><ellipse cx="114" cy="96" rx="3.5" ry="2" transform="rotate(-30 114 96)"/><ellipse cx="96" cy="104" rx="3.5" ry="2"/></g>`,

  Salade: `
    ${schaduw(64)}
    <path class="h dik" d="M66 78L46 30"/><ellipse class="h" cx="44" cy="24" rx="7" ry="11" transform="rotate(-22 44 24)"/>
    <path class="h dik" d="M134 78L156 30"/><ellipse class="h" cx="158" cy="24" rx="7" ry="11" transform="rotate(22 158 24)"/>
    <g class="g">
      <ellipse cx="62" cy="68" rx="16" ry="9" transform="rotate(-30 62 68)"/><ellipse cx="84" cy="62" rx="16" ry="10" transform="rotate(-10 84 62)"/>
      <ellipse cx="108" cy="60" rx="17" ry="10" transform="rotate(12 108 60)"/><ellipse cx="132" cy="66" rx="16" ry="9" transform="rotate(30 132 66)"/>
      <ellipse cx="96" cy="70" rx="14" ry="8"/>
    </g>
    <circle class="k" cx="76" cy="72" r="6"/><circle class="k" cx="120" cy="71" r="6"/>
    <path class="v" d="M32 78H168A68 44 0 0 1 32 78Z"/>
    <path class="l dun" d="M42 96Q100 114 158 96"/>
    <path class="l" d="M32 78H168"/>`,

  Nagerecht: `
    ${schaduw(40)}
    <rect class="h" x="120" y="22" width="9" height="40" rx="3" transform="rotate(18 124 42)"/>
    <circle class="v" cx="82" cy="64" r="17"/><circle class="h" cx="118" cy="64" r="17"/><circle class="k" cx="100" cy="48" r="17"/>
    <path class="l dun" d="M100 30q3-12 13-15"/><circle class="k" cx="100" cy="28" r="6"/>
    <path class="v" d="M56 70h88q-4 40-44 44q-40-4-44-44z"/>
    <path class="l dun" d="M64 80q36 10 72 0"/>
    <path class="l" d="M100 114v14"/>
    <ellipse class="v" cx="100" cy="130" rx="26" ry="5"/>`,

  Bakken: `
    ${schaduw(62)}
    <ellipse class="v" cx="100" cy="129" rx="30" ry="5"/>
    <path class="l" d="M100 116v12"/>
    <ellipse class="v" cx="100" cy="112" rx="72" ry="10"/>
    <path class="h" d="M44 70v34a56 10 0 0 0 112 0V70"/>
    <path class="v" d="M44 84a56 10 0 0 0 112 0v7a56 10 0 0 1-112 0z"/>
    <ellipse class="v" cx="100" cy="70" rx="56" ry="10"/>
    <path class="l dun" d="M44 72q6 8 12 2t12 4 12 2 12 2 12-2 12 2 12-2 12 0 12-4 6 2"/>
    <g class="k"><circle cx="78" cy="66" r="5"/><circle cx="100" cy="64" r="5"/><circle cx="122" cy="66" r="5"/><circle cx="90" cy="73" r="5"/><circle cx="112" cy="73" r="5"/></g>
    <g class="g"><ellipse cx="104" cy="60" rx="4" ry="2" transform="rotate(-30 104 60)"/></g>`,

  'Ontbijt & lunch': `
    ${schaduw(70)}
    ${stoom(66, 84)}
    <ellipse class="v" cx="76" cy="120" rx="50" ry="9"/>
    <path class="l" d="M110 82a13 13 0 0 1 0 24"/>
    <path class="v" d="M44 72h64v24a26 24 0 0 1-26 24h-12a26 24 0 0 1-26-24z"/>
    <ellipse class="h" cx="76" cy="72" rx="32" ry="6"/>
    <path class="l dun" d="M50 90h52"/>
    <ellipse class="e" cx="158" cy="80" rx="15" ry="19"/>
    <path class="v" d="M140 92h36q0 15-18 19q-18-4-18-19z"/>
    <path class="l" d="M158 111v7"/>
    <ellipse class="v" cx="158" cy="122" rx="14" ry="4"/>`,

  Overig: `
    ${schaduw(64)}
    <path class="k" d="M52 70h96v40a12 12 0 0 1-12 12H64a12 12 0 0 1-12-12z"/>
    <path class="l" d="M42 70h116M52 82H38M148 82h14"/>
    <path class="v" d="M56 70q44-30 88 0z"/>
    <circle class="v" cx="100" cy="50" r="5"/>
    ${stoom(70, 130)}`,
};

export function tekening(categorie) {
  const t = TEKENINGEN[categorie] || TEKENINGEN.Overig;
  return `<svg class="keuken tekening" viewBox="0 0 200 150" aria-hidden="true">${t}</svg>`;
}
