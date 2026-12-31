// OSM + DEM -> compact game data (data/city.json, data/far.bin)
import fs from 'node:fs'; import { PNG } from 'pngjs'; import pc from 'polygon-clipping';
const LAT0 = 27.6718, LON0 = 85.4288, KY = 110850, KX = 98660;
const X = lon => (lon - LON0) * KX, Z = lat => -(lat - LAT0) * KY;
const W = { x0: -1650, x1: 1590, z0: -1180, z1: 1240 };
const r1 = v => Math.round(v * 10) / 10;
const els = JSON.parse(fs.readFileSync('data/osm.json')).elements;

// ---------- elevation
const cache = {}; const tile = (z, x, y) => { const k = z + '_' + x + '_' + y; if (!(k in cache)) { const f = `data/dem/${k}.png`; cache[k] = fs.existsSync(f) ? PNG.sync.read(fs.readFileSync(f)) : null; } return cache[k]; };
const px = (z, X, Y) => { const t = tile(z, X >> 8, Y >> 8); if (!t) return null; const i = ((Y & 255) * 256 + (X & 255)) * 4; return t.data[i] * 256 + t.data[i + 1] + t.data[i + 2] / 256 - 32768; };
function elevZ(z, lat, lon) { const n = 256 * 2 ** z, r = lat * Math.PI / 180, x = (lon + 180) / 360 * n - .5, y = (1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * n - .5; const a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b; const q = [px(z, a, b), px(z, a + 1, b), px(z, a, b + 1), px(z, a + 1, b + 1)]; if (q.includes(null)) return null; return (q[0] * (1 - u) + q[1] * u) * (1 - v) + (q[2] * (1 - u) + q[3] * u) * v; }
const elev = (x, z) => { const la = LAT0 - z / KY, lo = LON0 + x / KX, d = Math.hypot(x, z); return (d < 5200 ? elevZ(13, la, lo) : null) ?? (d < 24000 ? elevZ(11, la, lo) : null) ?? elevZ(9, la, lo) ?? 0; };
const GS = 25, gx0 = -2000, gz0 = -1600, GW = 161, GH = 129; let H = new Float64Array(GW * GH);
for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) H[j * GW + i] = elev(gx0 + i * GS, gz0 + j * GS);
for (let k = 0; k < 14; k++) { const N = H.slice(); for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) { let s = 0, w = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const p = Math.min(GW - 1, Math.max(0, i + a)), q = Math.min(GH - 1, Math.max(0, j + b)), g = (2 - Math.abs(a)) * (2 - Math.abs(b)); s += H[q * GW + p] * g; w += g; } N[j * GW + i] = s / w; } H = N; }
const base = H[64 * GW + 80];
// far polar terrain
const AZ = 1024, rings = []; for (let r = 1100; r < 34000; r *= 1.036) rings.push(r); for (let r = 34500; r < 112000; r += 650) rings.push(r);
const far = new Int16Array(AZ * rings.length); let top = 0;
rings.forEach((r, k) => { const dr = (rings[k + 1] || r + 650) - r, n = r > 9000 ? 5 : 1; for (let a = 0; a < AZ; a++) { let m = -1e9, s = 0; for (let q = 0; q < n; q++) { const an = (a + (n > 1 ? (q % 3 - 1) * .3 : 0)) / AZ * Math.PI * 2, rr = r + (q - (n - 1) / 2) / n * dr; const e = elev(Math.sin(an) * rr, -Math.cos(an) * rr); m = Math.max(m, e); s += e / n; } const h = (n > 1 ? m * .7 + s * .3 : s) - base; far[k * AZ + a] = h; if (h > top) top = h; } });
const d = new Int16Array(far.length); for (let k = 0; k < rings.length; k++) for (let a = 0; a < AZ; a++) d[k * AZ + a] = far[k * AZ + a] - (a ? far[k * AZ + a - 1] : 0);
fs.writeFileSync('data/far.bin', Buffer.from(d.buffer));
console.log('base', base | 0, 'rings', rings.length, 'highest', top + base | 0, 'local relief', Math.min(...H) - base | 0, Math.max(...H) - base | 0);

