# Renée’s Kookboek – afspraken

Eigen receptenapp **Renée’s Kookboek** als PWA op GitHub Pages. Alleen voor iOS/iPadOS 26 en nieuwer (moderne Safari); geen oude browsers ondersteunen. Alles in het Nederlands (interface, code-namen, commits).
Gebruik vooral op iPad Pro (liggend), ook op iPhone. Eén hoofdgebruiker (Leon), geschikt voor een tweede.

## Opzet
- **`loeffen/recepten`** (openbaar, deze repo): de app, gehost op https://loeffen.github.io/recepten/ (Pages vanaf `main`, map `/`).
- **`loeffen/recepten-data`** (privé): de gegevens.
  - `recepten/<id>.json`: één bestand per recept
  - `fotos/*.jpg`: verkleind tot max. 1600 px, JPEG 0,82
  - `boodschappen.json`: gedeelde boodschappenlijst
  - `menu.json`: gedeeld weekmenu `{ "dagen": { "JJJJ-MM-DD": [receptId, …] } }` (dagen ouder dan 14 dagen worden opgeruimd)
  - `beginpagina/kok.jpg`: foto van Renée op de beginpagina (privé; te wijzigen via Meer)
  - `import/`: tijdelijke importresultaten (de app ruimt ze op)
  - `.github/workflows/importeer.yml` + `.github/scripts/importeer.py`: recept van een webadres ophalen (schema.org Recipe JSON-LD)
- **Toegang**: één fine-grained token, alleen voor `recepten-data`, met *Contents: Read and write* en *Actions: Read and write* (voor de import). Wordt per apparaat ingevuld en staat in localStorage (`recepten.instellingen`). Zonder sleutel toont de app alleen het instelscherm. Nooit een sleutel in deze openbare repo zetten.
- Geen bouwstap, geen npm: gewone HTML/CSS/JS-modules.

## Code
- `js/gh.js`: GitHub API. Lezen via `git/trees?recursive=1` + blobs op SHA (gecachet). Schrijven via de Git Data API (blobs → tree → commit → ref-update zonder force); bij een gelijktijdige commit (422) wordt de wijziging opnieuw opgebouwd. Recept + foto = één commit.
- `js/data.js`: recepten en boodschappenlijst, cache in IndexedDB (`js/db.js`) voor offline lezen. Boodschappen- en menuwijzigingen zijn operaties in één wachtrij (menu-ops hebben `lijst: 'menu'`) die op de nieuwste versie opnieuw worden toegepast (werkt ook offline); beide bestanden gaan zo nodig in één commit.
- `js/ingr.js`: ingrediëntregel ↔ `{hoeveelheid, tot, eenheid, naam}` of `{kop}`, omrekenen per persoon, Nederlandse eenheden.
- `js/herken.js`: recept van foto's lezen in de app zelf met Tesseract.js (v7, Nederlands, pas geladen bij gebruik via jsDelivr). Twee rondes: hele pagina, daarna alleen de tekstkolom. Titel = grootste letters bovenin; tekst naast de kolom = beschrijving; de receptfoto is een foto zonder tekst of anders het tekstvrije deel van de pagina (automatisch uitgesneden). Gratis, geen AI-dienst, geen opdrachten (Shortcuts) meer.
- `js/indeling.js`: herkende tekst indelen in titel, personen, tijd, ingrediënten en stappen. `raadSoort()` raadt de categorie uit titel/beschrijving/ingrediënten (bij foto en webadres als de site er geen geeft); de gebruiker kan hem in het bewerkscherm wijzigen.
- `js/fotos.js`: meerdere foto's per recept. `foto` = hoofdfoto (kaarten, menu, kookboek), optioneel `fotos` = extra foto's op volgorde; altijd via `alleFotos(r)` lezen. Galerij om te vegen op de receptpagina, fotoscherm (schermvullend, tik = inzoomen). `bewaarRecept` krijgt de hele lijst mee (`opties.fotos`) en ruimt weggehaalde foto's op.
- `js/bijsnijden.js`: venster om de receptfoto zelf bij te snijden (kader met hoeken).
- `js/gebaren.js`: app-gevoel: terugvegen vanaf de linkerrand (alleen op het beginscherm; in Safari zelf doet de browser dat), omlaag trekken om te vernieuwen (lijst, boodschappen), en `tik()` voor een haptisch tikje via een verborgen `<input switch>` (iOS 18+, alleen direct na een aanraking). De lijst onthoudt de scrollpositie; nogmaals op de actieve tab tikken = naar boven.
- `js/keuken.js`: SVG-tekening van een klassieke keuken (rek met gerei, plank met potten) voor de beginpagina; kleuren via CSS `.keuken`.
- `js/timers.js`: kooktimers. Tijden in een stap ("20 minuten", "15-20 min", "een kwartier") worden tikbare knoppen (receptpagina en kookstand); de timers lopen door over schermen heen (balkje rechtsonder, bewaard in localStorage `recepten.timers`), piepen tot je ze wegtikt en houden het scherm aan (Wake Lock; de kookstand ook).
- `js/tekeningen.js`: tekeningetje per categorie voor recepten zonder foto (zelfde stijl/klassen als `keuken.js`).
- `js/kookboek.js`: afdrukversie (voorkant, inhoud, één recept per pagina) via `window.print()` + `@media print`.
- `js/app.js`: schermen en hash-routes (`#/` beginpagina, `#/recepten` lijst, `#/menu` weekmenu + favorieten, `#/r/<id>`, `#/r/<id>/koken`, `#/bewerk/<id|nieuw>`, `#/nieuw`, `#/boodschappen`, `#/meer`, `#/kookboek`, `#/instellen`).
- `sw.js`: netwerk eerst, bij geen verbinding de bewaarde kopie. **Bij nieuwe of hernoemde bestanden de lijst `BESTANDEN` bijwerken.** Bij elke publicatie: `VERSIE` in `js/app.js` én `CACHE` (`kookboek-<VERSIE>`) hetzelfde nieuwe nummer geven; publiceer.py controleert dat. De app vergelijkt die twee bij openen, terugkomen en vernieuwen, en laadt zichzelf opnieuw als er niets verloren kan gaan (`zoekNieuweVersie`).
- De browser mag de verloopdatum van de sleutel niet uitlezen (header niet vrijgegeven via CORS); die vult de gebruiker in en de app waarschuwt 30 dagen van tevoren.

