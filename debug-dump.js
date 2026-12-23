const fs = require('fs');
const html = fs.readFileSync('watch.html', 'utf8');
const m = html.match(/"jsUrl":"([^"]+)"/);
if (!m) { console.log('no jsUrl, html size=' + html.length); process.exit(1); }
const jsUrl = 'https://www.youtube.com' + m[1].replace(/\\u0026/g, '&');
console.log('jsUrl=' + jsUrl);
(async () => {
  const res = await fetch(jsUrl, { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' } });
  const js = await res.text();
  fs.writeFileSync('base.js', js);
  const out = [];
  out.push('jsUrl=' + jsUrl);
  out.push('status=' + res.status + ' size=' + js.length);
  const re = /\.get\("n"\)\)&&\(b=([a-zA-Z0-9_$]+)(?:\[(\d+)\])?\(/g;
  let mm;
  const cands = [];
  while ((mm = re.exec(js))) cands.push([mm[1], mm[2] || '']);
  out.push('cands=' + JSON.stringify(cands));
  let cnt = 0;
  let idx = 0;
  while ((idx = js.indexOf('.get("n")', idx)) >= 0 && cnt < 8) {
    out.push('CTX ' + cnt + ': ' + js.slice(Math.max(0, idx - 240), idx + 240));
    cnt++; idx += 8;
  }
  function extractFunc(name) {
    const pats = ['function ' + name + '(', name + '=function(' + name + '(function('];
    for (const pat of pats) {
      if (pat.indexOf('(function(') >= 0) {
        const re2 = new RegExp(name.replace(/\$/g, '\\$') + '\\s*=\\s*function\\s*\(', 'g');
        const mm2 = re2.exec(js);
        if (!mm2) continue;
        return sliceBalanced(js, mm2.index + name.length, mm2.index);
      }
      const p = js.indexOf(pat);
      if (p >= 0) return sliceBalanced(js, p, p);
    }
    return '';
  }
  function sliceBalanced(s, braceFrom, start) {
    let brace = s.indexOf('{', braceFrom);
    if (brace < 0) return '';
    let i = brace, depth = 0, inStr = '';
    for (; i < s.length; i++) {
      const c = s[i];
      if (inStr) {
        if (c === '\\') { i++; continue; }
        if (c === inStr) inStr = '';
        continue;
      }
      if (c === '"' || c === "'" || c === '`') { inStr = c; continue; }
      if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) { i++; break; } }
    }
    return s.slice(start, i);
  }
  for (const pair of cands) {
    const name = pair[0];
    const aidx = pair[1];
    let funcName = name;
    if (aidx) {
      const arrRe = new RegExp('var ' + name.replace(/\$/g, '\\$') + '\\s*=\\s*\\[([\\s\\S]{0,4000}?)\\]');
      const am = js.match(arrRe);
      out.push('ARR ' + name + ': ' + (am ? am[0].slice(0, 1500) : 'not found'));
      if (am) {
        try {
          const arr = JSON.parse('[' + am[1].replace(/\\x27/g, "'") + ']');
          funcName = arr[parseInt(aidx, 10)];
        } catch (e) { out.push('arr parse err ' + e.message); }
      }
    }
    out.push('FUNCNAME ' + funcName);
    const fc = extractFunc(funcName);
    out.push('FUNC ' + funcName + ' len=' + fc.length + '\n' + fc.slice(0, 8000));
  }
  fs.writeFileSync('nsig.txt', out.join('\n\n'));
})().catch(e => { console.error(e); process.exit(1); });
