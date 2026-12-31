// Bundle everything into one self-contained dist/index.html. --serve: rebuild on each page load at http://localhost:5178
import fs from 'node:fs'; import http from 'node:http'; import zlib from 'node:zlib'; import * as esbuild from 'esbuild';
const b64 = b => Buffer.from(b).toString('base64'), gz = f => b64(zlib.gzipSync(fs.readFileSync(f), { level: 9 }));
const font = f => b64(fs.readFileSync('node_modules/@fontsource/' + f + '.woff2'));
let data;
export async function build(dev) {
  const r = await esbuild.build({ entryPoints: ['src/main.js'], bundle: true, format: 'esm', target: 'es2022', minify: !dev, write: false, logLevel: 'warning', loader: { '.glsl': 'text' } });
  data ||= { city: gz('data/city.json'), far: gz('data/far.bin') };
  const uD = 'U+0900-097F,U+200C-200D,U+20B9,U+25CC';
  const face = (n, w, f, u) => `@font-face{font-family:'${n}';font-weight:${w};font-display:block;src:url(data:font/woff2;base64,${font(f)}) format('woff2')${u ? `;unicode-range:${u}` : ''}}`;
  const css = face('Rozha One', 400, 'rozha-one/files/rozha-one-devanagari-400-normal', uD) + face('Rozha One', 400, 'rozha-one/files/rozha-one-latin-400-normal', 'U+0000-00FF,U+2000-206F') + ['500', '700'].map(w => face('Khand', w, `khand/files/khand-devanagari-${w}-normal`, uD) + face('Khand', w, `khand/files/khand-latin-${w}-normal`, 'U+0000-00FF,U+2000-206F')).join('') + fs.readFileSync('src/style.css', 'utf8');
  const js = (r.outputFiles[0].text + (dev ? ';' + fs.readFileSync('tools/playtest.js', 'utf8') : '')).replace(/<\/script/gi, '<\\/script');
  return fs.readFileSync('src/index.html', 'utf8').replace('/*CSS*/', () => css).replace('<!--DATA-->', () => `<script type="text/plain" id="d-city">${data.city}</script><script type="text/plain" id="d-far">${data.far}</script>`).replace('/*JS*/', () => js);
}
if (process.argv.includes('--serve')) http.createServer(async (q, s) => { if (q.url.split('?')[0] !== '/') { s.writeHead(404); return s.end(); } try { const h = await build(true); s.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); s.end(h); } catch (e) { s.writeHead(500); s.end(String(e)); } }).listen(5178, '127.0.0.1', () => console.log('http://localhost:5178'));
else { fs.mkdirSync('dist', { recursive: true }); const h = await build(false); fs.writeFileSync('dist/index.html', h); console.log('dist/index.html', (h.length / 1e6).toFixed(2) + ' MB'); }