## Receptformaat (`recepten/<id>.json`)
```json
{ "titel": "", "personen": 4, "tijd": 30, "categorie": "Hoofdgerecht", "tags": ["snel"],
  "bron": {"naam": "", "url": ""}, "beschrijving": "", "foto": "fotos/<id>-xxxx.jpg", "fotos": ["fotos/<id>-yyyy1.jpg"],
  "ingredienten": [{"kop": "Voor de saus"}, {"hoeveelheid": 200, "tot": null, "eenheid": "g", "naam": "bloem"}],
  "stappen": ["…", "Kopje:"], "notities": [{"tekst": "", "door": "", "datum": "ISO"}],
  "voeding": {"kcal": 485, "eiwit": 20, "koolhydraten": 55, "vet": 16, "bron": "recept", "per": "persoon"},
  "favoriet": true, "gekookt": ["JJJJ-MM-DD"],
  "door": "", "aangemaakt": "ISO", "gewijzigd": "ISO" }
```
`voeding` is optioneel (per persoon, tenzij `per` iets anders zegt, bijv. "stuk" of "kop (250 ml)"); `bron` is `recept`, `verpakking`, `geschat` (uit de ingrediënten) of `deels`, en valt weg zodra iemand de waarden in het bewerkscherm wijzigt. Foto- en webimport lezen de voedingswaarde mee (`leesVoeding()` in `indeling.js`, schema.org `nutrition` in `importeer.py`).
`favoriet` en `gekookt` (datums, nieuwste eerst) zijn optioneel; wijzigen gaat via `data.wijzigKenmerk()` en laat `gewijzigd` staan.
Categorieën: Voorgerecht, Hoofdgerecht, Bijgerecht, Soep, Salade, Nagerecht, Bakken, Ontbijt & lunch, Overig.

## Werkwijze
- Op deze Mac staat geen git; `gh` staat in `~/.local/bin/gh` (ingelogd als loeffen). Publiceren:
  - app: `python3 tools/publiceer.py . loeffen/recepten "bericht"` (vanuit deze map)
  - gegevens-repo (alleen `.github/` en README; gegevens blijven staan): `python3 recepten/tools/publiceer.py recepten-data loeffen/recepten-data "bericht" --behoud recepten/,fotos/,beginpagina/,boodschappen.json,menu.json,import/` (vanuit de werkmap). Het script stopt als er bestanden zouden verdwijnen; alleen met `--mag-weghalen` gaat het dan toch door.
- Lokaal testen zonder echte sleutel: `.claude/launch.json` in de werkmap start `recepten-app` (poort 8080) en `nep-github` (`tools/nep_github.py`, poort 8787). Zet in de browserconsole `localStorage.setItem('recepten.instellingen', JSON.stringify({api:'http://127.0.0.1:8787'}))` en verbind met naam + sleutel `test-token`.
- Test zelf (iPad liggend, iPhone-formaat, offline) voordat je zegt dat iets klaar is. Ruim mislukte proeven en testbestanden zelf op.
- Doe zoveel mogelijk zelf; vraag Leon alleen wat echt niet anders kan (zoals een sleutel aanmaken) en loods hem dan stap voor stap.
- Bekende beperkingen: ah.nl (Allerhande) blokkeert automatisch ophalen (403) → een schermafbeelding maken en *Van een foto* gebruiken. Handschrift wordt slecht herkend.
