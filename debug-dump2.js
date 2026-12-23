const fs = require('fs');
const out = [];
(async () => {
  const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  for (const url of [
    'https://www.youtube.com/s/player/e03ac44d/player_ias.vflset/en_US/base.js',
    'https://www.youtube.com/s/player/e03ac44d/player_ias_tcl.vflset/en_US/base.js',
    'https://www.youtube.com/s/player/e03ac44d/player_es6.vflset/en_US/base.js'
  ]) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': ua } });
      const t = await r.text();
      out.push(url + ' http=' + r.status + ' size=' + t.length + ' hasN=' + t.includes('.get("n")') + ' hasAlr=' + t.includes('"alr","yes"'));
      if (r.status === 200 && url.includes('player_ias.vflset')) fs.writeFileSync('base_ias.js', t);
    } catch (e) { out.push(url + ' ERR ' + e.message); }
  }
  fs.writeFileSync('debug2.txt', out.join('\n'));
  console.log(out.join('\n'));
})();