// ---------- roads
const RW = { trunk: 11, primary: 9, secondary: 7, tertiary: 6.4, unclassified: 4.8, residential: 4.2, living_street: 4, service: 3.6, pedestrian: 4.6, track: 3.2, footway: 2.4, path: 2, steps: 2.6 };
const nodes = [], nid = new Map(), roads = [];
for (const e of els) { const t = e.tags || {}; if (e.type !== 'way' || !t.highway || !RW[t.highway] || t.area === 'yes') continue;
  const ids = []; e.geometry.forEach((g, i) => { const x = X(g.lon), z = Z(g.lat); if (x < W.x0 || x > W.x1 || z < W.z0 || z > W.z1) { if (ids.length > 1) push(ids.splice(0)); ids.length = 0; return; } const k = e.nodes[i]; if (!nid.has(k)) { nid.set(k, nodes.length); nodes.push([r1(x), r1(z)]); } ids.push(nid.get(k)); });
  function push(p) { roads.push({ k: t.highway, w: RW[t.highway], n: t['name:en'] || t.name || '', p, o: t.oneway === 'yes' ? 1 : 0, br: t.bridge ? 1 : 0 }); } if (ids.length > 1) push(ids); }
const segs = []; for (const r of roads) for (let i = 1; i < r.p.length; i++) segs.push([...nodes[r.p[i - 1]], ...nodes[r.p[i]], r.w / 2, r.k]);
const C = 30, grid = new Map(); const gk = (a, b) => a * 4096 + b; segs.forEach((s, i) => { for (let a = Math.floor((Math.min(s[0], s[2]) - 8) / C); a <= Math.floor((Math.max(s[0], s[2]) + 8) / C); a++) for (let b = Math.floor((Math.min(s[1], s[3]) - 8) / C); b <= Math.floor((Math.max(s[1], s[3]) + 8) / C); b++) { const k = gk(a + 99, b + 99); (grid.get(k) || grid.set(k, []).get(k)).push(i); } });
const near = (x0, z0, x1, z1) => { const s = new Set(); for (let a = Math.floor(x0 / C); a <= Math.floor(x1 / C); a++) for (let b = Math.floor(z0 / C); b <= Math.floor(z1 / C); b++) for (const i of grid.get(gk(a + 99, b + 99)) || []) s.add(i); return [...s].map(i => segs[i]); };
const ds = (x, z, s) => { const dx = s[2] - s[0], dz = s[3] - s[1], t = Math.max(0, Math.min(1, ((x - s[0]) * dx + (z - s[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - s[0] - dx * t, z - s[1] - dz * t); };
// ---------- buildings
const area = p => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; };
const cen = p => p.reduce((s, q) => [s[0] + q[0] / p.length, s[1] + q[1] / p.length], [0, 0]);
const inside = (x, z, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
const simp = p => { let q = p.filter((a, i) => { const b = p[(i + 1) % p.length]; return Math.hypot(a[0] - b[0], a[1] - b[1]) > .5; }); let ch = true; while (ch && q.length > 3) { ch = false; for (let i = 0; i < q.length; i++) { const a = q[(i + q.length - 1) % q.length], b = q[i], c = q[(i + 1) % q.length]; const l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (l < .01 || Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / l < .28) { q.splice(i, 1); ch = true; break; } } } return q; };
const old = (x, z) => { const a = -.16, u = (x - 60) * Math.cos(a) + (z + 20) * Math.sin(a) * -1, v = (x - 60) * Math.sin(a) + (z + 20) * Math.cos(a); return Math.hypot(u / 1000, v / 520); };
const DROP = /Nyatapola|Bhairabnath|Vatsala Shikhara|Siddhi Laxmi|Fasidega|Chyasing|Rameshwar|Badrinath|kedarnath|Krishna Temple/i;
const marks = {}, B = []; let cut = 0, gone = 0; const temples = [];
for (const e of els) { const t = e.tags || {}; if (!t.building && t.amenity !== 'place_of_worship') continue; const g = e.type === 'relation' ? e.members?.find(m => m.role === 'outer')?.geometry : e.geometry; if (!g || g.length < 4) continue;
  let p = g.slice(0, -1).map(q => [X(q.lon), Z(q.lat)]); if (area(p) < 0) p.reverse(); const [cx, cz] = cen(p); if (cx < W.x0 || cx > W.x1 || cz < W.z0 || cz > W.z1) continue;
  const nm = t['name:en'] || t.name || ''; if (nm) (marks[nm] ||= []).push(p.map(q => q.map(r1)));
  const holy = /temple|shrine/.test(t.building) || t.amenity === 'place_of_worship' || t.religion;
  if (DROP.test(nm)) continue; if (!t.building) continue; if (holy && area(p) < 260) { temples.push([p.map(q => q.map(r1)), nm]); continue; }
  const xs = p.map(q => q[0]), zs = p.map(q => q[1]); const cand = near(Math.min(...xs) - 6, Math.min(...zs) - 6, Math.max(...xs) + 6, Math.max(...zs) + 6);
  const cl = []; for (const s of cand) { const motor = !/footway|path|steps/.test(s[5]), h = motor ? Math.max(2.05, s[4]) : 1.25; let hit = inside(s[0], s[1], p) || inside(s[2], s[3], p); for (let i = 0; !hit && i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; const q = [a[0], a[1], b[0], b[1]]; if (ds(a[0], a[1], s) < h || ds(s[0], s[1], q) < h || ds(s[2], s[3], q) < h) hit = true; const o = (x, z) => (s[2] - s[0]) * (z - s[1]) - (s[3] - s[1]) * (x - s[0]), o2 = (x, z) => (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]); if (o(...a) * o(...b) < 0 && o2(s[0], s[1]) * o2(s[2], s[3]) < 0) hit = true; }
    if (!hit) continue; const dx = s[2] - s[0], dz = s[3] - s[1], l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l, k = h * .55; cl.push([[[s[0] + uz * h - ux * k, s[1] - ux * h - uz * k], [s[2] + uz * h + ux * k, s[3] - ux * h + uz * k], [s[2] - uz * h + ux * k, s[3] + ux * h + uz * k], [s[0] - uz * h - ux * k, s[1] + ux * h - uz * k]]]); }
  let polys = [p]; if (cl.length) { cut++; const A0 = area(p); try { polys = pc.difference([p], ...cl).map(q => q[0].slice(0, -1)); } catch { polys = []; } polys = polys.map(q => area(q) < 0 ? q.reverse() : q).filter(q => area(q) > Math.max(7, A0 * .12)); if (!polys.length) gone++; }
  for (let q of polys) { q = simp(q); if (q.length < 3 || area(q) < 5) continue; const [x, z] = cen(q); B.push({ p: q, a: area(q), o: old(x, z), l: +t['building:levels'] || 0, x, z, h: holy ? 1 : 0 }); } }
const BG = new Map(); B.forEach((b, i) => { const xs = b.p.map(q => q[0]), zs = b.p.map(q => q[1]); b.bb = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]; for (let a = Math.floor(b.bb[0] / C); a <= Math.floor(b.bb[2] / C); a++) for (let c = Math.floor(b.bb[1] / C); c <= Math.floor(b.bb[3] / C); c++) { const k = gk(a + 99, c + 99); (BG.get(k) || BG.set(k, []).get(k)).push(i); } });
const inB = (x, z, me) => (BG.get(gk(Math.floor(x / C) + 99, Math.floor(z / C) + 99)) || []).some(i => i !== me && inside(x, z, B[i].p));
let st = 0, pw = 0;
const out = B.map((b, i) => { const f = b.p.map((a, j) => { const c = b.p[(j + 1) % b.p.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]), mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2, nx = (c[1] - a[1]) / l, nz = -(c[0] - a[0]) / l; if (inB(mx + nx * .7, mz + nz * .7, i)) { pw++; return 2; } let best = 99; for (const s of near(mx - 8, mz - 8, mx + 8, mz + 8)) if (!/path|steps/.test(s[5])) { const q = ds(mx, mz, s) - s[4]; if (q < best && ds(mx + nx, mz + nz, s) < ds(mx, mz, s) - .3) best = q; } if (best < 4.5 && l > 2) { st++; return 1; } return 0; });
  return [b.p.flatMap(q => [Math.round(q[0] * 10), Math.round(q[1] * 10)]), f.join(''), b.l, Math.round(Math.min(3, b.o) * 100), b.h]; });
// ---------- areas, water, places
const water = [], green = []; for (const e of els) { const t = e.tags || {}; if (e.type !== 'way' || !e.geometry) continue; const p = e.geometry.map(q => [r1(X(q.lon)), r1(Z(q.lat))]); if (t.natural === 'water') water.push({ n: t['name:en'] || t.name || '', p: p.slice(0, -1) }); else if (/river|stream/.test(t.waterway)) water.push({ n: t.name || '', l: 1, w: t.waterway === 'river' ? 14 : 4, p }); else if (/farmland|forest|grass|recreation|garden|park|pitch|playground/.test(t.landuse || t.leisure) || t.natural === 'wood') green.push({ k: t.natural || t.landuse || t.leisure, p: p.slice(0, -1) }); }
const pts = els.filter(e => e.type === 'node' && (e.tags?.['name:en'] || e.tags?.name)).map(e => [e.tags['name:en'] || e.tags.name, r1(X(e.lon)), r1(Z(e.lat))]);
const trees = els.filter(e => e.type === 'node' && e.tags?.natural === 'tree').map(e => [r1(X(e.lon)), r1(Z(e.lat))]);
fs.writeFileSync('data/city.json', JSON.stringify({ W, base, grid: { s: GS, x0: gx0, z0: gz0, w: GW, h: GH, d: Array.from(H, v => Math.round((v - base) * 10)) }, far: { az: AZ, r: rings.map(Math.round) }, nodes, roads, b: out, temples, water, green, trees }));
console.log('buildings', B.length, 'cut', cut, 'gone', gone, 'street edges', st, 'party', pw, 'roads', roads.length, 'nodes', nodes.length, 'json', fs.statSync('data/city.json').size);
for (const [k, v] of Object.entries(marks)) if (/temple|mandir|palace|shikhara|mandap|gate|chhen|Bhairab|Mahadev|dattat|bahi|math/i.test(k)) console.log(k, v.map(p => { const c = cen(p), l = p.map((a, i) => { const b = p[(i + 1) % p.length]; return Math.hypot(b[0] - a[0], b[1] - a[1]); }); const m = l.indexOf(Math.max(...l)), a = p[m], b = p[(m + 1) % p.length]; return `c=${c.map(r1)} area=${area(p) | 0} long=${r1(l[m])} rot=${r1(Math.atan2(b[1] - a[1], b[0] - a[0]) * 57.3)} n=${p.length}`; }).join(' ; '));
for (const p of pts) if (/temple|gate|statue|palace|square|dabu|chowk|ghat|vihar|binayak/i.test(p[0])) console.log('pt', p.join(' '));
// debug picture
const S = 2.2, w = (W.x1 - W.x0) / S | 0, h = (W.z1 - W.z0) / S | 0, img = new PNG({ width: w, height: h }); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const x = W.x0 + i * S, z = W.z0 + j * S; let c = [40, 44, 40]; if (old(x, z) < 1) c = [60, 48, 44]; for (const s of near(x, z, x, z)) if (ds(x, z, s) < s[4]) c = /foot|path|steps/.test(s[5]) ? [120, 160, 120] : s[4] > 3 ? [255, 200, 80] : [230, 230, 230]; if (inB(x, z, -1)) c = [190, 90, 60]; for (const q of water) if (!q.l && inside(x, z, q.p)) c = [60, 130, 220]; for (const t of temples) if (inside(x, z, t[0])) c = [255, 60, 255]; img.data.set([...c, 255], (j * w + i) * 4); } fs.writeFileSync('data/debug.png', PNG.sync.write(img));
