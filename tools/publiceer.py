#!/usr/bin/env python3
"""Zet een map in één commit op GitHub, zonder git: via `gh api` (GitHub CLI) en de Git Data API.

Gebruik:  python3 tools/publiceer.py <map> <eigenaar/repo> "<commitbericht>" [--behoud pad1,pad2]

De repo-inhoud wordt gelijk gemaakt aan de map (bestanden die niet in de map staan verdwijnen),
behalve paden die met --behoud beginnen (bijv. 'recepten/,fotos/' in de gegevens-repo).
Veiligheid: zouden er bestanden verdwijnen, dan stopt het script en noemt ze. Geef --mag-weghalen
mee als dat echt de bedoeling is (bijv. na het verwijderen of hernoemen van een bestand).
Overgeslagen: .git, .DS_Store, __pycache__, node_modules.
"""
import base64
import json
import os
import re
import subprocess
import sys

GH = os.path.expanduser('~/.local/bin/gh') if os.path.exists(os.path.expanduser('~/.local/bin/gh')) else 'gh'
def controleer_versie(map_):
    """De app herlaadt zichzelf als het nummer in sw.js anders is; beide nummers moeten dus gelijk zijn."""
    app, sw = os.path.join(map_, 'js/app.js'), os.path.join(map_, 'sw.js')
    if not (os.path.exists(app) and os.path.exists(sw)):
        return
    v = re.search(r"VERSIE = '([^']+)'", open(app).read())[1]
    c = re.search(r"CACHE = 'kookboek-([^']+)'", open(sw).read())[1]
    if v != c:
        sys.exit(f'Gestopt: VERSIE in js/app.js is {v}, maar CACHE in sw.js is kookboek-{c}. Maak ze gelijk.')


OVERSLAAN = {'.git', '.DS_Store', '__pycache__', 'node_modules'}


def api(pad, methode='GET', body=None, mag_falen=False):
    cmd = [GH, 'api', '-X', methode, pad]
    if body is not None:
        cmd += ['--input', '-']
    r = subprocess.run(cmd, input=json.dumps(body).encode() if body is not None else None, capture_output=True)
    if r.returncode != 0:
        if mag_falen:
            return None
        sys.exit(f'Fout bij {methode} {pad}: {r.stdout.decode()} {r.stderr.decode()}')
    return json.loads(r.stdout or b'null')


def bestanden(map_):
    for wortel, dirs, files in os.walk(map_):
        dirs[:] = [d for d in dirs if d not in OVERSLAAN]
        for f in files:
            if f in OVERSLAAN:
                continue
            vol = os.path.join(wortel, f)
            yield os.path.relpath(vol, map_).replace(os.sep, '/'), vol


def main():
    args = sys.argv[1:]
    behoud = []
    if '--behoud' in args:
        i = args.index('--behoud')
        behoud = [p for p in args[i + 1].split(',') if p]
        del args[i:i + 2]
    mag_weghalen = '--mag-weghalen' in args
    args = [a for a in args if a != '--mag-weghalen']
    map_, repo, bericht = args
    controleer_versie(map_)
    ref = api(f'/repos/{repo}/git/ref/heads/main', mag_falen=True)
    if ref is None:  # lege repo: eerst één bestand via de Contents API
        api(f'/repos/{repo}/contents/.gitkeep', 'PUT', {'message': 'Start', 'content': ''})
        ref = api(f'/repos/{repo}/git/ref/heads/main')
    ouder = ref['object']['sha']
    oude_boom = api(f"/repos/{repo}/git/trees/{api(f'/repos/{repo}/git/commits/{ouder}')['tree']['sha']}?recursive=1")

    tree = []
    for e in oude_boom['tree']:
        if e['type'] == 'blob' and any(e['path'].startswith(b) for b in behoud):
            tree.append({'path': e['path'], 'mode': e['mode'], 'type': 'blob', 'sha': e['sha']})
    for pad, vol in sorted(bestanden(map_)):
        if any(pad.startswith(b) for b in behoud):
            continue
        with open(vol, 'rb') as fh:
            inhoud = base64.b64encode(fh.read()).decode()
        blob = api(f'/repos/{repo}/git/blobs', 'POST', {'content': inhoud, 'encoding': 'base64'})
        modus = '100755' if os.access(vol, os.X_OK) and pad.endswith(('.py', '.sh')) else '100644'
        tree.append({'path': pad, 'mode': modus, 'type': 'blob', 'sha': blob['sha']})
        print('  +', pad)
    nieuw = {t['path'] for t in tree}
    weg = [e['path'] for e in oude_boom['tree'] if e['type'] == 'blob' and e['path'] not in nieuw and e['path'] != '.gitkeep']
    if weg and not mag_weghalen:
        sys.exit('Gestopt: deze bestanden zouden uit de repo verdwijnen:\n  ' + '\n  '.join(weg)
                 + '\nVoeg ze toe aan --behoud, of geef --mag-weghalen mee als dat de bedoeling is.')
    for pad in weg:
        print('  -', pad)
    nieuwe_boom = api(f'/repos/{repo}/git/trees', 'POST', {'tree': tree})
    if nieuwe_boom['sha'] == oude_boom['sha']:
        print('Geen wijzigingen.')
        return
    commit = api(f'/repos/{repo}/git/commits', 'POST', {'message': bericht, 'tree': nieuwe_boom['sha'], 'parents': [ouder]})
    api(f'/repos/{repo}/git/refs/heads/main', 'PATCH', {'sha': commit['sha']})
    print('Gepubliceerd:', commit['sha'][:7])


if __name__ == '__main__':
    main()
