const fs = require('fs');
const vm = require('vm');
const code = fs.readFileSync('plugins/ytmusic/plugin.js', 'utf8');
const out = [];
function log(s) { out.push(String(s)); console.log(s); }
async function req(opts) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 25000);
  try {
    const r = await fetch(opts.url, { method: opts.method || 'GET', headers: Object.assign({}, opts.headers || {}), body: opts.body, signal: ctrl.signal, redirect: 'follow' });
    const text = await r.text();
    return { status: r.status, body: text, headers: Object.fromEntries(r.headers.entries()) };
  } finally { clearTimeout(timer); }
}
let saved = {};
const logs = [];
const host = {
  state: saved,
  request: async (opts) => {
    const r = await req(opts);
    const u = String(opts.url || '');
    if (u.indexOf('/youtubei/v1/player') >= 0) {
      let body = {};
      try { body = JSON.parse(opts.body || '{}'); } catch (_) {}
      const cn = body.context && body.context.client && body.context.client.clientName;
      let data = {};
      try { data = JSON.parse(r.body); } catch (_) {}
      const sd = data.streamingData || {};
      const ps = data.playabilityStatus || {};
      const af = (sd.adaptiveFormats || []).filter(f => /^audio\//.test(f.mimeType || ''));
      const urls = af.map(f => { let u=''; try { u = f.url ? new URL(f.url).search : ''; } catch (_) {} return { itag: f.itag, mime: f.mimeType, bitrate: f.bitrate, aq: f.audioQuality, keys: Object.keys(f).filter(k => /url|cipher|sig|n/i.test(k)), urlq: u, hasN: /[?&]n=/.test(u) }; });
      log('PLAYER client=' + cn + ' http=' + r.status + ' ps=' + ps.status + ' reason=' + String(ps.reason || '').slice(0,120) + ' keys=' + Object.keys(sd).join(',') + ' hls=' + !!sd.hlsManifestUrl);
      log('  audioFormats=' + af.length + ' ' + JSON.stringify(urls.slice(0, 4)));
      if (af.length) log('  sample fmt=' + JSON.stringify(af[0]).slice(0, 1400));
    } else if (u.indexOf('/youtubei/v1/search') >= 0) {
      log('SEARCH http=' + r.status + ' bodyLen=' + r.body.length);
    }
    return r;
  },
  log: (m) => { logs.push(String(m)); log('PLOG ' + String(m)); },
  saveState: (s) => { saved = JSON.parse(JSON.stringify(s)); host.state = saved; },
};
const mod = { exports: {} };
const fn = vm.runInThisContext('(function(module, exports, musicHost){' + code + '\n})', { filename: 'plugin.js' });
fn(mod, mod.exports, host);
(async () => {
  try {
    const sr = await mod.exports.dispatch('search.tracks', { q: 'Dame Tu Cosita', limit: 5 });
    const items = (sr && sr.items) || [];
    log('SEARCH_RESULT ' + JSON.stringify(items.map(x => ({ id: x.id, name: x.name, artists: (x.artists||[]).map(a=>a.name) }))));
    if (items.length) {
      try {
        const st = await mod.exports.dispatch('stream.resolve', { ids: [items[0].id], br: 320000 });
        log('STREAM_OK ' + JSON.stringify(st).slice(0, 500));
      } catch (e) { log('STREAM_ERR ' + (e && e.message)); }
    }
  } catch (e) { log('ERR ' + (e && e.stack || e)); }
  log('---PLUGIN LOGS---'); logs.forEach(x => log(x));
  fs.writeFileSync('probe.txt', out.join('\n'));
})();
