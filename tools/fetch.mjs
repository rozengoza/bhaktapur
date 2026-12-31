// Fetch open data: streets & buildings (OpenStreetMap, ODbL) and elevation (AWS Terrain Tiles).
import fs from 'node:fs';
const UA = { 'User-Agent': 'osm-game-builder/1.0' };
const BB = '27.6605,85.4120,27.6825,85.4450';
if (!fs.existsSync('data/osm.json')) {
  const q = `[out:json][timeout:120];(way[highway](${BB});way[building](${BB});relation[building](${BB});way[natural=water](${BB});way[waterway](${BB});way[landuse](${BB});way[leisure](${BB});way[amenity=place_of_worship](${BB});node[tourism](${BB});node[historic](${BB});node[amenity=place_of_worship](${BB});node[place](${BB});node[natural=tree](${BB}););out body geom;`;
  let ok;
  for (const h of ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter']) {
    try { const r = await fetch(h, { method: 'POST', headers: { ...UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q) });
      if (r.ok) { const t = await r.text(); JSON.parse(t); fs.writeFileSync('data/osm.json', t); ok = 1; console.log('osm', t.length, h); break; } console.log(h, r.status); } catch (e) { console.log(h, e.message); }
  }
  if (!ok) process.exit(1);
}
const LAT = 27.6715, LON = 85.4285;
const tx = (lon, z) => (lon + 180) / 360 * 2 ** z, ty = (lat, z) => { const r = lat * Math.PI / 180; return (1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * 2 ** z; };
fs.mkdirSync('data/dem', { recursive: true });
const jobs = [];
for (const [z, km] of [[13, 6], [11, 26], [9, 150]]) {
  const dl = km / 111, dn = km / 98;
  for (let x = Math.floor(tx(LON - dn, z)); x <= tx(LON + dn, z); x++) for (let y = Math.floor(ty(LAT + dl, z)); y <= ty(LAT - dl, z); y++) jobs.push([z, x, y]);
}
console.log('tiles', jobs.length);
await Promise.all(Array.from({ length: 8 }, async () => { for (let j; j = jobs.pop();) { const f = `data/dem/${j.join('_')}.png`; if (fs.existsSync(f)) continue;
  const r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${j.join('/')}.png`, { headers: UA }); if (r.ok) fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); else console.log(j, r.status); } }));
