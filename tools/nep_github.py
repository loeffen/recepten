#!/usr/bin/env python3
"""Nep-GitHub-API om de app lokaal te testen zonder echte sleutel of echte gegevens.

Start:  python3 tools/nep_github.py [poort]     (standaard 8787)
In de app (browserconsole):
  localStorage.setItem('recepten.instellingen', JSON.stringify({token:'test-token', naam:'Test', api:'http://127.0.0.1:8787'}))

Ondersteunt precies wat de app gebruikt: repo-info, git ref/commits/trees/blobs (lezen en schrijven),
ref-update met conflictcontrole, en de import-dispatch (draait .github/scripts/importeer.py uit de
gegevens-repo op een met curl opgehaalde pagina; zonder foto).
"""
import base64
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

TOKEN = 'test-token'
REPO = '/repos/loeffen/recepten-data'
IMPORT_SCRIPT = os.path.join(os.path.dirname(__file__), '..', '..', 'recepten-data', '.github', 'scripts', 'importeer.py')

blobs, trees, commits = {}, {}, {}
lock = threading.Lock()


def sha(data):
    return hashlib.sha1(data).hexdigest()


def nieuwe_blob(data):
    s = sha(b'blob' + data)
    blobs[s] = data
    return s


def nieuwe_tree(mapping):
    s = sha(json.dumps(mapping, sort_keys=True).encode())
    trees[s] = dict(mapping)
    return s


def nieuwe_commit(tree, parents, message):
    s = sha(json.dumps([tree, parents, message, len(commits)]).encode())
    commits[s] = {'tree': tree, 'parents': parents, 'message': message}
    return s


ref = {'main': nieuwe_commit(nieuwe_tree({'README.md': nieuwe_blob(b'# test\n')}), [], 'Start')}


def schrijf_direct(bestanden, bericht):
    with lock:
        basis = dict(trees[commits[ref['main']]['tree']])
        for pad, data in bestanden.items():
            basis[pad] = nieuwe_blob(data)
        ref['main'] = nieuwe_commit(nieuwe_tree(basis), [ref['main']], bericht)


def importeer(url, id_):
    with tempfile.TemporaryDirectory() as d:
        html = os.path.join(d, 'p.html')
        subprocess.run(['curl', '-sL', '-A', 'Mozilla/5.0 (Macintosh) Safari/605', '-o', html, url])
        subprocess.run([sys.executable, '-I', os.path.abspath(IMPORT_SCRIPT), '--html', html, url, id_], cwd=d, capture_output=True)
        pad = os.path.join(d, 'import', f'{id_}.json')
        if os.path.exists(pad):
            schrijf_direct({f'import/{id_}.json': open(pad, 'rb').read()}, f'Import {id_}')


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        sys.stderr.write('%s %s\n' % (self.command, self.path))

    def stuur(self, code, body=None):
        data = b'' if body is None else json.dumps(body).encode()
        self.send_response(code)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE')
        self.send_header('Access-Control-Allow-Headers', 'Authorization, Content-Type, Accept, X-GitHub-Api-Version')
        self.end_headers()

    def body(self):
        n = int(self.headers.get('Content-Length') or 0)
        return json.loads(self.rfile.read(n) or b'{}')

    def check(self):
        if self.headers.get('Authorization') != f'Bearer {TOKEN}':
            self.stuur(401, {'message': 'Bad credentials'})
            return False
        if not self.path.startswith(REPO):
            self.stuur(404, {'message': 'Not Found'})
            return False
        return True

    def do_GET(self):
        if not self.check():
            return
        p = self.path[len(REPO):].split('?')[0]
        if p == '':
            return self.stuur(200, {'default_branch': 'main', 'permissions': {'push': True}})
        if p == '/git/ref/heads/main':
            return self.stuur(200, {'object': {'sha': ref['main']}})
        m = re.fullmatch(r'/git/commits/(\w+)', p)
        if m and m[1] in commits:
            return self.stuur(200, {'sha': m[1], 'tree': {'sha': commits[m[1]]['tree']}})
        m = re.fullmatch(r'/git/trees/(\w+)', p)
        if m and m[1] in trees:
            return self.stuur(200, {'sha': m[1], 'tree': [{'path': k, 'type': 'blob', 'mode': '100644', 'sha': v} for k, v in trees[m[1]].items()]})
        m = re.fullmatch(r'/git/blobs/(\w+)', p)
        if m and m[1] in blobs:
            return self.stuur(200, {'sha': m[1], 'content': base64.b64encode(blobs[m[1]]).decode(), 'encoding': 'base64'})
        self.stuur(404, {'message': 'Not Found'})

    def do_POST(self):
        if not self.check():
            return
        p, b = self.path[len(REPO):], self.body()
        with lock:
            if p == '/git/blobs':
                return self.stuur(201, {'sha': nieuwe_blob(base64.b64decode(b['content']))})
            if p == '/git/trees':
                basis = dict(trees.get(b.get('base_tree'), {}))
                for e in b['tree']:
                    if e.get('sha') is None:
                        basis.pop(e['path'], None)
                    else:
                        basis[e['path']] = e['sha']
                return self.stuur(201, {'sha': nieuwe_tree(basis)})
            if p == '/git/commits':
                return self.stuur(201, {'sha': nieuwe_commit(b['tree'], b['parents'], b['message'])})
        if p == '/actions/workflows/importeer.yml/dispatches':
            threading.Timer(2, importeer, args=(b['inputs']['url'], b['inputs']['id'])).start()
            return self.stuur(204)
        self.stuur(404, {'message': 'Not Found'})

    def do_PATCH(self):
        if not self.check():
            return
        p, b = self.path[len(REPO):], self.body()
        if p == '/git/refs/heads/main':
            with lock:
                nieuw = b['sha']
                if not b.get('force') and ref['main'] not in commits[nieuw]['parents']:
                    return self.stuur(422, {'message': 'Update is not a fast forward'})
                ref['main'] = nieuw
                print('  commit:', commits[nieuw]['message'], file=sys.stderr)
            return self.stuur(200, {'object': {'sha': nieuw}})
        self.stuur(404, {'message': 'Not Found'})


if __name__ == '__main__':
    poort = int(sys.argv[1]) if len(sys.argv) > 1 else 8787
    print(f'Nep-GitHub op http://127.0.0.1:{poort}', flush=True)
    ThreadingHTTPServer(('127.0.0.1', poort), H).serve_forever()
