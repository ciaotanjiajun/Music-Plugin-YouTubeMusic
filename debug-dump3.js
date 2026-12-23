const fs = require('fs');
const out = [];
function sliceBalanced(s, braceFrom, start) {
  let brace = s.indexOf('{', braceFrom);
  if (brace < 0) return '';
  let i = brace, depth = 0, inStr = '';
  for (; i < s.length; i++) {
    const c = s[i];
    if (inStr) { if (c === '\\') { i++; continue; } if (c === inStr) inStr = ''; continue; }
    if (c === '"' || c === "'" || c === '`') { inStr = c; continue; }
    if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) { i++; break; } }
  }
  return s.slice(start, i);
}
(async () => {
  const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  const url = 'https://www.youtube.com/s/player/20dfca59/player_ias.vflset/en_US/base.js';
  const r = await fetch(url, { headers: { 'user-agent': ua } });
  const js = await r.text();
  out.push('http=' + r.status + ' size=' + js.length);
  if (r.status === 200) {
    const idx = js.indexOf('.get("n")');
    out.push('getN idx=' + idx);
    if (idx > 0) out.push('CTX ' + js.slice(Math.max(0, idx - 250), idx + 250));
    let m = js.match(/\.get\("n"\)\)&&\(b=([a-zA-Z0-9_$]+)(?:\[(\d+)\])?\(/);
    out.push('match=' + JSON.stringify(m && m.slice(1)));
    if (m) {
      let name = m[1];
      let idx2 = m[2];
      if (idx2) {
        const am = js.match(new RegExp('var ' + name + '\\s*=\\s*(\\[.+?\\])\\s*[,;]'));
        out.push('arr=' + (am ? am[1].slice(0, 1000) : 'none'));
        if (am) { try { const arr = JSON.parse(am[1].replace(/\\x27/g, "'")); name = arr[parseInt(idx2, 10)]; } catch (e) { out.push('err ' + e.message); } }
      }
      out.push('name=' + name);
      const p = js.indexOf(name + '=function');
      out.push('p=' + p);
      if (p >= 0) out.push(sliceBalanced(js, p, p).slice(0, 12000));
    }
  }
  fs.writeFileSync('debug3.txt', out.join('\n\n'));
})().catch(e => { fs.writeFileSync('debug3.txt', 'ERR ' + e.stack); });
