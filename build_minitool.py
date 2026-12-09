# Build a Xiaohongshu mini-tool package: dist_minitool/ + naiwa-minitool.zip
# Rules (minitool-zip-builder): index.html at zip root, no inline <script>/on* handlers,
# no eval/new Function/WebAssembly, JS target ES2017 (Chrome 61), images as package files,
# no external URLs, WebGL fallback. Does NOT touch index.html / build.py (web version).
import os, re, shutil, subprocess, zipfile
R = os.path.dirname(os.path.abspath(__file__))
os.chdir(R)
OUT = 'dist_minitool'
ZIP = 'naiwa-minitool.zip'
FROGS = ['n_front', 'n_front2', 'n_back']

shutil.rmtree(OUT, ignore_errors=True)
os.makedirs(OUT + '/img')

# 1) JS bundle, ES2017; perf budget: WebGL DPR <= 1.5
src = open('src/main.js').read()
dpr_old = 'Math.min(window.devicePixelRatio || 1, 2)'
assert dpr_old in src, 'DPR line changed in src/main.js'
src = src.replace(dpr_old, 'Math.min(window.devicePixelRatio || 1, 1.5)')
tmp = 'src/.main_minitool.js'  # next to main.js so its relative imports resolve
open(tmp, 'w').write(src)
try:
    r = subprocess.run(['./node_modules/.bin/esbuild', tmp, '--bundle', '--minify', '--format=iife', '--target=es2017,chrome61',
                        '--legal-comments=none', '--outfile=' + OUT + '/app.js'], capture_output=True, text=True)
finally:
    os.remove(tmp)
print(r.stdout, r.stderr); assert r.returncode == 0

# 2) images as files
for c in FROGS:
    shutil.copy(f'assets/{c}.png', f'{OUT}/img/{c}.png')

# 3) boot.js: frog paths + WebGL check + fallback, then load app.js
frogs_js = '[' + ','.join(f'"./img/{c}.png"' for c in FROGS) + ']'
boot = """(function(){
window.FROGS=%s;
function fail(msg){var l=document.getElementById('loading');if(!l){l=document.createElement('div');l.id='loading';document.body.appendChild(l);}
l.style.cssText='position:fixed;top:0;right:0;bottom:0;left:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:0 32px;color:#cbd5e1;font-size:15px;line-height:1.8;letter-spacing:1px;background:#03050b;z-index:99';
l.textContent=msg;}
var ok=false;try{var c=document.createElement('canvas');ok=!!(window.WebGLRenderingContext&&(c.getContext('webgl')||c.getContext('experimental-webgl')));}catch(e){}
if(!ok){fail('当前设备暂不支持 3D 显示，换台手机试试');return;}
var started=false;window.addEventListener('error',function(){if(!started)fail('圣诞树没能点亮，请重新打开试试');});
var s=document.createElement('script');s.src='./app.js';
s.onload=function(){started=true;var cv=document.querySelector('#stage canvas');if(cv)cv.addEventListener('webglcontextlost',function(e){e.preventDefault();fail('画面中断了，请重新打开试试');});};
s.onerror=function(){fail('圣诞树没能点亮，请重新打开试试');};
document.body.appendChild(s);
})();
""" % frogs_js
open(f'{OUT}/boot.js', 'w').write(boot)

# 4) index.html: shell without inline scripts; Chrome 61 CSS fallbacks
html = open('src/shell.html').read()
html, n = re.subn(r'<script>window\.FROGS=__FROGS__;</script>\s*<script>__BUNDLE__</script>', '<script src="./boot.js"></script>', html)
assert n == 1, 'shell.html script tags changed'
html = html.replace('inset:0', 'top:0;right:0;bottom:0;left:0')  # inset: Chrome 87+
# env(): Chrome 69+; give a plain px declaration first
html = re.sub(r'([a-z-]+):calc\((\d+px) \+ env\(safe-area-inset-[a-z]+\)\)', r'\1:\2;\g<0>', html)
open(f'{OUT}/index.html', 'w').write(html)

# 5) checks
allf = {os.path.relpath(os.path.join(d, f), OUT) for d, _, fs in os.walk(OUT) for f in fs}
js = open(f'{OUT}/app.js').read() + boot
bad = {k: len(re.findall(p, js)) for k, p in {
    'eval(': r'\beval\(', 'new Function': r'new Function\b', 'Function(': r'[^.\w]Function\(',
    'WebAssembly': r'WebAssembly', 'Worker(': r'new (Shared)?Worker\(', 'fetch(': r'\bfetch\(',
    'XMLHttpRequest': r'XMLHttpRequest', 'localStorage': r'localStorage', 'import(': r'\bimport\(',
}.items()}
inline = re.findall(r'<script(?![^>]*\bsrc=)[^>]*>', html) + re.findall(r'\son[a-z]+=', html) + re.findall(r'javascript:', html)
ext = re.findall(r'(?:src|href)=["\']?https?://', html) + re.findall(r'url\(\s*["\']?https?://', html)
print('files', sorted(allf))
print('js forbidden hits', bad)
print('inline scripts/handlers', inline, 'external refs in html', ext)
assert not inline and not ext and 'index.html' in allf

# 6) zip contents of dist (index.html at root)
if os.path.exists(ZIP): os.remove(ZIP)
with zipfile.ZipFile(ZIP, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for f in sorted(allf):
        if f.endswith('.DS_Store'): continue
        z.write(os.path.join(OUT, f), f)
for f in sorted(allf): print(f'  {f:20s} {os.path.getsize(os.path.join(OUT, f)):>9,d}')
print(ZIP, f'{os.path.getsize(ZIP):,d} bytes')
assert os.path.getsize(ZIP) <= 10 * 1024 * 1024
