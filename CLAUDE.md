# Receptenapp – afspraken

Eigen receptenapp als PWA op GitHub Pages. Alles in het Nederlands (interface, code-namen, commits).
Gebruik vooral op iPad Pro (liggend), ook op iPhone. Eén hoofdgebruiker (Leon), geschikt voor een tweede.

## Opzet
- **`loeffen/recepten`** (openbaar, deze repo): de app, gehost op https://loeffen.github.io/recepten/ (Pages vanaf `main`, map `/`).
- **`loeffen/recepten-data`** (privé): de gegevens.
  - `recepten/<id>.json`: één bestand per recept
  - `fotos/*.jpg`: verkleind tot max. 1600 px, JPEG 0,82
  - `boodschappen.json`: gedeelde boodschappenlijst
  - `import/`: tijdelijke importresultaten (de app ruimt ze op)
  - `.github/workflows/importeer.yml` + `.github/scripts/importeer.py`: recept van een webadres ophalen (schema.org Recipe JSON-LD)
- **Toegang**: één fine-grained token, alleen voor `recepten-data`, met *Contents: Read and write* en *Actions: Read and write* (voor de import). Wordt per apparaat ingevuld en staat in localStorage (`recepten.instellingen`). Zonder sleutel toont de app alleen het instelscherm. Nooit een sleutel in deze openbare repo zetten.
- Geen bouwstap, geen npm: gewone HTML/CSS/JS-modules.

## Code
- `js/gh.js`: GitHub API. Lezen via `git/trees?recursive=1` + blobs op SHA (gecachet). Schrijven via de Git Data API (blobs → tree → commit → ref-update zonder force); bij een gelijktijdige commit (422) wordt de wijziging opnieuw opgebouwd. Recept + foto = één commit.
- `js/data.js`: recepten en boodschappenlijst, cache in IndexedDB (`js/db.js`) voor offline lezen. Boodschappen-wijzigingen zijn operaties in een wachtrij die op de nieuwste versie opnieuw worden toegepast (werkt ook offline).
- `js/ingr.js`: ingrediëntregel ↔ `{hoeveelheid, tot, eenheid, naam}` of `{kop}`, omrekenen per persoon, Nederlandse eenheden.
- `js/indeling.js`: geplakte tekst (iOS Live Tekst) indelen in titel/ingrediënten/stappen. Scherm *Nieuw → Uit foto's*: 1+ foto's kiezen, één als receptfoto, tekst plakken (knop Plak = `navigator.clipboard.readText`).
- `tools/maak_opdracht.py`: maakt en ondertekent de iOS-opdrachten *Recept herkennen* (foto's → tekst eruit → Apple Intelligence-stap `is.workflow.actions.askllm` → recept als JSON naar klembord) en *Recepttekst* (alleen tekst, voor apparaten zonder Apple Intelligence). Uitvoer staat buiten deze repo (in de werkmap). De app herkent geplakte recept-JSON met `leesReceptJson()` in `js/indeling.js`. Gekozen voor gratis Apple Intelligence, niet voor een betaalde AI-dienst.
- `js/kookboek.js`: afdrukversie (voorkant, inhoud, één recept per pagina) via `window.print()` + `@media print`.
- `js/app.js`: schermen en hash-routes (`#/`, `#/r/<id>`, `#/r/<id>/koken`, `#/bewerk/<id|nieuw>`, `#/nieuw`, `#/boodschappen`, `#/meer`, `#/kookboek`, `#/instellen`).
- `sw.js`: netwerk eerst, bij geen verbinding de bewaarde kopie. **Bij nieuwe of hernoemde bestanden de lijst `BESTANDEN` bijwerken en `CACHE` ophogen.** Verhoog ook `VERSIE` in `js/app.js`.
- De browser mag de verloopdatum van de sleutel niet uitlezen (header niet vrijgegeven via CORS); die vult de gebruiker in en de app waarschuwt 30 dagen van tevoren.

## Receptformaat (`recepten/<id>.json`)
```json
{ "titel": "", "personen": 4, "tijd": 30, "categorie": "Hoofdgerecht", "tags": ["snel"],
  "bron": {"naam": "", "url": ""}, "beschrijving": "", "foto": "fotos/<id>-xxxx.jpg",
  "ingredienten": [{"kop": "Voor de saus"}, {"hoeveelheid": 200, "tot": null, "eenheid": "g", "naam": "bloem"}],
  "stappen": ["…", "Kopje:"], "notities": [{"tekst": "", "door": "", "datum": "ISO"}],
  "door": "", "aangemaakt": "ISO", "gewijzigd": "ISO" }
```
Categorieën: Voorgerecht, Hoofdgerecht, Bijgerecht, Soep, Salade, Nagerecht, Bakken, Ontbijt & lunch, Overig.

## Werkwijze
- Op deze Mac staat geen git; `gh` staat in `~/.local/bin/gh` (ingelogd als loeffen). Publiceren:
  - app: `python3 tools/publiceer.py . loeffen/recepten "bericht"` (vanuit deze map)
  - gegevens-repo (alleen `.github/` en README; gegevens blijven staan): `python3 recepten/tools/publiceer.py recepten-data loeffen/recepten-data "bericht" --behoud recepten/,fotos/,boodschappen.json,import/` (vanuit de werkmap)
- Lokaal testen zonder echte sleutel: `.claude/launch.json` in de werkmap start `recepten-app` (poort 8080) en `nep-github` (`tools/nep_github.py`, poort 8787). Zet in de browserconsole `localStorage.setItem('recepten.instellingen', JSON.stringify({api:'http://127.0.0.1:8787'}))` en verbind met naam + sleutel `test-token`.
- Test zelf (iPad liggend, iPhone-formaat, offline) voordat je zegt dat iets klaar is. Ruim mislukte proeven en testbestanden zelf op.
- Doe zoveel mogelijk zelf; vraag Leon alleen wat echt niet anders kan (zoals een sleutel aanmaken) en loods hem dan stap voor stap.
- Bekende beperking: ah.nl (Allerhande) blokkeert automatisch ophalen (403) → "Tekst plakken" gebruiken.
