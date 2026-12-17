// Tekening van een klassieke keuken: een rek met keukengerei en een plank met potten en pannen.
// Kleuren komen uit de CSS (.keuken …), zodat ze ook in donkere modus kloppen.

export const KEUKEN_SVG = `
<svg class="keuken" viewBox="0 0 800 170" role="img" aria-label="Keukenrek met gerei en een plank met potten">
  <!-- rek met haken -->
  <path class="l" d="M30 22H360"/>
  <circle class="v" cx="30" cy="22" r="5"/><circle class="v" cx="360" cy="22" r="5"/>
  <g class="l">
    <circle cx="70" cy="30" r="5"/><circle cx="130" cy="30" r="5"/><circle cx="190" cy="30" r="5"/>
    <circle cx="250" cy="30" r="5"/><circle cx="310" cy="30" r="5"/>
  </g>
  <!-- soeplepel -->
  <path class="l" d="M70 35V118"/>
  <path class="v" d="M51 118h38a19 19 0 0 1-38 0z"/>
  <!-- garde -->
  <rect class="h" x="125" y="35" width="10" height="40" rx="5"/>
  <path class="l" d="M130 75C110 100 114 140 130 145C146 140 150 100 130 75"/>
  <path class="l" d="M130 75C121 100 123 139 130 145C137 139 139 100 130 75"/>
  <path class="l" d="M130 75V145"/>
  <!-- houten lepel -->
  <path class="h dik" d="M190 35V110"/>
  <ellipse class="h" cx="190" cy="127" rx="11" ry="17"/>
  <!-- spatel -->
  <path class="h dik" d="M250 35V98"/>
  <rect class="v" x="237" y="98" width="26" height="42" rx="5"/>
  <path class="l dun" d="M244 106v24M250 106v24M256 106v24"/>
  <!-- bosje kruiden -->
  <path class="l" d="M310 35V52"/>
  <path class="l dun" d="M310 52L292 122M310 52L304 128M310 52L316 128M310 52L328 122"/>
  <g class="g">
    <ellipse cx="297" cy="80" rx="5" ry="10" transform="rotate(20 297 80)"/>
    <ellipse cx="292" cy="104" rx="5" ry="10" transform="rotate(25 292 104)"/>
    <ellipse cx="305" cy="92" rx="5" ry="10" transform="rotate(5 305 92)"/>
    <ellipse cx="315" cy="100" rx="5" ry="10" transform="rotate(-5 315 100)"/>
    <ellipse cx="324" cy="82" rx="5" ry="10" transform="rotate(-20 324 82)"/>
    <ellipse cx="327" cy="108" rx="5" ry="10" transform="rotate(-25 327 108)"/>
  </g>
  <path class="w" d="M303 52h14"/>

  <!-- plank -->
  <rect class="h" x="400" y="128" width="380" height="9" rx="2"/>
  <path class="l" d="M432 137v20l20-20M748 137v20l-20-20"/>
  <!-- koperen pan met deksel -->
  <path class="k" d="M425 86h90v32a10 10 0 0 1-10 10h-70a10 10 0 0 1-10-10z"/>
  <path class="l" d="M416 86h108M425 96h-12M515 96h12"/>
  <path class="v" d="M430 86q40-28 80 0z"/>
  <circle class="v" cx="470" cy="68" r="4.5"/>
  <!-- voorraadpotten -->
  <rect class="k" x="543" y="70" width="36" height="10" rx="3"/>
  <rect class="v" x="540" y="79" width="42" height="49" rx="8"/>
  <rect class="e" x="548" y="96" width="26" height="15" rx="2"/>
  <text x="561" y="107" text-anchor="middle">meel</text>
  <rect class="k" x="596" y="54" width="34" height="10" rx="3"/>
  <rect class="v" x="593" y="63" width="40" height="65" rx="8"/>
  <rect class="e" x="600" y="88" width="26" height="15" rx="2"/>
  <text x="613" y="99" text-anchor="middle">suiker</text>
  <!-- vijzel met stamper -->
  <path class="h dik" d="M694 70L670 108"/>
  <path class="v" d="M646 104h56q0 24-28 24t-28-24z"/>
  <!-- basilicum in een pot -->
  <path class="k" d="M713 102h40l-5 26h-30z"/>
  <g class="g">
    <ellipse cx="722" cy="90" rx="8" ry="12" transform="rotate(-30 722 90)"/>
    <ellipse cx="744" cy="90" rx="8" ry="12" transform="rotate(30 744 90)"/>
    <ellipse cx="733" cy="80" rx="8" ry="13"/>
  </g>
</svg>`;
