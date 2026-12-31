// Take the site's screenshots from the real game: node tools/shots.mjs  (needs Chrome; set CHROME to its path if it is elsewhere)
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process'; import { build } from './build.mjs';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const run = `(async()=>{ const wt=ms=>new Promise(r=>setTimeout(r,ms)); while(!window.G||G.state!=='title') await wt(200);
const c=document.querySelector('#c'); const send=async(n,cv)=>{ const b=await new Promise(r=>cv.toBlob(r,'image/jpeg',.84)); await fetch('/shot/'+n,{method:'POST',body:b}); };
const grab=async(n,w=1200,h=750,draw)=>{ const o=document.createElement('canvas'); o.width=w; o.height=h; const g=o.getContext('2d'), a=w/h, sw=Math.min(c.width,c.height*a), sh=sw/a; g.imageSmoothingQuality='high'; g.drawImage(c,(c.width-sw)/2,(c.height-sh)/2,sw,sh,0,0,w,h); draw&&draw(g,w,h); await send(n,o); };
try{ G.manual=true; G.R.scale=1; G.R.size(); for(let i=0;i<4;i++) G.tick(1e6+i*16,.016);
await grab('og.jpg',1200,630,(g,w,h)=>{ const s=g.createLinearGradient(0,0,560,0); s.addColorStop(0,'rgba(22,13,12,.78)'); s.addColorStop(1,'rgba(22,13,12,0)'); g.fillStyle=s; g.fillRect(0,0,620,h); g.fillStyle='#fff4da'; g.textBaseline='alphabetic'; g.font='150px "Rozha One"'; g.fillText('\\u0938\\u0935\\u093e\\u0930\\u0940',52,196); g.font='62px "Rozha One"'; g.fillText('Sawari',56,276); g.font='500 34px Khand'; g.fillText('Explore Bhaktapur, Nepal',56,330); g.fillText('by motorcycle, in your browser',56,370); g.fillStyle='#b01e22'; g.fillRect(0,h-22,w,22); });
document.querySelector('#go').click(); pt.step(.5); const p=G.p; p.view=0;
G.R.setTime('morning'); pt.goto(610,-196,1.3); pt.step(1.2); pt.draw(); pt.draw(); await grab('dattatreya.jpg');
G.R.setTime('golden'); const g=G.mis.givers[0]; pt.goto(g.at.x,g.at.z); pt.tap('KeyE'); pt.step(6,true,()=>pt.steer()); pt.off(); pt.draw(); pt.draw(); await grab('curd-run.jpg'); G.mis.end();
G.R.setTime('night'); pt.goto(20,95,2.9); pt.step(1.2); pt.draw(); pt.draw(); await grab('night.jpg');
G.R.setTime('golden'); pt.goto(34,84,2.7); pt.step(1); pt.look(53,52,8.6,Math.PI+.2,-.2,68); await grab('nyatapola-steps.jpg');
G.R.setTime('morning'); pt.look(60,330,42,-.12,.02,46); await grab('himalaya.jpg');
await fetch('/shot/done',{method:'POST',body:''}); }catch(e){ await fetch('/shot/error',{method:'POST',body:String(e.stack||e)}); } })();`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sawari-shots-')); let child; const end = c => { child?.kill(); setTimeout(() => process.exit(c), 500); };
const html = (await build(true)).replace(/<\/body>\s*<\/html>\s*$/, () => `<script type="module">${run}</script></body></html>`);
const srv = http.createServer((q, s) => { if (q.method === 'POST') { const n = path.basename(q.url), b = []; q.on('data', d => b.push(d)); q.on('end', () => { s.end(); if (n === 'done') { console.log('done'); end(0); } else if (n === 'error') { console.error(Buffer.concat(b).toString()); end(1); } else { fs.writeFileSync('web/' + n, Buffer.concat(b)); console.log(n, (Buffer.concat(b).length / 1024 | 0) + ' KB'); } }); return; } s.setHeader('content-type', 'text/html; charset=utf-8'); s.end(html); }).listen(0, '127.0.0.1', () => { child = spawn(CHROME, ['--headless=new', '--user-data-dir=' + dir, '--window-size=1600,900', '--hide-scrollbars', '--no-first-run', '--use-angle=d3d11', '--ignore-gpu-blocklist', 'http://127.0.0.1:' + srv.address().port + '/'], { stdio: 'ignore' }); });
setTimeout(() => { console.error('timed out'); end(1); }, 100000);
