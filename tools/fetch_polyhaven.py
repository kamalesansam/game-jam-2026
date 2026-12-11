"""Download CC0 models, textures and HDRIs from Poly Haven into assets-src/polyhaven.
Usage: python3 tools/fetch_polyhaven.py models <res> id [id ...]
       python3 tools/fetch_polyhaven.py textures <res> id [id ...]
       python3 tools/fetch_polyhaven.py hdris <res> id [id ...]
"""
import json, os, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'assets-src', 'polyhaven')
UA = {'User-Agent': 'by-a-thread-jam-build/1.0'}

def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120).read()

def save(url, path):
    if os.path.exists(path) and os.path.getsize(path) > 0:
        return 0
    os.makedirs(os.path.dirname(path), exist_ok=True)
    data = get(url)
    with open(path, 'wb') as f:
        f.write(data)
    return len(data)

def model(aid, res):
    files = json.loads(get('https://api.polyhaven.com/files/' + aid))
    g = files['gltf'][res]['gltf']
    base = os.path.join(ROOT, 'models', aid)
    n = save(g['url'], os.path.join(base, os.path.basename(g['url'])))
    for rel, inc in (g.get('include') or {}).items():
        n += save(inc['url'], os.path.join(base, rel))
    return aid, n

def texture(aid, res):
    files = json.loads(get('https://api.polyhaven.com/files/' + aid))
    base = os.path.join(ROOT, 'textures', aid)
    n = 0
    for key, name in (('Diffuse', 'diff'), ('nor_gl', 'nor'), ('arm', 'arm'), ('Rough', 'rough')):
        if key in files and res in files[key] and 'jpg' in files[key][res]:
            n += save(files[key][res]['jpg']['url'], os.path.join(base, '%s_%s.jpg' % (aid, name)))
    return aid, n

def hdri(aid, res):
    files = json.loads(get('https://api.polyhaven.com/files/' + aid))
    f = files['hdri'][res]['hdr']
    return aid, save(f['url'], os.path.join(ROOT, 'hdris', '%s_%s.hdr' % (aid, res)))

if __name__ == '__main__':
    kind, res, ids = sys.argv[1], sys.argv[2], sys.argv[3:]
    fn = {'models': model, 'textures': texture, 'hdris': hdri}[kind]
    total = 0
    with ThreadPoolExecutor(6) as ex:
        for aid, n in ex.map(lambda a: fn(a, res), ids):
            total += n
            print('%-36s %6.2f MB' % (aid, n / 1e6))
    print('downloaded %.1f MB' % (total / 1e6))
