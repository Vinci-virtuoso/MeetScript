import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
export function serve(root = '/home/ubuntu/Tropos/MeetScript/.lavish') {
  const srv = http.createServer((q, r) => { const p = path.join(root, decodeURIComponent(q.url.split('?')[0])); let body; try { body = fs.readFileSync(p); } catch { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : p.endsWith('.css') ? 'text/css' : p.endsWith('.png') ? 'image/png' : 'text/html' }); r.end(body); }).listen(0);
  return { srv, url: (u) => `http://localhost:${srv.address().port}/${u}` };
}
