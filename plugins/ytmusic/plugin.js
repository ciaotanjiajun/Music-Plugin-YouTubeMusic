/**
 * @id ytmusic
 * @name YouTube Music
 * @version 2026.12.28
 * @author ciaotanjiajun
 * @description YouTube Music 在线源
 * @capabilities search,track,stream,lyric,playlist,playlist.readOnly,playlist.sections,playlist.liked,playlist.created,playlist.collected,like,comment,comment.readonly,recommend,chart,artist,album,user,auth,auth.cookie
 * @updateUrl https://github.com/ciaotanjiajun/Music-Plugin-YouTubeMusic/releases/latest/download/ytmusic.js
 */

// 插件版本号单一来源：头部 @version 与 handshake 返回值均从这里读取。
// 日期型版本 YYYY.MM.DD（普通 GitHub Release）；序号型版本 YYYY.MM.DD.N（GitHub Pre-release）。
const PLUGIN_VERSION = '2026.12.28';
const PROTOCOL_VERSION = 1;
const CAPABILITIES = [
  'search', 'track', 'stream', 'lyric',
  'playlist', 'playlist.readOnly', 'playlist.sections',
  'playlist.liked', 'playlist.created', 'playlist.collected', 'like',
  'comment', 'comment.readonly',
  'recommend', 'chart', 'artist', 'album', 'user',
  'auth', 'auth.cookie',
];
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
  + '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const ORIGIN = 'https://music.youtube.com';
const STATE_LIMIT = 9000;
const SEARCH_PARAMS = {
  songs: 'EgWKAQIIAWoMEA4QChADEAQQCRAF',
  artists: 'EgWKAQIgAWoMEA4QChADEAQQCRAF',
  albums: 'EgWKAQIYAWoMEA4QChADEAQQCRAF',
  playlists: 'Eg-KAQwIABAAGAAgACgBMABqChAEEAMQCRAFEAo%3D',
};
const TYPE_LABELS = {
  song: 1, songs: 1, video: 1, videos: 1, album: 1, albums: 1, single: 1, ep: 1,
  playlist: 1, playlists: 1, artist: 1, artists: 1, channel: 1, podcast: 1,
  episode: 1, upload: 1, music: 1, '歌曲': 1, '单曲': 1, '专辑': 1, '视频': 1,
  '歌单': 1, '艺人': 1, '歌手': 1, '播客': 1,
};

// ---------------- 基础工具 ----------------
function asMap(v) {
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
}
function asList(v) {
  return Array.isArray(v) ? v : [];
}
function toStr(v, def) {
  if (v === undefined || v === null) return def === undefined ? '' : def;
  return String(v);
}
function clean(s) {
  return toStr(s).replace(/^\ufeff/, '').replace(/\s+/g, ' ').trim();
}
function cleanLines(s) {
  return toStr(s).replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').trim();
}
function toInt(v, def) {
  const d = def === undefined ? 0 : def;
  if (typeof v === 'number' && isFinite(v)) return v < 0 ? Math.ceil(v) : Math.floor(v);
  const s = toStr(v).trim();
  if (!s) return d;
  const m = s.match(/-?\d+/);
  if (!m) return d;
  const n = parseInt(m[0], 10);
  return isFinite(n) ? n : d;
}
function msgOf(e) {
  if (!e) return '';
  if (typeof e === 'string') return e;
  return toStr(e.message || e.toString());
}
function shortMsg(e) {
  return clean(msgOf(e)).slice(0, 160);
}
function makeErr(msg, code) {
  const e = new Error(clean(msg) || '未知错误');
  if (code !== undefined) e.code = code;
  return e;
}
function yerr(msg, tag) {
  const e = new Error(clean(msg) || 'YouTube Music 请求失败');
  if (tag) e.ytTag = tag;
  return e;
}
function safeDecode(s) {
  try {
    return decodeURIComponent(String(s).replace(/\+/g, ' '));
  } catch (_) {
    return String(s);
  }
}
function pickUA(url) {
  const u = toStr(url);
  if (/youtube\.com|googleusercontent\.com|ggpht\.com|googlevideo\.com/i.test(u)) return UA;
  return UA;
}
function fixImage(url) {
  let u = clean(toStr(url));
  if (!u) return '';
  if (u.indexOf('//') === 0) u = 'https:' + u;
  else if (/^http:\/\//i.test(u)) u = u.replace(/^http:\/\//i, 'https://');
  // 选择较高的缩略图，避免列表模糊。
  u = u.replace(/=w\d+-h\d+/i, '=w544-h544')
    .replace(/=s\d+(-c)?/i, '=s544$1')
    .split(/[?&]width=\d+/)[0];
  return u;
}
function fixUrl(url) {
  let u = clean(toStr(url));
  if (!u) return '';
  if (u.indexOf('//') === 0) u = 'https:' + u;
  else if (/^http:\/\//i.test(u)) u = u.replace(/^http:\/\//i, 'https://');
  return u;
}
function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}
function hash52(str) {
  // 52-bit 正整数（< 2^53）：高 20 位 + 低 32 位，纯 JS 无依赖。
  let s = toStr(str);
  let h1 = 2166136261;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 16777619) >>> 0;
    h2 = (Math.imul(h2, 31) + c) >>> 0;
  }
  let hi = 0;
  for (let j = 0; j < s.length; j++) {
    hi = (Math.imul(hi, 131) + s.charCodeAt(j)) >>> 0;
  }
  hi = (hi ^ (h1 >>> 12) ^ (h2 >>> 8)) & 0xfffff;
  return hi * 4294967296 + (h2 >>> 0);
}
function utf8Bytes(str) {
  const out = [];
  const s = toStr(str);
  for (let i = 0; i < s.length; i++) {
    let c = s.charCodeAt(i);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) {
      out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      const c2 = s.charCodeAt(++i);
      const cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
      out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else if (c >= 0xdc00 && c <= 0xdfff) {
      out.push(0xef, 0xbf, 0xbd);
    } else {
      out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
  }
  return out;
}
function sha1Hex(str) {
  const bytes = utf8Bytes(str);
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  const hi = Math.floor(bitLen / 4294967296);
  const lo = bitLen >>> 0;
  bytes.push((hi >>> 24) & 0xff, (hi >>> 16) & 0xff, (hi >>> 8) & 0xff, hi & 0xff);
  bytes.push((lo >>> 24) & 0xff, (lo >>> 16) & 0xff, (lo >>> 8) & 0xff, lo & 0xff);
  let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
  const w = new Array(80);
  for (let off = 0; off < bytes.length; off += 64) {
    for (let i = 0; i < 16; i++) {
      const p = off + i * 4;
      w[i] = ((bytes[p] << 24) | (bytes[p + 1] << 16) | (bytes[p + 2] << 8) | bytes[p + 3]) >>> 0;
    }
    for (let i = 16; i < 80; i++) {
      const x = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16];
      w[i] = ((x << 1) | (x >>> 31)) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4;
    for (let i = 0; i < 80; i++) {
      let f, k;
      if (i < 20) { f = (b & c) | ((~b) & d); k = 0x5a827999; }
      else if (i < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
      else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
      else { f = b ^ c ^ d; k = 0xca62c1d6; }
      const t = (((a << 5) | (a >>> 27)) + f + e + k + w[i]) >>> 0;
      e = d; d = c; c = ((b << 30) | (b >>> 2)) >>> 0; b = a; a = t;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
  }
  return [h0, h1, h2, h3, h4].map(function (v) {
    return ('00000000' + v.toString(16)).slice(-8);
  }).join('');
}

// ---------------- 宿主 ----------------
function getHost() {
  return typeof musicHost !== 'undefined' && musicHost ? musicHost : null;
}
function hostLog(msg) {
  try {
    const h = getHost();
    if (h && typeof h.log === 'function') h.log('[ytmusic] ' + String(msg));
  } catch (_) {}
}

let state = { cookie: '', idMap: {}, revMap: {} };
let dirty = false;
function loadState() {
  let saved = {};
  try {
    const h = getHost();
    saved = h && h.state && typeof h.state === 'object' ? h.state : {};
  } catch (_) {
    saved = {};
  }
  const idMap = asMap(saved.idMap);
  const revMap = asMap(saved.revMap);
  state = {
    version: 1,
    cookie: typeof saved.cookie === 'string' ? saved.cookie : '',
    idMap: {},
    revMap: {},
  };
  // 只保留类型安全、可逆的映射，防止旧状态污染。
  for (const k in idMap) {
    if (!Object.prototype.hasOwnProperty.call(idMap, k)) continue;
    const n = toInt(idMap[k], 0);
    if (n > 0 && typeof revMap[String(n)] === 'string') {
      state.idMap[k] = n;
      state.revMap[String(n)] = revMap[String(n)];
    }
  }
}
function saveState() {
  pruneState();
  try {
    const h = getHost();
    if (h && typeof h.saveState === 'function') h.saveState(state);
  } catch (e) {
    hostLog('保存状态失败：' + shortMsg(e));
  }
}
function flushState() {
  if (!dirty) return;
  dirty = false;
  saveState();
}
function pruneState() {
  const keys = Object.keys(state.idMap);
  if (keys.length <= STATE_LIMIT) return;
  const remove = keys.length - STATE_LIMIT;
  for (let i = 0; i < remove; i++) {
    const k = keys[i];
    const n = state.idMap[k];
    delete state.idMap[k];
    delete state.revMap[String(n)];
  }
}
loadState();

// ---------------- 数值 ID 映射 ----------------
function idFor(prefix, rawId) {
  const raw = toStr(rawId).trim();
  if (!raw) return 0;
  const key = prefix + ':' + raw;
  if (state.idMap[key]) return state.idMap[key];
  let n = hash52(key);
  if (n < 1000000) n += 1000000;
  while (state.revMap[String(n)] && state.revMap[String(n)] !== key) {
    n += 1;
    if (n >= 9007199254740000) n = 1000001;
  }
  state.idMap[key] = n;
  state.revMap[String(n)] = key;
  dirty = true;
  return n;
}
function rawFor(id, prefix) {
  const n = toInt(id, 0);
  if (n <= 0) return '';
  const key = state.revMap[String(n)];
  if (!key) return '';
  const idx = key.indexOf(':');
  if (idx <= 0) return '';
  if (prefix && key.slice(0, idx) !== prefix) return '';
  return key.slice(idx + 1);
}
function parseIdList(v) {
  const out = [];
  function push(x) {
    const n = typeof x === 'number' ? Math.floor(x) : toInt(x, 0);
    if (n > 0 && out.indexOf(n) < 0) out.push(n);
  }
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) push(v[i]);
  } else if (v !== undefined && v !== null) {
    push(v);
  }
  return out;
}

// ---------------- 内存缓存 ----------------
const trackCache = {};
const trackOrder = [];
function cacheTrack(raw) {
  if (!raw || !raw.videoId) return null;
  const prev = trackCache[raw.videoId];
  const next = prev ? Object.assign({}, prev, raw) : raw;
  trackCache[raw.videoId] = next;
  if (!prev) {
    trackOrder.push(raw.videoId);
    if (trackOrder.length > 600) {
      const old = trackOrder.shift();
      delete trackCache[old];
    }
  }
  return next;
}
const searchCache = {};
const watchCache = {};
const browseCache = {};
const artistCache = {};
const homepageCache = { ts: 0, value: null };
const chartsCache = { ts: 0, value: null };
const playlistCache = {};
const accountPlaylistMeta = {};
const likedHeaderCache = { ts: 0, value: null };
const likedIdsCache = { ts: 0, ids: null };
let bootCache = null;
let wwwBootCache = null;
function clearSessionCaches() {
  for (const k in searchCache) delete searchCache[k];
  for (const k in watchCache) delete watchCache[k];
  for (const k in browseCache) delete browseCache[k];
  for (const k in artistCache) delete artistCache[k];
  for (const k in playlistCache) delete playlistCache[k];
  for (const k in accountPlaylistMeta) delete accountPlaylistMeta[k];
  likedHeaderCache.ts = 0; likedHeaderCache.value = null;
  likedIdsCache.ts = 0; likedIdsCache.ids = null;
  homepageCache.ts = 0; homepageCache.value = null;
  chartsCache.ts = 0; chartsCache.value = null;
}

// ---------------- 网络与错误文案 ----------------
function isAbortLike(e) {
  const s = msgOf(e);
  return /timeout|timed out|abort/i.test(s);
}
function networkError(e) {
  const s = msgOf(e);
  let hint = '网络异常';
  if (/timeout|timed out/i.test(s)) hint = '连接超时';
  else if (/ENOTFOUND|dns|resolve|host/i.test(s)) hint = '域名解析失败';
  else if (/refused|reset|unreachable|connect/i.test(s)) hint = '连接失败';
  return yerr('当前网络无法访问 YouTube Music（' + hint + '），请检查网络连接后重试', 'network');
}
async function httpRaw(opts) {
  const h = getHost();
  if (!h || typeof h.request !== 'function') {
    throw yerr('宿主未提供网络请求能力，无法访问 YouTube Music', 'host');
  }
  let res;
  try {
    res = await h.request(opts);
  } catch (e) {
    throw networkError(e);
  }
  return asMap(res);
}
function parseJsonSafe(text) {
  if (typeof text !== 'string' || !text) return null;
  try {
    return JSON.parse(text);
  } catch (_) {
    return null;
  }
}
function apiErrorText(body) {
  const j = parseJsonSafe(body);
  if (!j) return '';
  const err = asMap(j.error);
  const msg = clean(err.message || err.status || '');
  return msg.slice(0, 200);
}
function statusError(status, what, body) {
  const detail = apiErrorText(body);
  if (status === 401) {
    return yerr('YouTube Music 需要登录或登录状态已失效，请重新登录账号（HTTP 401）', 'auth');
  }
  if (status === 403) {
    return yerr('YouTube Music 拒绝访问：当前网络或地区可能受限，或该内容无权访问（HTTP 403）', 'forbidden');
  }
  if (status === 429) {
    return yerr('YouTube Music 请求过于频繁，请稍后重试（HTTP 429）', 'rate');
  }
  if (status >= 500) {
    return yerr('YouTube Music 服务暂时不可用，请稍后重试（HTTP ' + status + '）', 'server');
  }
  return yerr('YouTube Music ' + (what || '接口') + '请求失败（HTTP ' + status + '）'
    + (detail ? '：' + detail : ''), 'http');
}

// ---------------- 账号 Cookie / 鉴权 ----------------
function parseCookieMap(raw) {
  const out = {};
  const s = toStr(raw).replace(/^\s*cookie\s*:/i, '');
  const parts = s.split(';');
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i].trim();
    if (!part) continue;
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (!k || /[\r\n]/.test(k + v)) continue;
    out[k] = v;
  }
  return out;
}
function sanitizeCookie(raw) {
  const map = parseCookieMap(raw);
  const keys = Object.keys(map);
  const keep = [];
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const v = map[k];
    // 过滤明显的控制字符与超长 Cookie，避免把非 Cookie 文本当成凭证。
    if (!/^[A-Za-z0-9_.\-]+$/.test(k)) continue;
    if (v.length > 4096 || /[\r\n]/.test(v)) continue;
    keep.push(k + '=' + v);
  }
  return keep.join('; ');
}
function normalizeCookieInput(raw) {
  const s = toStr(raw).replace(/^\s*cookie\s*:\s*/i, '').trim();
  if (!s) return '';
  // 兼容只粘贴 __Secure-3PAPISID 的 Value（登录页支持填写单个 Cookie 值或整串 Cookie）。
  const knownCookie = /(?:^|;)\s*(?:__Secure-3PAPISID|__Secure-1PAPISID|SAPISID|SID|HSID|SSID|APISID|LOGIN_INFO)\s*=/i.test(s);
  const looksLikeNameValue = /^[A-Za-z0-9_.\-]+\s*=/.test(s);
  if (!knownCookie && !looksLikeNameValue && s.indexOf(';') < 0
    && /^[A-Za-z0-9._\-\/+=%]+$/.test(s) && s.length >= 12) {
    return '__Secure-3PAPISID=' + s;
  }
  return s;
}
function cookieHelpText() {
  return 'Cookie 获取步骤：浏览器打开 https://music.youtube.com 并登录 Google 账号 → F12 → Application/应用 → Cookies → https://music.youtube.com → 复制 __Secure-3PAPISID 的 Value，或复制整串 Cookie（必须包含 __Secure-3PAPISID=...）。';
}
function cookieString() {
  const base = sanitizeCookie(state.cookie);
  if (!base) return '';
  if (/(?:^|;\s*)SOCS=/i.test(base)) return base;
  return base + '; SOCS=CAI';
}
function sapisidValue() {
  const map = parseCookieMap(state.cookie);
  return map['__Secure-3PAPISID'] || map['__Secure-1PAPISID'] || map['SAPISID'] || '';
}
function hasCookieCredential() {
  const map = parseCookieMap(state.cookie);
  return !!(map['__Secure-3PAPISID'] || map['__Secure-1PAPISID'] || map['SAPISID']);
}
function authHeaders(origin) {
  const out = {};
  if (!state.cookie) return out;
  out['Cookie'] = cookieString();
  const sid = sapisidValue();
  if (sid) {
    const ts = Math.floor(Date.now() / 1000);
    out['Authorization'] = 'SAPISIDHASH ' + ts + '_' + sha1Hex(ts + ' ' + sid + ' ' + origin);
    out['X-Goog-AuthUser'] = '0';
    out['X-Origin'] = origin;
    out['Origin'] = origin;
  }
  return out;
}

// ---------------- YouTube Music 配置与 Innertube API ----------------
function ytDatestamp() {
  const d = new Date();
  return String(d.getFullYear()) + pad2(d.getMonth() + 1) + pad2(d.getDate());
}
function fallbackClientVersion() {
  return '1.' + ytDatestamp() + '.01.00';
}
function matchFirst(text, re) {
  const m = toStr(text).match(re);
  return m && m[1] ? m[1] : '';
}
function baseWebHeaders(withCookie) {
  const h = {
    'User-Agent': UA,
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
  };
  if (withCookie && state.cookie) h['Cookie'] = cookieString();
  return h;
}
async function getBoot(force) {
  if (!force && bootCache && Date.now() - bootCache.ts < 30 * 60 * 1000) {
    return bootCache;
  }
  const headers = baseWebHeaders(true);
  headers['Accept'] = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';
  const res = await httpRaw({ url: 'https://music.youtube.com/', method: 'GET', headers: headers });
  const status = toInt(res.status, 0);
  if (status < 200 || status >= 400) {
    throw statusError(status, '首页');
  }
  const html = toStr(res.body);
  if (!html) {
    throw yerr('YouTube Music 返回了空页面，可能当前网络或地区无法访问，请稍后重试', 'boot');
  }
  const key = matchFirst(html, /"INNERTUBE_API_KEY"\s*:\s*"([^"]+)"/);
  const version = matchFirst(html, /"INNERTUBE_CLIENT_VERSION"\s*:\s*"([^"]+)"/);
  const visitor = matchFirst(html, /"VISITOR_DATA"\s*:\s*"([^"]+)"/);
  const gl = matchFirst(html, /"GL"\s*:\s*"([A-Z]{2})"/);
  bootCache = {
    key: key,
    clientVersion: version || fallbackClientVersion(),
    visitorData: visitor,
    gl: gl || '',
    ts: Date.now(),
  };
  return bootCache;
}
function buildContext(cfg, mobile) {
  const client = {
    clientName: mobile ? 'ANDROID_MUSIC' : 'WEB_REMIX',
    clientVersion: mobile ? '7.21.50' : cfg.clientVersion,
    hl: 'zh-CN',
  };
  if (cfg.gl) client.gl = cfg.gl;
  if (cfg.visitorData) client.visitorData = cfg.visitorData;
  return {
    client: client,
    user: { lockedSafetyMode: false },
    request: { useSsl: true },
  };
}
async function ytApi(endpoint, body, opts) {
  const o = asMap(opts);
  const cfg = await getBoot(o.forceBoot === true);
  const mobile = o.mobile === true;
  let url = ORIGIN + '/youtubei/v1/' + endpoint
    + '?prettyPrint=false&alt=json';
  if (cfg.key) url += '&key=' + encodeURIComponent(cfg.key);
  const headers = {
    'User-Agent': UA,
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'Origin': ORIGIN,
    'Referer': ORIGIN + '/',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
  };
  if (!mobile) {
    headers['X-YouTube-Client-Name'] = '67';
    headers['X-YouTube-Client-Version'] = cfg.clientVersion;
  }
  if (cfg.visitorData) headers['X-Goog-Visitor-Id'] = cfg.visitorData;
  if (!o.noAuth && state.cookie) {
    const ah = authHeaders(ORIGIN);
    for (const k in ah) headers[k] = ah[k];
  }
  const payload = Object.assign({}, asMap(body), { context: buildContext(cfg, mobile) });
  if (mobile) payload.context.client.clientVersion = '7.21.50';
  const res = await httpRaw({
    url: url,
    method: 'POST',
    headers: headers,
    body: JSON.stringify(payload),
  });
  const status = toInt(res.status, 0);
  const text = toStr(res.body);
  if (status < 200 || status >= 300) {
    const err = statusError(status, endpoint, text);
    if (status === 401) err.authInvalid = true;
    throw err;
  }
  const data = parseJsonSafe(text);
  if (!data || typeof data !== 'object') {
    throw yerr('YouTube Music 返回了无法解析的数据，请稍后重试', 'parse');
  }
  // 有些接口以 HTTP 200 + error 返回鉴权/权限错误。
  if (data.error && !data.contents && !data.continuationContents) {
    const e = asMap(data.error);
    const st = toStr(e.status).toUpperCase();
    const code = toInt(e.code, 0);
    if (st === 'UNAUTHENTICATED' || code === 401) {
      const err = yerr('YouTube Music 需要登录或登录状态已失效，请重新登录账号', 'auth');
      err.authInvalid = true;
      throw err;
    }
    if (st === 'PERMISSION_DENIED' || code === 403) {
      throw yerr('YouTube Music 拒绝访问：当前地区可能受限或没有权限查看该内容', 'forbidden');
    }
    throw yerr('YouTube Music 接口返回错误：' + clean(e.message || st || ('HTTP ' + code)), 'api');
  }
  return data;
}

// 播放接口备用客户端：当主 WEB_REMIX 接口被要求人机验证（云出口/非常用网络）时，
// 依次使用 YouTube Music 移动客户端与 YouTube 公开 Innertube TV/visionOS 客户端回退。
// 不携带内置凭证，不绕过付费、DRM 或地区限制。
const WWW_ORIGIN = 'https://www.youtube.com';
const VISIONOS_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const TV_SAMSUNG_UA = 'Mozilla/5.0 (SMART-TV; Linux; Tizen 2.4.0) AppleWebKit/538.1 (KHTML, like Gecko) Version/2.4.0 TV Safari/538.1';
const ANDROID_MUSIC_UA = 'com.google.android.apps.youtube.music/7.21.50 (Linux; U; Android 11) gzip';
function altPlayerProfile(name) {
  if (name === 'android_music') {
    return {
      name: 'android_music',
      origin: ORIGIN,
      clientNameHeader: '61',
      clientVersionHeader: '7.21.50',
      ua: ANDROID_MUSIC_UA,
      client: {
        clientName: 'ANDROID_MUSIC',
        clientVersion: '7.21.50',
        androidSdkVersion: 30,
        osName: 'Android',
        osVersion: '11',
      },
    };
  }
  if (name === 'visionos') {
    return {
      name: 'visionos',
      origin: WWW_ORIGIN,
      clientNameHeader: '101',
      clientVersionHeader: '1.02',
      ua: VISIONOS_UA,
      client: {
        clientName: 'VISIONOS',
        clientVersion: '1.02',
        deviceMake: 'Apple',
        deviceModel: 'RealityDevice17,1',
        osName: 'visionOS',
        osVersion: '26.5.23O471',
      },
    };
  }
  if (name === 'tv_samsung') {
    return {
      name: 'tv_samsung',
      origin: WWW_ORIGIN,
      clientNameHeader: '7',
      clientVersionHeader: '5.20260707',
      ua: TV_SAMSUNG_UA,
      client: {
        clientName: 'TVHTML5',
        clientVersion: '5.20260707',
        deviceMake: 'Samsung',
        deviceModel: 'UKS9800',
        osName: 'Tizen',
        osVersion: '2.4.0',
      },
    };
  }
  return null;
}
async function getWwwBoot(profile) {
  if (wwwBootCache && wwwBootCache.profile === profile.name && Date.now() - wwwBootCache.ts < 30 * 60 * 1000) {
    return wwwBootCache;
  }
  try {
    const res = await httpRaw({
      url: WWW_ORIGIN + '/',
      method: 'GET',
      headers: {
        'User-Agent': profile.ua,
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        'Cookie': 'SOCS=CAI',
      },
    });
    const status = toInt(res.status, 0);
    const html = toStr(res.body);
    if (status >= 200 && status < 400 && html) {
      const key = matchFirst(html, /"INNERTUBE_API_KEY"\s*:\s*"([^"]+)"/);
      const visitor = matchFirst(html, /"VISITOR_DATA"\s*:\s*"([^"]+)"/);
      const gl = matchFirst(html, /"GL"\s*:\s*"([A-Z]{2})"/);
      if (key) {
        wwwBootCache = {
          key: key,
          visitorData: visitor,
          gl: gl || '',
          profile: profile.name,
          ts: Date.now(),
        };
        return wwwBootCache;
      }
    }
  } catch (e) {
    hostLog('备用播放客户端配置获取失败：' + shortMsg(e));
  }
  return null;
}
async function ytAltPlayer(profileName, body) {
  const profile = altPlayerProfile(profileName);
  if (!profile) throw yerr('未知播放客户端配置', 'internal');
  const musicCfg = await getBoot(false);
  let boot = { key: musicCfg.key, visitorData: musicCfg.visitorData, gl: musicCfg.gl };
  if (profile.origin !== ORIGIN) {
    boot = (await getWwwBoot(profile)) || boot;
  }
  let url = profile.origin + '/youtubei/v1/player?prettyPrint=false&alt=json';
  if (boot.key) url += '&key=' + encodeURIComponent(boot.key);
  const headers = {
    'User-Agent': profile.ua,
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'Origin': profile.origin,
    'Referer': profile.origin + '/',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
    'X-YouTube-Client-Name': profile.clientNameHeader,
    'X-YouTube-Client-Version': profile.clientVersionHeader,
  };
  if (boot.visitorData) headers['X-Goog-Visitor-Id'] = boot.visitorData;
  if (state.cookie) {
    const ah = authHeaders(profile.origin);
    for (const k in ah) headers[k] = ah[k];
  } else if (profile.origin !== ORIGIN) {
    headers['Cookie'] = 'SOCS=CAI';
  }
  const client = Object.assign({ hl: 'zh-CN', timeZone: 'UTC', utcOffsetMinutes: 0 }, profile.client);
  if (!client.userAgent) client.userAgent = profile.ua;
  if (boot.gl) client.gl = boot.gl;
  if (boot.visitorData) client.visitorData = boot.visitorData;
  const context = {
    client: client,
    user: { lockedSafetyMode: false },
    request: { useSsl: true },
  };
  const payload = Object.assign({}, asMap(body), { context: context });
  const res = await httpRaw({
    url: url,
    method: 'POST',
    headers: headers,
    body: JSON.stringify(payload),
  });
  const status = toInt(res.status, 0);
  const text = toStr(res.body);
  if (status < 200 || status >= 300) {
    const err = statusError(status, 'player', text);
    if (status === 401) err.authInvalid = true;
    throw err;
  }
  const data = parseJsonSafe(text);
  if (!data || typeof data !== 'object') {
    throw yerr('YouTube Music 返回了无法解析的数据，请稍后重试', 'parse');
  }
  return data;
}
function playerStatusOf(res) {
  return toStr(asMap(asMap(res).playabilityStatus).status).toUpperCase();
}
function playerResponseOk(res) {
  return playerStatusOf(res) === 'OK';
}
function playerReasonOf(res) {
  return toStr(asMap(asMap(res).playabilityStatus).reason || '');
}
function playerHasAudioStream(res) {
  if (!res || typeof res !== 'object') return false;
  const sd = asMap(res.streamingData);
  if (fixUrl(sd.hlsManifestUrl || '')) return true;
  const lists = [asList(sd.formats), asList(sd.adaptiveFormats)];
  for (let li = 0; li < lists.length; li++) {
    const list = lists[li];
    for (let i = 0; i < list.length; i++) {
      const f = asMap(list[i]);
      if (!/^audio\//i.test(toStr(f.mimeType || ''))) continue;
      if (asList(f.drmFamilies).length) continue;
      if (extractFormatUrl(f)) return true;
    }
  }
  return false;
}
function playerResponseUsable(res) {
  // 只有 playabilityStatus=OK 不够：必须真的返回音频格式或 HLS 音频清单。
  return playerResponseOk(res) && playerHasAudioStream(res);
}
function playerClientMeta(profileName) {
  if (profileName === 'web_music') return { profile: 'web_music', clientName: 'WEB_REMIX' };
  const p = altPlayerProfile(profileName);
  return { profile: profileName, clientName: p ? p.client.clientName : 'UNKNOWN' };
}
function playerDiagnostic(res, profileName) {
  const meta = playerClientMeta(profileName);
  const sd = asMap(res && res.streamingData);
  const status = playerStatusOf(res);
  const reason = clean(playerReasonOf(res)).slice(0, 180);
  const hls = fixUrl(sd.hlsManifestUrl || '');
  const collected = collectAudioFormats(sd);
  const audioCount = collected.formats.length;
  const hasAudio = audioCount > 0 || !!hls;
  let failReason = '';
  if (!res || typeof res !== 'object') failReason = '接口未返回播放数据';
  else if (status !== 'OK') failReason = reason || ('playabilityStatus=' + (status || 'UNKNOWN'));
  else if (!hasAudio) failReason = collected.sawDrm ? '仅有 DRM 音频格式' : 'streamingData 无音频格式且无 hlsManifestUrl';
  else if (reason) failReason = reason;
  return {
    client: meta.profile,
    clientName: meta.clientName,
    status: status || 'NONE',
    reason: failReason,
    audioCount: audioCount,
    hasHls: !!hls,
    hasAudio: hasAudio,
    sawDrm: collected.sawDrm,
  };
}
function formatPlayerDiagnostic(d) {
  return 'client=' + d.client + '/' + d.clientName
    + ' playabilityStatus=' + (d.status || 'NONE')
    + ' audioFormats=' + (d.audioCount || 0)
    + ' hls=' + (d.hasHls ? '1' : '0')
    + ' hasAudio=' + (d.hasAudio ? '1' : '0')
    + (d.reason ? ' reason=' + d.reason : '');
}
function formatPlayerDiagnostics(diags) {
  const out = [];
  for (let i = 0; i < diags.length; i++) {
    const d = diags[i];
    out.push((d.client || 'unknown') + (d.clientName ? '/' + d.clientName : '') + ' ' + (d.status || 'ERR')
      + ' audio=' + (d.audioCount || 0) + ' hls=' + (d.hasHls ? '1' : '0')
      + (d.reason ? '（' + clean(d.reason).slice(0, 80) + '）' : ''));
  }
  return out.join('；');
}

// ---------------- JSON 路径与文本提取 ----------------
function dig(obj, path) {
  let cur = obj;
  for (let i = 0; i < path.length; i++) {
    if (cur === null || cur === undefined) return null;
    const key = path[i];
    if (typeof key === 'number') {
      if (!Array.isArray(cur)) return null;
      cur = cur[key];
    } else {
      if (typeof cur !== 'object') return null;
      cur = cur[key];
    }
  }
  return cur === undefined ? null : cur;
}
function txt(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) {
    const out = [];
    for (let i = 0; i < v.length; i++) out.push(txt(v[i]));
    return out.join('');
  }
  if (typeof v === 'object') {
    if (typeof v.simpleText === 'string') return v.simpleText;
    if (Array.isArray(v.runs)) {
      const out = [];
      for (let i = 0; i < v.runs.length; i++) {
        const r = v.runs[i];
        if (r && typeof r.text === 'string') out.push(r.text);
        else if (r && typeof r.simpleText === 'string') out.push(r.simpleText);
      }
      return out.join('');
    }
    if (v.text !== undefined) return txt(v.text);
    if (v.content !== undefined) return txt(v.content);
  }
  return '';
}
function runsOf(v) {
  const m = asMap(v);
  if (Array.isArray(m.runs)) return m.runs;
  if (m.text && typeof m.text === 'object' && Array.isArray(m.text.runs)) return m.text.runs;
  return [];
}
function findFirstObject(node, keys, maxDepth) {
  const wanted = {};
  for (let i = 0; i < keys.length; i++) wanted[keys[i]] = true;
  const limit = maxDepth === undefined ? 16 : maxDepth;
  function walk(x, depth) {
    if (!x || typeof x !== 'object' || depth > limit) return null;
    if (Array.isArray(x)) {
      for (let i = 0; i < x.length; i++) {
        const r = walk(x[i], depth + 1);
        if (r) return r;
      }
      return null;
    }
    for (const k in wanted) {
      if (Object.prototype.hasOwnProperty.call(x, k) && x[k] && typeof x[k] === 'object') {
        return x[k];
      }
    }
    for (const k in x) {
      if (!Object.prototype.hasOwnProperty.call(x, k)) continue;
      const v = x[k];
      if (v && typeof v === 'object') {
        const r = walk(v, depth + 1);
        if (r) return r;
      }
    }
    return null;
  }
  return walk(node, 0);
}
function findFirstValueByKey(node, key, maxDepth) {
  const limit = maxDepth === undefined ? 14 : maxDepth;
  function walk(x, depth) {
    if (!x || typeof x !== 'object' || depth > limit) return null;
    if (Array.isArray(x)) {
      for (let i = 0; i < x.length; i++) {
        const r = walk(x[i], depth + 1);
        if (r !== null && r !== undefined) return r;
      }
      return null;
    }
    if (Object.prototype.hasOwnProperty.call(x, key) && x[key] !== undefined && x[key] !== null) {
      return x[key];
    }
    for (const k in x) {
      if (!Object.prototype.hasOwnProperty.call(x, k)) continue;
      const r = walk(x[k], depth + 1);
      if (r !== null && r !== undefined) return r;
    }
    return null;
  }
  return walk(node, 0);
}
function largestThumb(arr) {
  const list = asList(arr);
  let best = '';
  let bestArea = -1;
  for (let i = 0; i < list.length; i++) {
    const t = asMap(list[i]);
    const u = fixImage(t.url);
    if (!u) continue;
    const area = toInt(t.width, 0) * toInt(t.height, 0);
    if (area >= bestArea) {
      bestArea = area;
      best = u;
    }
  }
  return best;
}
function thumbFrom(obj) {
  const o = asMap(obj);
  const paths = [
    ['thumbnail', 'thumbnails'],
    ['thumbnail', 'musicThumbnailRenderer', 'thumbnail', 'thumbnails'],
    ['thumbnail', 'croppedSquareThumbnailRenderer', 'thumbnail', 'thumbnails'],
    ['thumbnailRenderer', 'musicThumbnailRenderer', 'thumbnail', 'thumbnails'],
    ['thumbnailRenderer', 'croppedSquareThumbnailRenderer', 'thumbnail', 'thumbnails'],
    ['foregroundThumbnail', 'musicThumbnailRenderer', 'thumbnail', 'thumbnails'],
    ['avatar', 'thumbnails'],
    ['accountPhoto', 'thumbnails'],
    ['cover', 'thumbnails'],
  ];
  for (let i = 0; i < paths.length; i++) {
    const arr = dig(o, paths[i]);
    const u = largestThumb(arr);
    if (u) return u;
  }
  const direct = largestThumb(o.thumbnails);
  if (direct) return direct;
  const header = findFirstObject(o, ['musicThumbnailRenderer', 'croppedSquareThumbnailRenderer'], 4);
  if (header) return largestThumb(dig(header, ['thumbnail', 'thumbnails']));
  return '';
}
function isSeparatorRun(run) {
  const t = txt(run);
  if (!t) return false;
  if (t.replace(/[•·・|｜/\\\s\-–—]+/g, '') === '') return true;
  return /^\s*[•·・]\s*$/.test(t);
}
function segmentsOf(runs) {
  const segs = [];
  let cur = [];
  const list = asList(runs);
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    if (!r || typeof r !== 'object') continue;
    if (isSeparatorRun(r)) {
      if (cur.length) {
        segs.push(cur);
        cur = [];
      }
      continue;
    }
    cur.push(r);
  }
  if (cur.length) segs.push(cur);
  return segs;
}
function pageTypeOfRun(run) {
  const p = dig(run, ['navigationEndpoint', 'browseEndpoint', 'browseEndpointContextSupportedConfigs',
    'browseEndpointContextMusicConfig', 'pageType']);
  return toStr(p).toUpperCase();
}
function browseIdOfRun(run) {
  return toStr(dig(run, ['navigationEndpoint', 'browseEndpoint', 'browseId']) || '');
}
function watchVideoIdOfRun(run) {
  return toStr(dig(run, ['navigationEndpoint', 'watchEndpoint', 'videoId']) || '');
}
function isArtistRun(run) {
  const pt = pageTypeOfRun(run);
  const bid = browseIdOfRun(run);
  if (pt.indexOf('ARTIST') >= 0 || pt.indexOf('USER_CHANNEL') >= 0) return true;
  return /^(UC|MPLA)/.test(bid) && pt.indexOf('ALBUM') < 0 && pt.indexOf('PLAYLIST') < 0;
}
function isAlbumRun(run) {
  const pt = pageTypeOfRun(run);
  const bid = browseIdOfRun(run);
  return pt.indexOf('ALBUM') >= 0 || /^MPRE/.test(bid);
}
function parseDurationText(s) {
  const t = clean(s).toLowerCase();
  if (!t) return 0;
  let m = t.match(/^(\d{1,3}):(\d{2})(?::(\d{2}))?$/);
  if (m) {
    if (m[3] !== undefined) {
      return (parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseInt(m[3], 10)) * 1000;
    }
    return (parseInt(m[1], 10) * 60 + parseInt(m[2], 10)) * 1000;
  }
  m = t.match(/(\d+)\s*(?:h|小时|hours?|hr)\s*(\d+)?\s*(?:m|min|分钟|minutes?|分)?\s*(\d+)?\s*(?:s|sec|秒|seconds?)?/);
  if (m && (/\d/.test(m[1]) && /(?:h|小时|hour|hr)/.test(t))) {
    return ((parseInt(m[1], 10) * 3600) + (parseInt(m[2] || '0', 10) * 60) + parseInt(m[3] || '0', 10)) * 1000;
  }
  m = t.match(/(\d+)\s*(?:m|min|分钟|minutes?|分)\s*(\d+)?\s*(?:s|sec|秒|seconds?)?/);
  if (m) return (parseInt(m[1], 10) * 60 + parseInt(m[2] || '0', 10)) * 1000;
  m = t.match(/(\d+)\s*(?:s|sec|秒|seconds?)/);
  if (m) return parseInt(m[1], 10) * 1000;
  return 0;
}
function parseCountText(s) {
  const t = clean(s).toLowerCase().replace(/,/g, '');
  if (!t) return 0;
  let m = t.match(/(\d+(?:\.\d+)?)\s*([kmb]|千|万|亿)?/);
  if (!m) return 0;
  let n = parseFloat(m[1]);
  const unit = m[2] || '';
  if (unit === 'k' || unit === '千') n *= 1000;
  else if (unit === 'm' || unit === '万') n *= 1000000;
  else if (unit === '亿') n *= 100000000;
  else if (unit === 'b') n *= 1000000000;
  return Math.floor(n);
}
function isTypeLabel(t) {
  const s = clean(t).toLowerCase();
  if (!s) return true;
  return !!TYPE_LABELS[s] || !!TYPE_LABELS[s.replace(/s$/, '')];
}
function isViewsText(t) {
  const s = clean(t);
  if (!s || s.length > 48 || !/\d/.test(s)) return false;
  if (/(?:^|[^a-z])(?:views?|plays?)(?:$|[^a-z])/i.test(s)) return true;
  return /次观看|次播放|观看次数|播放次数|觀看|播放|回視聴|조회수/.test(s);
}
function parseArtistsFromRuns(runs) {
  const list = asList(runs);
  const out = [];
  const seen = {};
  for (let i = 0; i < list.length; i++) {
    const r = asMap(list[i]);
    if (!Object.keys(r).length) continue;
    const name = clean(txt(r));
    if (!name || isSeparatorRun(r) || isTypeLabel(name) || seen[name]) continue;
    seen[name] = true;
    out.push(name);
  }
  return out;
}
function countFromSubtitle(sub) {
  const runs = runsOf(sub);
  if (runs.length) {
    for (let i = 0; i < runs.length; i++) {
      const t = clean(txt(runs[i]));
      if (!t) continue;
      if (/songs?|tracks?|videos?|首|曲目|曲/i.test(t)) {
        const c = parseCountText(t);
        if (c > 0) return c;
      }
    }
    for (let i = 0; i < runs.length; i++) {
      const t = clean(txt(runs[i]));
      if (/^[\d,.]+\s*(?:songs?|tracks?|首|曲)?$/i.test(t)) {
        const c = parseCountText(t);
        if (c > 0) return c;
      }
    }
  }
  const st = clean(txt(sub));
  if (st) {
    if (/songs?|tracks?|videos?|首|曲目/i.test(st)) return parseCountText(st);
    if (/^\d+$/.test(st)) return parseInt(st, 10);
  }
  return 0;
}
function parseMetaRuns(runs, fallback) {
  const out = { artists: [], albumName: '', albumId: 0, durationMs: 0, year: 0 };
  const segs = segmentsOf(runs);
  const seenArtist = {};
  function addArtist(name, rawId) {
    const n = clean(name);
    if (!n || seenArtist[n] || isTypeLabel(n)) return;
    seenArtist[n] = true;
    out.artists.push({ name: n.slice(0, 200), id: rawId ? idFor('a', rawId) : 0 });
  }
  for (let si = 0; si < segs.length; si++) {
    const seg = segs[si];
    let segText = '';
    let foundArtist = false;
    let foundAlbum = false;
    for (let ri = 0; ri < seg.length; ri++) {
      const r = seg[ri];
      const t = clean(txt(r));
      if (t) segText += (segText ? ' ' : '') + t;
      if (isAlbumRun(r)) {
        const bid = browseIdOfRun(r);
        if (!out.albumName && t) {
          out.albumName = t.slice(0, 300);
          out.albumId = bid ? idFor('b', bid) : 0;
          foundAlbum = true;
        }
      } else if (isArtistRun(r) && t) {
        const bid = browseIdOfRun(r);
        addArtist(t, bid);
        foundArtist = true;
      }
    }
    segText = clean(segText);
    if (!segText) continue;
    if (isViewsText(segText)) continue;
    const dur = parseDurationText(segText);
    if (dur > 0 && /^\s*\d{1,3}:\d{2}(?::\d{2})?\s*$/.test(segText)) {
      out.durationMs = dur;
      continue;
    }
    if (/^(19|20)\d{2}$/.test(segText) && !foundAlbum) {
      out.year = parseInt(segText, 10);
      continue;
    }
    if (isTypeLabel(segText)) continue;
    if (foundArtist || foundAlbum) continue;
    if (!foundArtist && isArtistRun(seg[0])) continue;
    if (!out.artists.length) {
      addArtist(segText, '');
    } else if (!out.albumName) {
      out.albumName = segText.slice(0, 300);
    }
  }
  if (!out.artists.length && fallback && fallback.artist) {
    addArtist(fallback.artist, fallback.artistId || '');
  }
  if (!out.albumName && fallback && fallback.albumName) out.albumName = fallback.albumName;
  if (!out.durationMs && fallback && fallback.durationMs) out.durationMs = fallback.durationMs;
  return out;
}

// ---------------- 渲染器解析 ----------------
function extractThumb(data) {
  return thumbFrom(data);
}
function videoIdFromRenderer(data) {
  const d = asMap(data);
  const paths = [
    ['playlistItemData', 'videoId'],
    ['navigationEndpoint', 'watchEndpoint', 'videoId'],
    ['overlay', 'musicItemThumbnailOverlayRenderer', 'content', 'musicPlayButtonRenderer',
      'playNavigationEndpoint', 'watchEndpoint', 'videoId'],
    ['flexColumns', 0, 'musicResponsiveListItemFlexColumnRenderer', 'text', 'runs', 0,
      'navigationEndpoint', 'watchEndpoint', 'videoId'],
    ['title', 'runs', 0, 'navigationEndpoint', 'watchEndpoint', 'videoId'],
  ];
  for (let i = 0; i < paths.length; i++) {
    const v = dig(d, paths[i]);
    if (typeof v === 'string' && v) return v;
  }
  // playlist 中已下架条目：菜单里的 playlistEditEndpoint.actions[].removedVideoId
  const menu = dig(d, ['menu', 'menuRenderer', 'items']);
  const items = asList(menu);
  const editActionsPaths = [
    ['menuServiceItemRenderer', 'navigationEndpoint', 'playlistEditEndpoint', 'actions'],
    ['menuServiceItemRenderer', 'serviceEndpoint', 'playlistEditEndpoint', 'actions'],
    ['menuNavigationItemRenderer', 'navigationEndpoint', 'playlistEditEndpoint', 'actions'],
    ['menuNavigationItemRenderer', 'serviceEndpoint', 'playlistEditEndpoint', 'actions'],
  ];
  for (let i = 0; i < items.length; i++) {
    const mi = asMap(items[i]);
    for (let p = 0; p < editActionsPaths.length; p++) {
      const acts = asList(dig(mi, editActionsPaths[p]));
      for (let j = 0; j < acts.length; j++) {
        const rid = toStr(dig(acts[j], ['removedVideoId']) || '');
        if (rid) return rid;
      }
    }
    const rid2 = toStr(dig(mi, ['menuServiceItemRenderer', 'navigationEndpoint', 'playlistEditEndpoint',
      'actions', 0, 'removedVideoId']) || '');
    if (rid2) return rid2;
  }
  return '';
}
function browseIdFromRenderer(data) {
  const d = asMap(data);
  const paths = [
    ['navigationEndpoint', 'browseEndpoint', 'browseId'],
    ['title', 'runs', 0, 'navigationEndpoint', 'browseEndpoint', 'browseId'],
    ['flexColumns', 0, 'musicResponsiveListItemFlexColumnRenderer', 'text', 'runs', 0,
      'navigationEndpoint', 'browseEndpoint', 'browseId'],
    ['menu', 'menuRenderer', 'items', 0, 'menuNavigationItemRenderer', 'navigationEndpoint',
      'browseEndpoint', 'browseId'],
  ];
  for (let i = 0; i < paths.length; i++) {
    const v = dig(d, paths[i]);
    if (typeof v === 'string' && v) return v;
  }
  return '';
}
function pageTypeFromRenderer(data) {
  const d = asMap(data);
  const paths = [
    ['navigationEndpoint', 'browseEndpoint', 'browseEndpointContextSupportedConfigs',
      'browseEndpointContextMusicConfig', 'pageType'],
    ['title', 'runs', 0, 'navigationEndpoint', 'browseEndpoint',
      'browseEndpointContextSupportedConfigs', 'browseEndpointContextMusicConfig', 'pageType'],
    ['flexColumns', 0, 'musicResponsiveListItemFlexColumnRenderer', 'text', 'runs', 0,
      'navigationEndpoint', 'browseEndpoint', 'browseEndpointContextSupportedConfigs',
      'browseEndpointContextMusicConfig', 'pageType'],
  ];
  for (let i = 0; i < paths.length; i++) {
    const v = dig(d, paths[i]);
    if (typeof v === 'string' && v) return v.toUpperCase();
  }
  return '';
}
function playlistIdFromRenderer(data) {
  const d = asMap(data);
  const bid = browseIdFromRenderer(d);
  if (/^VL(PL|OLAK|RDCL|LA|LM)/.test(bid)) return bid.slice(2);
  if (/^PL/.test(bid)) return bid;
  const paths = [
    ['navigationEndpoint', 'watchPlaylistEndpoint', 'playlistId'],
    ['title', 'runs', 0, 'navigationEndpoint', 'watchPlaylistEndpoint', 'playlistId'],
    ['overlay', 'musicItemThumbnailOverlayRenderer', 'content', 'musicPlayButtonRenderer',
      'playNavigationEndpoint', 'watchPlaylistEndpoint', 'playlistId'],
    ['overlay', 'musicItemThumbnailOverlayRenderer', 'content', 'musicPlayButtonRenderer',
      'playNavigationEndpoint', 'watchEndpoint', 'playlistId'],
  ];
  for (let i = 0; i < paths.length; i++) {
    const v = dig(d, paths[i]);
    if (typeof v === 'string' && v) return v;
  }
  const items = asList(dig(d, ['menu', 'menuRenderer', 'items']));
  for (let i = 0; i < items.length; i++) {
    const mi = asMap(items[i]);
    const navs = [
      ['menuNavigationItemRenderer', 'navigationEndpoint', 'watchPlaylistEndpoint', 'playlistId'],
      ['menuServiceItemRenderer', 'navigationEndpoint', 'watchPlaylistEndpoint', 'playlistId'],
      ['menuNavigationItemRenderer', 'navigationEndpoint', 'watchEndpoint', 'playlistId'],
      ['menuServiceItemRenderer', 'navigationEndpoint', 'watchEndpoint', 'playlistId'],
    ];
    for (let j = 0; j < navs.length; j++) {
      const v = dig(mi, navs[j]);
      if (typeof v === 'string' && v) return v;
    }
  }
  return '';
}
function titleOfRenderer(data) {
  const d = asMap(data);
  return clean(txt(d.title) || txt(d.titleText) || '');
}
function parseFlexTextAndRuns(data) {
  const d = asMap(data);
  const cols = asList(d.flexColumns);
  let title = '';
  const metaRuns = [];
  for (let ci = 0; ci < cols.length; ci++) {
    const col = asMap(cols[ci]);
    const c = asMap(col.musicResponsiveListItemFlexColumnRenderer);
    const textObj = asMap(c.text);
    if (ci === 0) {
      title = clean(txt(textObj));
      continue;
    }
    const runs = asList(textObj.runs);
    if (!runs.length && textObj.simpleText) {
      metaRuns.push({ text: textObj.simpleText });
    } else {
      for (let ri = 0; ri < runs.length; ri++) metaRuns.push(runs[ri]);
      if (runs.length) metaRuns.push({ text: ' • ' });
    }
  }
  return { title: title, metaRuns: metaRuns };
}
function isExplicitRenderer(data) {
  const badges = asList(asMap(data).badges);
  for (let i = 0; i < badges.length; i++) {
    const b = asMap(badges[i]);
    const label = txt(dig(b, ['musicInlineBadgeRenderer', 'accessibilityData', 'accessibilityData', 'label']));
    const icon = toStr(dig(b, ['musicInlineBadgeRenderer', 'icon', 'iconType']) || '');
    if (/explicit/i.test(label) || /MUSIC_EXPLICIT_BADGE/i.test(icon)) return true;
  }
  return false;
}
function rawTrackFromMRLIR(data, fallback) {
  const d = asMap(data);
  const fb = asMap(fallback);
  const videoId = videoIdFromRenderer(d);
  if (!videoId) return null;
  const ft = parseFlexTextAndRuns(d);
  let title = ft.title;
  if (!title) title = clean(txt(d.title));
  if (!title) title = '未知歌曲';
  const meta = parseMetaRuns(ft.metaRuns, fb);
  let durationMs = meta.durationMs;
  if (!durationMs) {
    const fixed = asList(d.fixedColumns);
    for (let i = 0; i < fixed.length; i++) {
      const ftxt = clean(txt(dig(fixed[i], ['musicResponsiveListItemFixedColumnRenderer', 'text'])));
      const dm = parseDurationText(ftxt);
      if (dm > 0) { durationMs = dm; break; }
    }
  }
  if (!durationMs && d.lengthText) durationMs = parseDurationText(txt(d.lengthText));
  const raw = {
    videoId: videoId,
    name: title.slice(0, 300),
    artists: meta.artists,
    albumId: meta.albumId || fb.albumId || 0,
    albumName: meta.albumName || fb.albumName || '',
    coverUrl: extractThumb(d) || fb.coverUrl || '',
    durationMs: durationMs || fb.durationMs || 0,
  };
  if (isExplicitRenderer(d)) raw.explicit = true;
  return cacheTrack(raw);
}
function rawAlbumFromMRLIR(data) {
  const d = asMap(data);
  const bid = browseIdFromRenderer(d);
  if (!bid || !/^MPRE/.test(bid)) return null;
  const ft = parseFlexTextAndRuns(d);
  const meta = parseMetaRuns(ft.metaRuns, {});
  const artistName = meta.artists.map(function (a) { return a.name; }).join(' / ');
  return {
    browseId: bid,
    name: (ft.title || '未知专辑').slice(0, 300),
    artistName: artistName || meta.albumName || '未知艺人',
    coverUrl: extractThumb(d),
    year: meta.year || 0,
  };
}
function normalizeArtistChannelId(raw) {
  let id = clean(toStr(raw));
  if (id.indexOf('MPLA') === 0) id = id.slice(4);
  return id;
}
function rawArtistFromMRLIR(data, fallbackName) {
  const d = asMap(data);
  let bid = browseIdFromRenderer(d);
  if (!bid) {
    // 歌手条目有时只在标题 run 上带 browseEndpoint；再尝试 subtitle 里的 channel。
    const ft = parseFlexTextAndRuns(d);
    const runs = asList(d.title && d.title.runs);
    for (let i = 0; i < runs.length; i++) {
      const b = browseIdOfRun(runs[i]);
      if (/^(UC|MPLA)/.test(b)) { bid = b; break; }
    }
    if (!bid) {
      for (let i = 0; i < ft.metaRuns.length; i++) {
        const b = browseIdOfRun(ft.metaRuns[i]);
        if (/^(UC|MPLA)/.test(b)) { bid = b; break; }
      }
    }
  }
  const channelId = normalizeArtistChannelId(bid);
  const ft = parseFlexTextAndRuns(d);
  const name = clean(ft.title || titleOfRenderer(d) || fallbackName || '');
  if (!name || !/^UC/.test(channelId)) return null;
  return {
    channelId: channelId,
    name: name.slice(0, 200),
    avatarUrl: extractThumb(d),
  };
}
function rawPlaylistFromMRLIR(data) {
  const d = asMap(data);
  const pid = playlistIdFromRenderer(d);
  if (!pid) return null;
  const ft = parseFlexTextAndRuns(d);
  const meta = parseMetaRuns(ft.metaRuns, {});
  let creator = '';
  if (meta.artists.length) creator = meta.artists.map(function (a) { return a.name; }).join(' / ');
  if (!creator) {
    const segs = segmentsOf(ft.metaRuns);
    for (let i = 0; i < segs.length; i++) {
      const s = clean(segs[i].map(function (r) { return txt(r); }).join(' '));
      if (!s || isTypeLabel(s)) continue;
      if (/^\d[\d,.\s]*(?:songs?|tracks?|videos?|首|曲)/i.test(s)) continue;
      creator = s;
      break;
    }
  }
  let trackCount = 0;
  const segsAll = segmentsOf(ft.metaRuns);
  for (let i = 0; i < segsAll.length; i++) {
    const s = clean(segsAll[i].map(function (r) { return txt(r); }).join(' '));
    if (/\b(?:songs?|tracks?|videos?)\b|首|曲目/i.test(s)) {
      const c = parseCountText(s);
      if (c > 0) { trackCount = c; break; }
    }
  }
  return {
    rawPlaylistId: pid,
    name: (ft.title || '未知歌单').slice(0, 300),
    coverUrl: extractThumb(d),
    creatorName: (creator || meta.albumName || 'YouTube Music').slice(0, 200),
    trackCount: trackCount,
  };
}
function rawTrackFromTwoRow(data, fallback) {
  const d = asMap(data);
  const fb = asMap(fallback);
  const title = titleOfRenderer(d);
  if (!title) return null;
  const navVideo = toStr(dig(d, ['navigationEndpoint', 'watchEndpoint', 'videoId']) || '');
  const titleVideo = toStr(dig(d, ['title', 'runs', 0, 'navigationEndpoint', 'watchEndpoint', 'videoId']) || '');
  const videoId = navVideo || titleVideo;
  if (!videoId) return null;
  const subRuns = asList(dig(d, ['subtitle', 'runs']));
  const meta = parseMetaRuns(subRuns, fb);
  const raw = {
    videoId: videoId,
    name: title.slice(0, 300),
    artists: meta.artists,
    albumId: meta.albumId || fb.albumId || 0,
    albumName: meta.albumName || fb.albumName || '',
    coverUrl: extractThumb(d) || fb.coverUrl || '',
    durationMs: meta.durationMs || parseDurationText(txt(dig(d, ['subtitle', 'runs']))) || fb.durationMs || 0,
  };
  return cacheTrack(raw);
}
function rawPlaylistFromTwoRow(data) {
  const d = asMap(data);
  const pid = playlistIdFromRenderer(d);
  if (!pid) return null;
  const title = titleOfRenderer(d);
  const subRuns = asList(dig(d, ['subtitle', 'runs']));
  const segs = segmentsOf(subRuns);
  let creator = '';
  let trackCount = 0;
  for (let i = 0; i < segs.length; i++) {
    const s = clean(segs[i].map(function (r) { return txt(r); }).join(' '));
    if (!s || isTypeLabel(s)) continue;
    if (/\b(?:songs?|tracks?|videos?)\b|首|曲目/i.test(s)) {
      if (!trackCount) trackCount = parseCountText(s);
      continue;
    }
    if (!creator && !/^\d/.test(s)) creator = s;
  }
  const firstLine = clean(txt(dig(d, ['subtitle', 'runs', 0])) || '');
  if (!creator && firstLine && !isTypeLabel(firstLine)) creator = firstLine;
  return {
    rawPlaylistId: pid,
    name: (title || '未知歌单').slice(0, 300),
    coverUrl: extractThumb(d),
    creatorName: (creator || 'YouTube Music').slice(0, 200),
    trackCount: trackCount,
  };
}
function rawAlbumFromTwoRow(data) {
  const d = asMap(data);
  const bid = browseIdFromRenderer(d);
  if (!bid || !/^MPRE/.test(bid)) return null;
  const title = titleOfRenderer(d);
  const meta = parseMetaRuns(asList(dig(d, ['subtitle', 'runs'])), {});
  let artistName = meta.artists.map(function (a) { return a.name; }).join(' / ');
  if (!artistName) {
    const segs = segmentsOf(asList(dig(d, ['subtitle', 'runs'])));
    for (let i = 0; i < segs.length; i++) {
      const s = clean(segs[i].map(function (r) { return txt(r); }).join(' '));
      if (s && !isTypeLabel(s) && !/^(19|20)\d{2}$/.test(s)) { artistName = s; break; }
    }
  }
  return {
    browseId: bid,
    name: (title || '未知专辑').slice(0, 300),
    artistName: artistName || '未知艺人',
    coverUrl: extractThumb(d),
    year: meta.year || 0,
  };
}
function rawArtistFromTwoRow(data) {
  const d = asMap(data);
  const bid = browseIdFromRenderer(d);
  if (!bid || !/^(UC|MPLA)/.test(bid)) return null;
  const name = titleOfRenderer(d);
  if (!name) return null;
  const channelId = normalizeArtistChannelId(bid);
  if (!/^UC/.test(channelId)) return null;
  return {
    channelId: channelId,
    name: name.slice(0, 200),
    avatarUrl: extractThumb(d),
  };
}

// ---------------- DTO 映射 ----------------
function dtoTrack(raw) {
  const r = asMap(raw);
  if (!r.videoId) return null;
  const cached = cacheTrack(r);
  if (!cached) return null;
  const artists = [];
  const list = asList(cached.artists);
  for (let i = 0; i < list.length; i++) {
    const a = asMap(list[i]);
    const name = clean(a.name);
    if (!name) continue;
    artists.push({ id: toInt(a.id, 0), name: name });
  }
  if (!artists.length) {
    artists.push({ id: 0, name: '未知艺人' });
  }
  return {
    id: idFor('v', cached.videoId),
    name: clean(cached.name || '未知歌曲'),
    artists: artists,
    albumId: toInt(cached.albumId, 0),
    albumName: clean(cached.albumName || ''),
    coverUrl: fixImage(cached.coverUrl || ''),
    durationMs: toInt(cached.durationMs, 0),
  };
}
function dtoTracks(rawList) {
  const out = [];
  const seen = {};
  const list = asList(rawList);
  for (let i = 0; i < list.length; i++) {
    const raw = list[i];
    if (!raw || !raw.videoId || seen[raw.videoId]) continue;
    seen[raw.videoId] = true;
    const d = dtoTrack(raw);
    if (d) out.push(d);
  }
  return out;
}
function dtoArtist(raw) {
  const r = asMap(raw);
  if (!r.channelId) return null;
  return {
    id: idFor('a', r.channelId),
    name: clean(r.name || '未知艺人'),
    avatarUrl: fixImage(r.avatarUrl || ''),
    briefDesc: clean(r.briefDesc || ''),
    albumCount: toInt(r.albumCount, 0),
    mvCount: toInt(r.mvCount, 0),
  };
}
function dtoAlbum(raw) {
  const r = asMap(raw);
  if (!r.browseId) return null;
  return {
    id: idFor('b', r.browseId),
    name: clean(r.name || '未知专辑'),
    coverUrl: fixImage(r.coverUrl || ''),
    artistName: clean(r.artistName || '未知艺人'),
    publishTimeMs: toInt(r.publishTimeMs, 0),
  };
}
function normalizePlaylistKind(kind) {
  const k = clean(toStr(kind));
  if (k === 'liked' || k === 'created' || k === 'collected' || k === 'systemDefault' || k === 'other') return k;
  return 'other';
}
function dtoPlaylist(raw) {
  const r = asMap(raw);
  if (!r.rawPlaylistId) return null;
  const kind = normalizePlaylistKind(r.kind || (r.rawPlaylistId === 'LM' ? 'liked' : 'other'));
  const subscribed = r.subscribed !== undefined ? r.subscribed === true : kind === 'collected';
  return {
    id: idFor('p', r.rawPlaylistId),
    name: clean(r.name || '未知歌单'),
    coverUrl: fixImage(r.coverUrl || ''),
    trackCount: toInt(r.trackCount, 0),
    creatorName: clean(r.creatorName || 'YouTube Music'),
    subscribed: subscribed,
    kind: kind,
  };
}

// ---------------- 连续列表 / 通用 shelf 解析 ----------------
const SHELF_KEYS = {
  musicCarouselShelfRenderer: 1,
  musicImmersiveCarouselShelfRenderer: 1,
  musicShelfRenderer: 1,
  musicPlaylistShelfRenderer: 1,
  gridRenderer: 1,
};
function walkShelves(node, cb, depth) {
  const d = depth === undefined ? 0 : depth;
  if (!node || typeof node !== 'object' || d > 24) return;
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) walkShelves(node[i], cb, d + 1);
    return;
  }
  let handledShelf = false;
  for (const k in SHELF_KEYS) {
    if (Object.prototype.hasOwnProperty.call(node, k) && node[k] && typeof node[k] === 'object') {
      cb(k, node[k]);
      handledShelf = true;
    }
  }
  if (handledShelf) {
    // shelf 内容已交给 cb 解析；仍继续遍历其他兄弟字段以覆盖并列区块。
  }
  for (const k in node) {
    if (!Object.prototype.hasOwnProperty.call(node, k)) continue;
    if (SHELF_KEYS[k]) continue;
    const v = node[k];
    if (v && typeof v === 'object') walkShelves(v, cb, d + 1);
  }
}
function shelfTitle(kind, shelf) {
  const s = asMap(shelf);
  if (kind === 'musicShelfRenderer') return clean(txt(s.title));
  if (kind === 'gridRenderer') return clean(txt(dig(s, ['header', 'gridHeaderRenderer', 'title'])));
  if (kind === 'musicImmersiveCarouselShelfRenderer') {
    return clean(txt(dig(s, ['header', 'musicImmersiveCarouselShelfBasicHeaderRenderer', 'title']))
      || txt(dig(s, ['header', 'musicCarouselShelfBasicHeaderRenderer', 'title'])));
  }
  return clean(txt(dig(s, ['header', 'musicCarouselShelfBasicHeaderRenderer', 'title'])));
}
function shelfContents(kind, shelf) {
  const s = asMap(shelf);
  if (kind === 'gridRenderer') return asList(s.items);
  return asList(s.contents);
}
function rawTrackFromTwoRowItem(data, fallback) {
  return rawTrackFromTwoRow(data, fallback);
}
function parseShelf(kind, shelf) {
  const out = { title: shelfTitle(kind, shelf), tracks: [], albums: [], artists: [], playlists: [] };
  const items = shelfContents(kind, shelf);
  for (let i = 0; i < items.length; i++) {
    const item = asMap(items[i]);
    const mrlir = item.musicResponsiveListItemRenderer;
    if (mrlir) {
      const d = asMap(mrlir);
      const rawTrack = rawTrackFromMRLIR(d, {});
      if (rawTrack) {
        out.tracks.push(rawTrack);
        continue;
      }
      const bid = browseIdFromRenderer(d);
      const pt = pageTypeFromRenderer(d);
      if (/^MPRE/.test(bid) || pt.indexOf('ALBUM') >= 0) {
        const alb = rawAlbumFromMRLIR(d);
        if (alb) out.albums.push(alb);
      } else if (/^(UC|MPLA)/.test(bid) || pt.indexOf('ARTIST') >= 0) {
        const art = rawArtistFromMRLIR(d, '');
        if (art) out.artists.push(art);
      } else {
        const pl = rawPlaylistFromMRLIR(d);
        if (pl) out.playlists.push(pl);
      }
      continue;
    }
    const mtrir = item.musicTwoRowItemRenderer;
    if (mtrir) {
      const d = asMap(mtrir);
      const track = rawTrackFromTwoRow(d, {});
      if (track) { out.tracks.push(track); continue; }
      const pl = rawPlaylistFromTwoRow(d);
      if (pl) { out.playlists.push(pl); continue; }
      const alb = rawAlbumFromTwoRow(d);
      if (alb) { out.albums.push(alb); continue; }
      const art = rawArtistFromTwoRow(d);
      if (art) out.artists.push(art);
      continue;
    }
    const gridItems = asList(item.items);
    for (let j = 0; j < gridItems.length; j++) {
      const gi = asMap(gridItems[j]);
      if (gi.musicTwoRowItemRenderer) {
        const d = asMap(gi.musicTwoRowItemRenderer);
        const track = rawTrackFromTwoRow(d, {});
        if (track) out.tracks.push(track);
        else {
          const pl = rawPlaylistFromTwoRow(d);
          if (pl) out.playlists.push(pl);
          else {
            const alb = rawAlbumFromTwoRow(d);
            if (alb) out.albums.push(alb);
            else {
              const art = rawArtistFromTwoRow(d);
              if (art) out.artists.push(art);
            }
          }
        }
      }
    }
  }
  return out;
}
function collectShelfData(response) {
  const shelves = [];
  walkShelves(response, function (kind, shelf) {
    shelves.push({ kind: kind, shelf: shelf, data: parseShelf(kind, shelf) });
  });
  return shelves;
}
function tokenFromNode(node, depth) {
  const d = depth === undefined ? 0 : depth;
  if (!node || typeof node !== 'object' || d > 7) return '';
  if (Array.isArray(node)) {
    for (let i = node.length - 1; i >= 0; i--) {
      const t = tokenFromNode(node[i], d + 1);
      if (t) return t;
    }
    return '';
  }
  const n = asMap(node);
  const direct = toStr(dig(n, ['continuationCommand', 'token']) || '');
  if (direct) return direct;
  const next = toStr(dig(n, ['nextContinuationData', 'continuation']) || '');
  if (next) return next;
  const reload = toStr(dig(n, ['reloadContinuationData', 'continuation']) || '');
  if (reload) return reload;
  const nextRadio = toStr(dig(n, ['nextRadioContinuationData', 'continuation']) || '');
  if (nextRadio) return nextRadio;
  if (n.continuationItemRenderer) {
    const t = tokenFromNode(n.continuationItemRenderer, d + 1);
    if (t) return t;
  }
  if (n.continuationEndpoint) {
    const t = tokenFromNode(n.continuationEndpoint, d + 1);
    if (t) return t;
  }
  if (n.button) {
    const t = tokenFromNode(n.button, d + 1);
    if (t) return t;
  }
  const cmd = n.commandExecutorCommand;
  if (cmd && Array.isArray(cmd.commands)) {
    const t = tokenFromNode(cmd.commands, d + 1);
    if (t) return t;
  }
  const conts = n.continuations;
  if (Array.isArray(conts)) {
    for (let i = 0; i < conts.length; i++) {
      const t = tokenFromNode(conts[i], d + 1);
      if (t) return t;
    }
  }
  return '';
}
function continuationTokenOf(shelf) {
  const s = asMap(shelf);
  const explicit = tokenFromNode(s.continuations || [], 0);
  if (explicit) return explicit;
  const items = shelfContents('musicShelfRenderer', s);
  return tokenFromNode(items, 0);
}
function flattenContinuationItems(items) {
  const out = [];
  const list = asList(items);
  for (let i = 0; i < list.length; i++) {
    const it = asMap(list[i]);
    if (it.musicShelfRenderer) {
      const inner = asList(it.musicShelfRenderer.contents);
      for (let j = 0; j < inner.length; j++) out.push(inner[j]);
    } else if (it.musicPlaylistShelfRenderer) {
      const inner2 = asList(it.musicPlaylistShelfRenderer.contents);
      for (let j = 0; j < inner2.length; j++) out.push(inner2[j]);
    } else if (it.itemSectionRenderer || it.sectionListRenderer) {
      const inner3 = asList(it.itemSectionRenderer && it.itemSectionRenderer.contents
        || it.sectionListRenderer && it.sectionListRenderer.contents);
      const flat = flattenContinuationItems(inner3);
      for (let j = 0; j < flat.length; j++) out.push(flat[j]);
    } else if (it.musicCarouselShelfRenderer) {
      const inner4 = asList(it.musicCarouselShelfRenderer.contents);
      for (let j = 0; j < inner4.length; j++) out.push(inner4[j]);
    } else {
      out.push(it);
    }
  }
  return out;
}
function extractContinuationPayload(res) {
  const r = asMap(res);
  let rawItems = [];
  let token = '';
  const actions = asList(r.onResponseReceivedActions).concat(asList(r.onResponseReceivedEndpoints));
  for (let i = 0; i < actions.length; i++) {
    const a = asMap(actions[i]);
    const add = dig(a, ['appendContinuationItemsAction', 'continuationItems']);
    const reload = dig(a, ['reloadContinuationItemsCommand', 'continuationItems']);
    const append = dig(a, ['appendContinuationItemsCommand', 'continuationItems']);
    if (Array.isArray(add) && add.length) rawItems = add;
    else if (Array.isArray(reload) && reload.length) rawItems = reload;
    else if (Array.isArray(append) && append.length) rawItems = append;
    const t = tokenFromNode(a, 0);
    if (t) token = t;
  }
  if (!rawItems.length) {
    const cc = asMap(r.continuationContents);
    const ckeys = Object.keys(cc);
    for (let i = 0; i < ckeys.length; i++) {
      const c = asMap(cc[ckeys[i]]);
      if (Array.isArray(c.contents) && c.contents.length) {
        rawItems = c.contents;
        if (!token) token = tokenFromNode(c.continuations || [], 0);
        break;
      }
      if (Array.isArray(c.items) && c.items.length) {
        rawItems = c.items;
        if (!token) token = tokenFromNode(c.continuations || [], 0);
        break;
      }
    }
    if (!rawItems.length && cc) {
      const found = findFirstValueByKey(cc, 'contents', 6);
      if (Array.isArray(found)) rawItems = found;
    }
  }
  if (!rawItems.length) {
    const found = findFirstValueByKey(r, 'continuationItems', 8);
    if (Array.isArray(found)) rawItems = found;
  }
  const items = flattenContinuationItems(rawItems);
  if (!token) {
    token = tokenFromNode(items, 0);
    if (!token) token = tokenFromNode(r.continuationContents || {}, 0);
    if (!token) {
      const tFound = findFirstValueByKey(r, 'continuationCommand', 8);
      if (tFound) token = tokenFromNode(tFound, 0);
    }
  }
  return { items: items, token: token };
}
function extractItemsFromContinuationToken(items) {
  let token = tokenFromNode(items, 0);
  return token;
}

// ---------------- 搜索 ----------------
function findSearchShelf(res) {
  const r = asMap(res);
  const tabs = asList(dig(r, ['contents', 'tabbedSearchResultsRenderer', 'tabs']));
  let sections = [];
  if (tabs.length) {
    sections = asList(dig(tabs[0], ['tabRenderer', 'content', 'sectionListRenderer', 'contents']));
  }
  if (!sections.length) {
    const sl = findFirstObject(r, ['sectionListRenderer'], 10);
    if (sl) sections = asList(sl.contents);
  }
  let fallbackItems = [];
  let fallbackToken = '';
  for (let i = 0; i < sections.length; i++) {
    const sec = asMap(sections[i]);
    const ms = asMap(sec.musicShelfRenderer);
    if (ms && Array.isArray(ms.contents) && ms.contents.length) {
      return {
        contents: ms.contents,
        token: continuationTokenOf(ms),
      };
    }
    const isec = asMap(sec.itemSectionRenderer);
    if (isec && Array.isArray(isec.contents) && isec.contents.length) {
      for (let j = 0; j < isec.contents.length; j++) {
        const c = asMap(isec.contents[j]);
        if (c.musicResponsiveListItemRenderer || c.musicTwoRowItemRenderer) {
          fallbackItems.push(c);
        } else if (c.continuationItemRenderer) {
          const t = tokenFromNode(c, 0);
          if (t) fallbackToken = t;
        }
      }
    }
  }
  return { contents: fallbackItems, token: fallbackToken };
}
function searchDtoFromItem(item, filter) {
  const it = asMap(item);
  const mrlir = it.musicResponsiveListItemRenderer;
  const mtrir = it.musicTwoRowItemRenderer;
  if (filter === 'songs') {
    const raw = mrlir ? rawTrackFromMRLIR(mrlir, {}) : (mtrir ? rawTrackFromTwoRow(mtrir, {}) : null);
    const dto = raw ? dtoTrack(raw) : null;
    return dto ? { key: raw.videoId, dto: dto } : null;
  }
  if (filter === 'artists') {
    let raw = null;
    if (mrlir) raw = rawArtistFromMRLIR(mrlir, '');
    else if (mtrir) raw = rawArtistFromTwoRow(mtrir);
    if (!raw) return null;
    return { key: raw.channelId, dto: dtoArtist(raw) };
  }
  if (filter === 'albums') {
    const raw = mrlir ? rawAlbumFromMRLIR(mrlir) : (mtrir ? rawAlbumFromTwoRow(mtrir) : null);
    if (!raw) return null;
    return { key: raw.browseId, dto: dtoAlbum(raw) };
  }
  if (filter === 'playlists') {
    const raw = mrlir ? rawPlaylistFromMRLIR(mrlir) : (mtrir ? rawPlaylistFromTwoRow(mtrir) : null);
    if (!raw) return null;
    return { key: raw.rawPlaylistId, dto: dtoPlaylist(raw) };
  }
  return null;
}
function parseSearchItems(contents, filter, cache) {
  const list = asList(contents);
  for (let i = 0; i < list.length; i++) {
    const it = asMap(list[i]);
    if (it.continuationItemRenderer) continue;
    const res = searchDtoFromItem(it, filter);
    if (!res || !res.dto) continue;
    if (cache.seen[res.key]) continue;
    cache.seen[res.key] = true;
    cache.items.push(res.dto);
  }
}
async function searchPage(filter, keyword, offset, limit) {
  const q = clean(keyword);
  const off = Math.max(0, toInt(offset, 0));
  const lim = Math.max(1, Math.min(50, toInt(limit, 30)));
  if (!q) return { items: [], total: 0, hasMore: false };
  const key = filter + '\n' + q;
  const now = Date.now();
  let cache = searchCache[key];
  if (!cache || now - cache.ts > 3 * 60 * 1000) {
    cache = {
      ts: now,
      items: [],
      seen: {},
      token: '',
      loaded: false,
      exhausted: false,
    };
    searchCache[key] = cache;
  }
  let newPages = 0;
  if (!cache.loaded) {
    const body = { query: q };
    if (SEARCH_PARAMS[filter]) body.params = SEARCH_PARAMS[filter];
    const res = await ytApi('search', body);
    const shelf = findSearchShelf(res);
    parseSearchItems(shelf.contents, filter, cache);
    cache.token = shelf.token || '';
    cache.loaded = true;
    if (!cache.token) cache.exhausted = true;
    newPages++;
  }
  while (!cache.exhausted && cache.token && cache.items.length < off + lim && newPages < 5) {
    const prevToken = cache.token;
    const res2 = await ytApi('search', { continuation: prevToken });
    const payload = extractContinuationPayload(res2);
    const before = cache.items.length;
    parseSearchItems(payload.items, filter, cache);
    cache.token = payload.token && payload.token !== prevToken ? payload.token : '';
    if (!cache.token || cache.items.length === before) cache.exhausted = true;
    newPages++;
  }
  const slice = cache.items.slice(off, off + lim);
  const hasMore = (off + slice.length < cache.items.length)
    || (!cache.exhausted && !!cache.token);
  return {
    items: slice,
    total: off + slice.length,
    hasMore: hasMore,
  };
}
async function searchTracks(keyword, offset, limit) {
  return await searchPage('songs', keyword, offset, limit);
}
async function searchArtists(keyword, offset, limit) {
  return await searchPage('artists', keyword, offset, limit);
}
async function searchAlbums(keyword, offset, limit) {
  return await searchPage('albums', keyword, offset, limit);
}
async function searchPlaylists(keyword, offset, limit) {
  return await searchPage('playlists', keyword, offset, limit);
}

// ---------------- watch next / 曲目详情 ----------------
function parsePlaylistPanelEntry(item) {
  const it = asMap(item);
  let p = it.playlistPanelVideoRenderer;
  if (!p) {
    p = dig(it, ['playlistPanelVideoWrapperRenderer', 'primaryRenderer', 'playlistPanelVideoRenderer']);
  }
  if (!p) {
    const wrapper = asMap(it.playlistPanelVideoWrapperRenderer);
    const renderers = asList(wrapper.primaryRenderer);
    if (renderers.length) p = asMap(renderers[0]).playlistPanelVideoRenderer;
  }
  if (!p) return null;
  const d = asMap(p);
  const videoId = toStr(d.videoId || '');
  if (!videoId) return null;
  const title = clean(txt(d.title) || '未知歌曲');
  const longRuns = asList(dig(d, ['longBylineText', 'runs']));
  const shortRuns = asList(dig(d, ['shortBylineText', 'runs']));
  const meta = parseMetaRuns(longRuns.length ? longRuns : shortRuns, {});
  if (!meta.artists.length && shortRuns.length) {
    const shortText = clean(shortRuns.map(function (r) { return txt(r); }).join(' '));
    const first = shortText.split(' • ')[0];
    if (first) meta.artists.push({ id: 0, name: clean(first) });
  }
  let durationMs = parseDurationText(txt(d.lengthText));
  if (!durationMs) {
    const seconds = parseInt(txt(dig(d, ['lengthSeconds']) || ''), 10);
    if (isFinite(seconds)) durationMs = seconds * 1000;
  }
  return cacheTrack({
    videoId: videoId,
    name: title.slice(0, 300),
    artists: meta.artists,
    albumId: meta.albumId,
    albumName: meta.albumName,
    coverUrl: extractThumb(d),
    durationMs: durationMs,
  });
}
function findLyricsBrowseIdDeep(node, depth) {
  if (depth > 26 || node === null || node === undefined) return '';
  if (typeof node === 'string') {
    return /^MPLYt[0-9A-Za-z_\-]{6,}$/.test(node) ? node : '';
  }
  if (typeof node !== 'object') return '';
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) {
      const found = findLyricsBrowseIdDeep(node[i], depth + 1);
      if (found) return found;
    }
    return '';
  }
  for (const k in node) {
    const found = findLyricsBrowseIdDeep(node[k], depth + 1);
    if (found) return found;
  }
  return '';
}
function extractLyricsBrowseId(res) {
  const wn = findFirstObject(res, ['watchNextTabbedResultsRenderer'], 14);
  const allTabs = asList(asMap(wn).tabs);
  const tabs = [];
  for (let i = 0; i < allTabs.length; i++) {
    const tr = asMap(dig(allTabs[i], ['tabRenderer']));
    if (!Object.keys(tr).length) continue;
    if (Object.prototype.hasOwnProperty.call(tr, 'unselectable')) continue;
    tabs.push(tr);
  }
  let fallback = '';
  for (let i = 0; i < tabs.length; i++) {
    const tab = tabs[i];
    const be = asMap(dig(tab, ['endpoint', 'browseEndpoint']));
    const bid = toStr(be.browseId || '');
    if (!bid) continue;
    const pt = toStr(dig(be, ['browseEndpointContextSupportedConfigs',
      'browseEndpointContextMusicConfig', 'pageType']) || '').toUpperCase();
    if (pt === 'MUSIC_PAGE_TYPE_TRACK_LYRICS' || pt.indexOf('LYRICS') >= 0) return bid;
    if (/^MPLYt/.test(bid)) fallback = fallback || bid;
  }
  if (!fallback) {
    for (let j = 0; j < tabs.length; j++) {
      const found = findFirstValueByKey(tabs[j], 'browseId', 8);
      if (typeof found === 'string' && /^MPLYt/.test(found)) return found;
    }
  }
  return fallback || findLyricsBrowseIdDeep(res, 0);
}
async function fetchWatchNext(videoId) {
  const vid = toStr(videoId).trim();
  if (!vid) throw yerr('缺少曲目 ID，无法获取歌曲信息', 'input');
  const cached = watchCache[vid];
  if (cached && Date.now() - cached.ts < 10 * 60 * 1000) return cached;
  const body = {
    videoId: vid,
    playlistId: 'RDAMVM' + vid,
    isAudioOnly: true,
    enablePersistentPlaylistPanel: true,
    tunerSettingValue: 'AUTOMIX_SETTING_NORMAL',
    watchEndpointMusicSupportedConfigs: {
      watchEndpointMusicConfig: {
        hasPersistentPlaylistPanel: true,
        musicVideoType: 'MUSIC_VIDEO_TYPE_ATV',
      },
    },
  };
  const res = await ytApi('next', body);
  const lyricsId = extractLyricsBrowseId(res);
  let panel = dig(res, ['contents', 'singleColumnMusicWatchNextResultsRenderer', 'tabbedRenderer',
    'watchNextTabbedResultsRenderer', 'tabs', 0, 'tabRenderer', 'content',
    'musicQueueRenderer', 'content', 'playlistPanelRenderer']);
  if (!panel) panel = findFirstObject(res, ['playlistPanelRenderer'], 18);
  const items = asList(asMap(panel).contents);
  let target = null;
  for (let i = 0; i < items.length; i++) {
    const raw = parsePlaylistPanelEntry(items[i]);
    if (!raw) continue;
    if (raw.videoId === vid) { target = raw; break; }
    if (!target) target = raw;
  }
  const value = {
    ts: Date.now(),
    videoId: vid,
    lyricsId: lyricsId || '',
    rawTrack: target || null,
  };
  watchCache[vid] = value;
  return value;
}
function stripTopicSuffix(name) {
  let s = clean(name);
  s = s.replace(/\s*-\s*Topic$/i, '').trim();
  return s;
}
function mapPlayabilityError(res) {
  const ps = asMap(res && res.playabilityStatus);
  const status = toStr(ps.status).toUpperCase();
  const reason = clean(ps.reason || '');
  const low = reason.toLowerCase();
  if (status === 'OK') return null;
  let msg = '';
  let tag = 'unavailable';
  if (/not a bot|unusual traffic|automated|机器人|异常流量|自动程序/.test(low)) {
    msg = 'YouTube 要求验证当前网络环境（当前网络出口可能受限），请切换网络或登录账号后再试';
    tag = 'network';
  } else if (/age/.test(low) || /年龄/.test(reason) && /限制|验证/.test(reason)) {
    msg = '该歌曲有年龄限制，需要登录已通过年龄验证的账号后才能播放';
    tag = 'auth';
  } else if (/not available in your country|country|region|地区|国家/.test(low)) {
    msg = '该歌曲在当前地区不可用（地区受限）';
    tag = 'region';
  } else if (/members?|premium|paid|payment|purchase|会员|付费|购买/.test(low)) {
    msg = '该歌曲为 YouTube Music 会员或付费内容，需要相应订阅后才能播放（插件不绕过付费限制）';
    tag = 'premium';
  } else if (/private|私享|私人/.test(low)) {
    msg = '该歌曲为私享视频，当前账号无权播放';
    tag = 'private';
  } else if (/sign in|login|登录/.test(low)) {
    msg = '该歌曲需要登录 YouTube Music 账号后才能播放';
    tag = 'auth';
  } else if (/copyright|版权/.test(low)) {
    msg = '该歌曲受版权限制，无法播放';
    tag = 'copyright';
  } else if (/unavailable|removed|deleted|下架|删除/.test(low)) {
    msg = '该歌曲已下架或不可用';
    tag = 'unavailable';
  } else if (/playback on other|其他应用|客户端/.test(low)) {
    msg = '该歌曲不允许在当前客户端播放';
    tag = 'unavailable';
  } else {
    msg = '该歌曲暂时无法播放（可能受版权、会员、地区限制或已下架）';
    tag = 'unavailable';
  }
  if (reason && tag === 'unavailable') msg += '：' + reason.slice(0, 160);
  return yerr(msg, tag);
}
function ytDatestampOffset(daysOffset) {
  const d = new Date(Date.now() + (daysOffset || 0) * 24 * 60 * 60 * 1000);
  return String(d.getFullYear()) + pad2(d.getMonth() + 1) + pad2(d.getDate());
}
function isHardPlayerRestriction(err) {
  const tag = err && err.ytTag;
  return tag === 'premium' || tag === 'region' || tag === 'copyright'
    || tag === 'private' || tag === 'drm' || tag === 'input' || tag === 'stale';
}
async function fetchPlayerResponseEx(videoId, resolveBr) {
  const vid = toStr(videoId).trim();
  const wantResolve = resolveBr !== undefined && resolveBr !== null;
  if (!vid) throw yerr('缺少曲目 ID，无法获取播放地址', 'input');
  const st = ytDatestampOffset(-1);
  const body = {
    videoId: vid,
    video_id: vid,
    playbackContext: {
      contentPlaybackContext: {
        signatureTimestamp: st,
        html5Preference: 'HTML5_PREF_WANTS',
      },
    },
  };
  const altBody = {
    videoId: vid,
    playbackContext: {
      contentPlaybackContext: {
        html5Preference: 'HTML5_PREF_WANTS',
      },
    },
  };
  const diagnostics = [];
  let primary = null;
  let primaryErr = null;
  let metaResponse = null;
  try {
    primary = await ytApi('player', body);
    primary.__streamHeaders = streamHeaders(UA, ORIGIN);
    primary.__playerProfile = 'web_music';
    const pdiag = playerDiagnostic(primary, 'web_music');
    diagnostics.push(pdiag);
    hostLog('player 客户端诊断：' + formatPlayerDiagnostic(pdiag));
    if (playerResponseUsable(primary)) {
      if (!wantResolve) {
        primary.__clientDiagnostics = diagnostics;
        return { response: primary, metaResponse: primary, resolved: null, diagnostics: diagnostics, error: null };
      }
      const resolved = await tryResolveStreamResponse(primary, vid, resolveBr);
      if (resolved.ok) {
        primary.__clientDiagnostics = diagnostics;
        primary.__resolved = resolved;
        return { response: primary, metaResponse: primary, resolved: resolved, diagnostics: diagnostics, error: null };
      }
      primaryErr = resolved.error;
      if (playerResponseOk(primary) && asMap(primary.videoDetails).videoId) metaResponse = primary;
      hostLog('player 主客户端取流失败：client=web_music/WEB_REMIX error=' + shortMsg(primaryErr));
      if (isHardPlayerRestriction(primaryErr)) {
        return { response: null, metaResponse: null, resolved: null, diagnostics: diagnostics, error: primaryErr };
      }
    } else {
      if (playerResponseOk(primary) && asMap(primary.videoDetails).videoId) metaResponse = primary;
      primaryErr = mapPlayabilityError(primary);
      if (!primaryErr) {
        const detail = pdiag.sawDrm ? '返回的音频格式受 DRM 保护' : 'playabilityStatus=OK 但 streamingData 无音频格式且无 hlsManifestUrl';
        primaryErr = yerr('该歌曲未返回可播放的音频流（client=web_music/WEB_REMIX：' + detail + '）', 'no_stream');
      }
    }
  } catch (e) {
    primaryErr = e;
    diagnostics.push({
      client: 'web_music', clientName: 'WEB_REMIX', status: 'ERROR',
      reason: shortMsg(e), audioCount: 0, hasHls: false, hasAudio: false,
    });
    hostLog('player 主客户端失败：client=web_music/WEB_REMIX error=' + shortMsg(e));
    if (e && (e.authInvalid || isHardPlayerRestriction(e))) {
      return { response: null, metaResponse: null, diagnostics: diagnostics, error: e };
    }
  }
  // 即使主接口返回 playabilityStatus=OK，只要没有音频格式和 HLS 清单，也继续尝试
  // android_music / visionos / tv_samsung；仅在明确的会员、地区、版权、私享、DRM 限制时提前返回可读错误。
  let bestAltErr = null;
  const order = ['android_music', 'visionos', 'tv_samsung'];
  for (let i = 0; i < order.length; i++) {
    const name = order[i];
    const profile = altPlayerProfile(name);
    try {
      const alt = await ytAltPlayer(name, altBody);
      alt.__streamHeaders = streamHeaders(profile.ua, profile.origin);
      alt.__playerProfile = name;
      const diag = playerDiagnostic(alt, name);
      diagnostics.push(diag);
      hostLog('player 客户端诊断：' + formatPlayerDiagnostic(diag));
      if (playerResponseUsable(alt)) {
        if (!wantResolve) {
          alt.__clientDiagnostics = diagnostics;
          hostLog('player 备用客户端成功：' + formatPlayerDiagnostic(diag));
          return { response: alt, metaResponse: alt, resolved: null, diagnostics: diagnostics, error: null };
        }
        const altResolved = await tryResolveStreamResponse(alt, vid, resolveBr);
        if (altResolved.ok) {
          alt.__clientDiagnostics = diagnostics;
          alt.__resolved = altResolved;
          hostLog('player 备用客户端取流成功：' + formatPlayerDiagnostic(diag));
          return { response: alt, metaResponse: alt, resolved: altResolved, diagnostics: diagnostics, error: null };
        }
        const altResolveErr = altResolved.error;
        hostLog('player 备用客户端取流失败：' + formatPlayerDiagnostic(diag) + ' error=' + shortMsg(altResolveErr));
        if (isHardPlayerRestriction(altResolveErr)) {
          return { response: null, metaResponse: metaResponse, resolved: null, diagnostics: diagnostics, error: altResolveErr };
        }
        if (!bestAltErr || (bestAltErr.ytTag === 'no_stream' && altResolveErr.ytTag !== 'no_stream')) bestAltErr = altResolveErr;
        continue;
      }
      if (!metaResponse && playerResponseOk(alt) && asMap(alt.videoDetails).videoId) metaResponse = alt;
      const altErr = mapPlayabilityError(alt) || yerr(
        '该歌曲未返回可播放的音频流（client=' + name + '/' + profile.client.clientName + '：'
        + (diag.sawDrm ? '返回的音频格式受 DRM 保护' : 'playabilityStatus=OK 但无音频格式且无 hlsManifestUrl') + '）',
        'no_stream'
      );
      hostLog('player 备用客户端无可用音频：' + formatPlayerDiagnostic(diag) + ' fail=' + shortMsg(altErr));
      if (isHardPlayerRestriction(altErr)) {
        return { response: null, metaResponse: metaResponse, diagnostics: diagnostics, error: altErr };
      }
      if (!bestAltErr || (bestAltErr.ytTag === 'no_stream' && altErr.ytTag !== 'no_stream')) bestAltErr = altErr;
    } catch (e2) {
      const cdiag = {
        client: name, clientName: profile.client.clientName, status: 'ERROR',
        reason: shortMsg(e2), audioCount: 0, hasHls: false, hasAudio: false,
      };
      diagnostics.push(cdiag);
      hostLog('player 备用客户端失败：' + formatPlayerDiagnostic(cdiag) + ' error=' + shortMsg(e2));
      if (!bestAltErr) bestAltErr = e2;
    }
  }
  let finalBase = primaryErr;
  const pTag = primaryErr && primaryErr.ytTag;
  if (!finalBase || pTag === 'no_stream') {
    if (bestAltErr && isHardPlayerRestriction(bestAltErr)) finalBase = bestAltErr;
    else if (bestAltErr && bestAltErr.ytTag && bestAltErr.ytTag !== 'no_stream') finalBase = bestAltErr;
    else if (bestAltErr) finalBase = bestAltErr;
  }
  if (!finalBase) finalBase = yerr('该歌曲暂时无法播放（可能受版权、会员、地区限制或已下架）', 'unavailable');
  let msg = msgOf(finalBase);
  if (diagnostics.length && msg.indexOf('客户端诊断：') < 0) {
    msg += '（客户端诊断：' + formatPlayerDiagnostics(diagnostics) + '）';
  }
  const outErr = yerr(msg, finalBase.ytTag || 'unavailable');
  if (finalBase.authInvalid) outErr.authInvalid = true;
  outErr.clientDiagnostics = diagnostics;
  return { response: null, metaResponse: metaResponse, diagnostics: diagnostics, error: outErr };
}
async function fetchPlayerResponse(videoId) {
  const out = await fetchPlayerResponseEx(videoId);
  if (out.response) return out.response;
  throw out.error || yerr('该歌曲暂时无法播放（可能受版权、会员、地区限制或已下架）', 'unavailable');
}
async function fetchPlayerMeta(videoId) {
  const out = await fetchPlayerResponseEx(videoId);
  const res = out.response || out.metaResponse;
  if (!res) throw out.error || yerr('未获取到歌曲详情', 'unavailable');
  const vd = asMap(res.videoDetails);
  if (!vd.videoId) throw yerr('未获取到歌曲详情，该歌曲可能不可用', 'unavailable');
  const author = stripTopicSuffix(vd.author || '');
  const channelId = toStr(vd.channelId || '');
  const artists = [];
  if (author) {
    artists.push({ id: /^UC/.test(channelId) ? idFor('a', channelId) : 0, name: author });
  }
  const thumbs = asList(dig(vd, ['thumbnail', 'thumbnails']));
  return cacheTrack({
    videoId: toStr(vd.videoId),
    name: clean(vd.title || '未知歌曲').slice(0, 300),
    artists: artists,
    albumId: 0,
    albumName: '',
    coverUrl: largestThumb(thumbs),
    durationMs: toInt(vd.lengthSeconds, 0) * 1000,
  });
}
async function trackDetailByIds(ids) {
  const out = [];
  let lastErr = null;
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const rawId = rawFor(id, 'v');
    if (!rawId) {
      lastErr = yerr('曲目 ID 已失效（ID ' + id + '），请重新搜索或刷新列表', 'stale');
      continue;
    }
    const cached = trackCache[rawId];
    if (cached) {
      const dto = dtoTrack(cached);
      if (dto) { out.push(dto); continue; }
    }
    let got = false;
    try {
      const wn = await fetchWatchNext(rawId);
      if (wn.rawTrack) {
        const dto = dtoTrack(wn.rawTrack);
        if (dto) { out.push(dto); got = true; }
      }
    } catch (e) {
      lastErr = e;
      hostLog('track.detail next 失败 id=' + id + '：' + shortMsg(e));
    }
    if (got) continue;
    try {
      const meta = await fetchPlayerMeta(rawId);
      if (meta) {
        const dto = dtoTrack(meta);
        if (dto) { out.push(dto); continue; }
      }
    } catch (e2) {
      lastErr = e2;
      hostLog('track.detail player 失败 id=' + id + '：' + shortMsg(e2));
    }
  }
  if (!out.length && lastErr) throw lastErr;
  return out;
}

// ---------------- 取流 ----------------
function streamHeaders(ua, origin) {
  const o = origin || ORIGIN;
  return {
    'User-Agent': ua || UA,
    'Referer': o + '/',
    'Origin': o,
  };
}
function parseMimeCodecs(mime) {
  const m = toStr(mime).match(/codecs="([^"]+)"/i);
  return m ? m[1] : '';
}
function parseCipherParams(raw) {
  const out = {};
  const parts = toStr(raw).split('&');
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = safeDecode(part.slice(0, eq));
    const v = safeDecode(part.slice(eq + 1));
    if (k) out[k] = v;
  }
  return out;
}
function queryParamValue(url, key) {
  const safeKey = String(key).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = toStr(url).match(new RegExp('[?&]' + safeKey + '=([^&#]*)'));
  if (!m) return '';
  return safeDecode(m[1]);
}
function setQueryParamValue(url, key, value) {
  const safeKey = String(key).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp('([?&]' + safeKey + '=)[^&#]*');
  const s = toStr(url);
  const enc = encodeURIComponent(toStr(value));
  if (re.test(s)) return s.replace(re, '$1' + enc);
  return s + (s.indexOf('?') >= 0 ? '&' : '?') + encodeURIComponent(key) + '=' + enc;
}
function extractCipherUrl(f) {
  const raw = toStr(f.signatureCipher || f.cipher || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return fixUrl(raw);
  const map = parseCipherParams(raw);
  let url = fixUrl(map.url || '');
  if (!url) return '';
  const sig = map.s || map.signature || '';
  const sp = map.sp || 'signature';
  if (sig) {
    url = setQueryParamValue(url, sp, sig);
  }
  return url;
}
function extractFormatUrl(f) {
  const direct = fixUrl(f && f.url ? f.url : '');
  if (direct) return direct;
  return extractCipherUrl(f || {});
}
function collectAudioFormats(streamingData) {
  const sd = asMap(streamingData);
  const out = [];
  const seen = {};
  let sawDrm = false;
  let nCount = 0;
  let cipherCount = 0;
  const lists = [asList(sd.formats), asList(sd.adaptiveFormats)];
  for (let li = 0; li < lists.length; li++) {
    const list = lists[li];
    for (let i = 0; i < list.length; i++) {
      const f = asMap(list[i]);
      const mime = toStr(f.mimeType || '');
      if (!/^audio\//i.test(mime)) continue;
      const drm = asList(f.drmFamilies);
      if (drm.length) { sawDrm = true; continue; }
      const directUrl = fixUrl(f.url || '');
      let url = directUrl;
      let fromCipher = false;
      if (!url) {
        url = extractCipherUrl(f);
        fromCipher = !!url;
        if (url) cipherCount++;
      }
      if (!url) continue;
      const nVal = queryParamValue(url, 'n');
      if (nVal) nCount++;
      const dedupKey = url;
      if (seen[dedupKey]) continue;
      seen[dedupKey] = true;
      const bitrate = toInt(f.bitrate, toInt(f.averageBitrate, 0));
      out.push({
        url: url,
        mime: mime,
        bitrate: bitrate,
        quality: toStr(f.audioQuality || '').toUpperCase(),
        codec: parseMimeCodecs(mime),
        isAac: /^audio\/mp4/i.test(mime),
        container: /^audio\/mp4/i.test(mime) ? 'mp4'
          : (/^audio\/webm/i.test(mime) ? 'webm' : 'other'),
        itag: toInt(f.itag, 0),
        hasN: !!nVal,
        nParam: nVal,
        nSolved: false,
        fromCipher: fromCipher,
      });
    }
  }
  return { formats: out, sawDrm: sawDrm, nCount: nCount, cipherCount: cipherCount };
}
function rankAudioFormats(formats, br) {
  const target = br >= 999000 ? 1000000 : Math.max(16000, toInt(br, 128000));
  function score(f) {
    let q = 0;
    const aq = f.quality;
    if (aq.indexOf('ULTRA') >= 0) q = 4;
    else if (aq.indexOf('HIGH') >= 0) q = 3;
    else if (aq.indexOf('MEDIUM') >= 0) q = 2;
    else if (aq.indexOf('LOW') >= 0) q = 1;
    return (f.bitrate || 0) + (f.isAac ? 24000 : 0) + q * 3000;
  }
  const eligible = [];
  const higher = [];
  for (let i = 0; i < formats.length; i++) {
    const f = formats[i];
    if (!f.bitrate || f.bitrate <= target) eligible.push(f);
    else higher.push(f);
  }
  eligible.sort(function (a, b) { return score(b) - score(a); });
  higher.sort(function (a, b) { return score(a) - score(b); });
  return eligible.concat(higher);
}
function hostOfUrl(url) {
  const m = toStr(url).match(/^https?:\/\/([^\/]+)/i);
  return m ? m[1] : '';
}
function sliceBalancedFunction(js, fnStart) {
  const brace = toStr(js).indexOf('{', fnStart);
  if (brace < 0) return '';
  const s = toStr(js);
  let depth = 0;
  let inStr = '';
  let i = brace;
  for (; i < s.length; i++) {
    const c = s.charAt(i);
    if (inStr) {
      if (c === '\\') { i++; continue; }
      if (c === inStr) inStr = '';
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { inStr = c; continue; }
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) { i++; break; }
    }
  }
  return i > brace ? s.slice(fnStart, i) : '';
}
function extractNsigFunctionInfo(js) {
  const s = toStr(js);
  let fnRef = '';
  let idxStr = '';
  const patterns = [
    /\.get\("n"\)\)&&\(b=([a-zA-Z0-9_$]+)(?:\[(\d+)\])?\([a-zA-Z_$][a-zA-Z0-9_$]*\)/,
    /"nn"\[\+[a-zA-Z0-9_$]+\][\s\S]{0,160}?&&\(c=([a-zA-Z0-9_$]+)(?:\[(\d+)\])?\([a-zA-Z_$]/,
    /\b[a-zA-Z0-9_$]+=([a-zA-Z0-9_$]+)(?:\[(\d+)\])?\([a-zA-Z_$][a-zA-Z0-9_$]*\)[^;]{0,160}\.set\((?:"n"|[a-zA-Z0-9_$]+),[a-zA-Z0-9_$]+\)/,
  ];
  for (let i = 0; i < patterns.length; i++) {
    const m = s.match(patterns[i]);
    if (m && m[1]) {
      fnRef = m[1];
      idxStr = m[2] || '';
      break;
    }
  }
  if (!fnRef) return null;
  let fnName = fnRef;
  if (idxStr) {
    const arrM = s.match(new RegExp('var\\s+' + fnRef.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*=\\s*(\\[[\\s\\S]{0,6000}?\\])\\s*[,;]'));
    if (!arrM) return null;
    const strM = arrM[1].match(/"([^"]*)"|'([^']*)'/g) || [];
    const idx = parseInt(idxStr, 10);
    if (!strM[idx]) return null;
    fnName = strM[idx].slice(1, -1);
  }
  if (!/^[a-zA-Z0-9_$]+$/.test(fnName)) return null;
  let p = s.indexOf('function ' + fnName + '(');
  if (p < 0) {
    const assign = s.indexOf(fnName + '=function');
    if (assign >= 0) p = s.indexOf('function', assign);
  }
  if (p < 0) return null;
  const code = sliceBalancedFunction(s, p);
  if (!code) return null;
  const pm = code.match(/^function\s*[a-zA-Z0-9_$]*\s*\(\s*([a-zA-Z0-9_$]+)/);
  if (!pm) return null;
  return { name: fnName, code: code, param: pm[1] };
}
function buildLegacyNsigSolver(info) {
  const code = toStr(info && info.code);
  if (!code || code.length > 30000) return null;
  if (!/^function\s*[a-zA-Z0-9_$]*\s*\([^)]*\)\s*\{[\s\S]*\}$/.test(code)) return null;
  // 只允许纯计算函数：拒绝循环和宿主/全局对象访问，避免执行不受控的远程代码。
  if (/\b(while|for|do|eval|Function|globalThis|musicHost|require|import|fetch|XMLHttpRequest|window|document|process|self|top|parent|constructor)\b/.test(code)) return null;
  if (typeof Function !== 'function') return null;
  try {
    const fn = Function('return (' + code + ');')();
    if (typeof fn !== 'function') return null;
    return function (input) {
      try {
        const out = fn(String(input));
        if (typeof out !== 'string' || !out || out.length > 512) return '';
        if (out.indexOf('enhanced_except_') >= 0) return '';
        return out;
      } catch (_) {
        return '';
      }
    };
  } catch (_) {
    return null;
  }
}
let nsigCache = { fn: null, ts: 0 };
let nsigFail = { ts: 0 };
async function getNsigTransformer(videoId, profileName) {
  const now = Date.now();
  if (nsigCache.fn && now - nsigCache.ts < 30 * 60 * 1000) return nsigCache.fn;
  if (nsigFail.ts && now - nsigFail.ts < 10 * 60 * 1000) return null;
  try {
    const watchUrl = 'https://www.youtube.com/watch?v=' + encodeURIComponent(videoId);
    const headers = {
      'User-Agent': profileName === 'visionos' ? VISIONOS_UA : (profileName === 'tv_samsung' ? TV_SAMSUNG_UA : UA),
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
    };
    if (state.cookie) headers['Cookie'] = cookieString();
    else headers['Cookie'] = 'SOCS=CAI';
    const page = await httpRaw({ url: watchUrl, method: 'GET', headers: headers });
    const pst = toInt(page.status, 0);
    const html = toStr(page.body);
    if (pst < 200 || pst >= 400 || !html) {
      throw yerr('播放器页面请求失败（HTTP ' + pst + '）', 'n_sig');
    }
    let jsUrl = matchFirst(html, /"jsUrl"\s*:\s*"([^"]+)"/) || matchFirst(html, /(\/s\/player\/[^"']+\/base\.js)/);
    if (!jsUrl) throw yerr('播放器页面未找到 base.js 地址', 'n_sig');
    jsUrl = jsUrl.replace(/\\u0026/g, '&').replace(/\\\//g, '/');
    if (jsUrl.indexOf('//') === 0) jsUrl = 'https:' + jsUrl;
    else if (jsUrl.charAt(0) === '/') jsUrl = 'https://www.youtube.com' + jsUrl;
    const candidates = [];
    const baseM = jsUrl.match(/^(https?:\/\/[^\/]+\/s\/player\/[^\/]+\/)/);
    if (baseM) candidates.push(baseM[1] + 'player_ias.vflset/en_US/base.js');
    candidates.push(jsUrl);
    let extracted = null;
    let jsError = '';
    for (let ci = 0; ci < candidates.length; ci++) {
      try {
        const jsRes = await httpRaw({
          url: candidates[ci],
          method: 'GET',
          headers: { 'User-Agent': headers['User-Agent'], 'Accept': '*/*', 'Accept-Language': 'en-US,en;q=0.9' },
        });
        const jst = toInt(jsRes.status, 0);
        const jsBody = toStr(jsRes.body);
        if (jst < 200 || jst >= 300 || !jsBody) { jsError = 'HTTP ' + jst; continue; }
        if (jsBody.length > 12 * 1024 * 1024) { jsError = '脚本过大'; continue; }
        extracted = extractNsigFunctionInfo(jsBody);
        if (extracted) break;
        jsError = '未匹配到 n 转换函数';
      } catch (e) {
        jsError = shortMsg(e);
      }
    }
    if (!extracted) throw yerr(jsError || '未匹配到 n 转换函数', 'n_sig');
    const solver = buildLegacyNsigSolver(extracted);
    if (!solver) throw yerr('n 转换函数结构不支持安全求值', 'n_sig');
    nsigCache = { fn: solver, ts: Date.now() };
    hostLog('stream.resolve n 参数转换器已加载：function=' + extracted.name);
    return solver;
  } catch (e) {
    nsigFail = { ts: Date.now() };
    hostLog('stream.resolve n 参数未转换，保留原始 n 并继续直链探测 / HLS 回退：' + shortMsg(e));
    return null;
  }
}
async function applyNsigToFormats(formats, videoId, profileName) {
  if (!formats || !formats.length) return 0;
  const solver = await getNsigTransformer(videoId, profileName);
  if (!solver) return 0;
  let solved = 0;
  for (let i = 0; i < formats.length; i++) {
    const f = formats[i];
    if (!f.hasN || !f.nParam || f.nSolved) continue;
    let nv = '';
    try { nv = solver(f.nParam); } catch (_) { nv = ''; }
    if (!nv || nv === f.nParam) continue;
    f.url = setQueryParamValue(f.url, 'n', nv);
    f.nSolved = true;
    solved++;
  }
  hostLog('stream.resolve n 参数转换：检测=' + formats.filter(function (x) { return x.hasN; }).length + '，成功=' + solved);
  return solved;
}
async function probeDirectUrl(url, customHeaders) {
  try {
    const headers = Object.assign({}, customHeaders || streamHeaders());
    headers['Range'] = 'bytes=0-15';
    const res = await httpRaw({
      url: url,
      method: 'GET',
      headers: headers,
    });
    const st = toInt(res.status, 0);
    if (st === 200 || st === 206) return { ok: true, status: st, reason: '' };
    let reason = 'HTTP ' + st;
    if (st === 403) reason = 'HTTP 403 禁止访问（音频直链可能已失效、需要登录或地区受限）';
    else if (st === 404) reason = 'HTTP 404 音频地址不存在';
    else if (st === 410) reason = 'HTTP 410 音频地址已过期';
    else if (st === 429) reason = 'HTTP 429 请求过于频繁';
    else if (st >= 500) reason = 'HTTP ' + st + ' 音频服务端暂时不可用';
    else if (st >= 300 && st < 400) reason = 'HTTP ' + st + ' 重定向未到达可播放地址';
    return { ok: false, status: st, reason: reason };
  } catch (e) {
    const reason = isAbortLike(e) ? '连接超时' : ('网络请求失败：' + shortMsg(e));
    return { ok: false, status: 0, reason: reason };
  }
}
async function fetchHlsPlaylist(url, headers) {
  try {
    const res = await httpRaw({ url: url, method: 'GET', headers: headers });
    const st = toInt(res.status, 0);
    const body = toStr(res.body);
    if (st >= 200 && st < 300 && body.indexOf('#EXTM3U') >= 0) {
      return { ok: true, status: st, body: body, reason: '' };
    }
    let reason = 'HTTP ' + st;
    if (st === 403) reason = 'HTTP 403 禁止访问';
    else if (st === 404) reason = 'HTTP 404 不存在';
    else if (st === 410) reason = 'HTTP 410 已过期';
    else if (st === 429) reason = 'HTTP 429 请求过于频繁';
    else if (st >= 500) reason = 'HTTP ' + st + ' 服务端暂时不可用';
    else if (st >= 200 && st < 300) reason = 'HTTP ' + st + ' 返回的不是有效 m3u8 清单';
    return { ok: false, status: st, body: '', reason: reason };
  } catch (e) {
    return { ok: false, status: 0, body: '', reason: isAbortLike(e) ? '连接超时' : ('网络请求失败：' + shortMsg(e)) };
  }
}
function resolveHlsUrl(baseUrl, ref) {
  const r = toStr(ref).trim();
  if (!r) return '';
  if (/^https?:\/\//i.test(r)) return r;
  const m = toStr(baseUrl).match(/^(https?:\/\/[^\/]+)(.*)$/i);
  if (!m) return r;
  const origin = m[1];
  if (r.indexOf('//') === 0) return 'https:' + r;
  if (r.charAt(0) === '/') return origin + r;
  let path = m[2] || '/';
  const qi = path.indexOf('?');
  if (qi >= 0) path = path.slice(0, qi);
  const slash = path.lastIndexOf('/');
  const dir = slash >= 0 ? path.slice(0, slash + 1) : '/';
  return origin + dir + r;
}
function pickHlsAudioUrl(masterText, masterUrl) {
  const text = toStr(masterText);
  const lines = text.split(/\r?\n/);
  const audioUris = [];
  let defaultUri = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.indexOf('#EXT-X-MEDIA:') !== 0) continue;
    if (!/TYPE=AUDIO/i.test(line)) continue;
    const um = line.match(/URI="([^"]+)"/);
    if (!um) continue;
    audioUris.push(um[1]);
    if (/DEFAULT=YES/i.test(line)) defaultUri = um[1];
  }
  if (defaultUri) return resolveHlsUrl(masterUrl, defaultUri);
  if (audioUris.length) return resolveHlsUrl(masterUrl, audioUris[0]);
  // 没有独立音频 rendition 时寻找纯音频 variant。
  let bestUrl = '';
  let bestBandwidth = -1;
  let fallbackUrl = '';
  let fallbackBw = -1;
  for (let j = 0; j < lines.length; j++) {
    const line = lines[j].trim();
    if (line.indexOf('#EXT-X-STREAM-INF:') !== 0) continue;
    const bwM = line.match(/BANDWIDTH=(\d+)/);
    const bw = bwM ? parseInt(bwM[1], 10) : 0;
    let k = j + 1;
    while (k < lines.length && (!lines[k].trim() || lines[k].trim().charAt(0) === '#')) k++;
    if (k >= lines.length) continue;
    const uri = lines[k].trim();
    const codes = (line.match(/CODECS="([^"]*)"/) || [])[1] || '';
    const hasVideo = /avc1|avc3|hvc1|hev1|vp0?8|vp0?9|av01/i.test(codes);
    if (codes && !hasVideo) {
      if (bw > bestBandwidth) { bestBandwidth = bw; bestUrl = resolveHlsUrl(masterUrl, uri); }
    }
    if (bw > fallbackBw) { fallbackBw = bw; fallbackUrl = resolveHlsUrl(masterUrl, uri); }
    j = k;
  }
  return bestUrl || fallbackUrl || '';
}
async function resolveStreamForId(id, br) {
  const rawId = rawFor(id, 'v');
  if (!rawId) throw yerr('曲目 ID 已失效（ID ' + id + '），请重新搜索或刷新列表', 'stale');
  const out = await fetchPlayerResponseEx(rawId, br);
  if (out.response && out.resolved && out.resolved.ok) {
    return { url: out.resolved.url, headers: out.resolved.headers };
  }
  throw out.error || yerr('该歌曲暂时无法播放（可能受版权、会员、地区限制或已下架）', 'unavailable');
}
async function tryResolveStreamResponse(res, rawId, br) {
  const playErr = mapPlayabilityError(res);
  if (playErr) throw playErr;
  const sh = (res && res.__streamHeaders) ? res.__streamHeaders : streamHeaders();
  const profileName = (res && res.__playerProfile) ? res.__playerProfile : 'web_music';
  const sd = asMap(res.streamingData);
  const collected = collectAudioFormats(sd);
  let formats = rankAudioFormats(collected.formats, br);
  const probeErrors = [];
  if (collected.nCount) {
    hostLog('stream.resolve 检测到 n 节流参数：count=' + collected.nCount
      + '，cipher 解析=' + collected.cipherCount + '，player=' + profileName);
  }
  async function tryDirect(list, phase) {
    const limit = Math.min(list.length, 8);
    for (let i = 0; i < limit; i++) {
      const f = list[i];
      const pr = await probeDirectUrl(f.url, sh);
      const host = hostOfUrl(f.url);
      if (pr.ok) {
        hostLog('stream.resolve 直链探测成功：phase=' + phase + ' itag=' + (f.itag || 0)
          + ' host=' + host + ' http=' + pr.status + (f.hasN ? (' n=' + (f.nSolved ? 'solved' : 'raw')) : ''));
        return { ok: true, url: f.url, status: pr.status };
      }
      const desc = 'itag=' + (f.itag || 0) + ' host=' + host + ' ' + pr.reason;
      probeErrors.push(desc);
      hostLog('stream.resolve 直链探测失败：phase=' + phase + ' ' + desc
        + ' http=' + pr.status + ' itag=' + (f.itag || 0) + ' reason=' + pr.reason);
    }
    return { ok: false, status: 0, reason: '' };
  }
  let direct = await tryDirect(formats, 'raw');
  if (!direct.ok && collected.nCount > 0) {
    const solved = await applyNsigToFormats(formats, rawId, profileName);
    if (solved > 0) {
      formats = rankAudioFormats(formats, br);
      direct = await tryDirect(formats, 'nsig');
    }
  }
  if (direct.ok) return { ok: true, url: direct.url, headers: sh };
  // 直链不可用（例如需要 GVS PO Token 或直链被限制）时回退 HLS 音频流。
  const hlsUrl = fixUrl(sd.hlsManifestUrl || '');
  let hlsErr = '';
  if (hlsUrl) {
    const hlsHost = hostOfUrl(hlsUrl);
    const master = await fetchHlsPlaylist(hlsUrl, sh);
    if (master.ok) {
      let finalUrl = pickHlsAudioUrl(master.body, hlsUrl) || hlsUrl;
      if (finalUrl !== hlsUrl) {
        const audio = await fetchHlsPlaylist(finalUrl, sh);
        if (audio.ok) {
          hostLog('stream.resolve HLS 音频清单成功：host=' + hlsHost + ' http=' + master.status);
        } else {
          hostLog('stream.resolve HLS 音频子清单失败：host=' + hostOfUrl(finalUrl) + ' http=' + audio.status + ' reason=' + audio.reason + '，回退主清单');
          finalUrl = hlsUrl;
        }
      } else {
        hostLog('stream.resolve HLS 主清单成功：host=' + hlsHost + ' http=' + master.status);
      }
      return { ok: true, url: finalUrl, headers: sh };
    }
    hlsErr = master.reason + '（host=' + hlsHost + '）';
    hostLog('stream.resolve HLS 清单获取失败：host=' + hlsHost + ' http=' + master.status + ' reason=' + master.reason);
  }
  if (collected.sawDrm && !formats.length) {
    return { ok: false, error: yerr('该歌曲受 DRM 保护，无法获取可播放的音频流', 'drm') };
  }
  if (!formats.length && !hlsUrl) {
    const diags = res && res.__clientDiagnostics ? formatPlayerDiagnostics(res.__clientDiagnostics) : '';
    return { ok: false, error: yerr('该歌曲未返回可播放的音频流：streamingData 无音频格式且无 hlsManifestUrl'
      + (diags ? '（客户端诊断：' + diags + '）' : ''), 'no_stream') };
  }
  if (formats.length) {
    const detail = probeErrors.slice(0, 3).join('；');
    return { ok: false, error: yerr('无法获取可播放的音频地址：音频直链校验失败（' + (detail || '无可用直链')
      + '）' + (hlsUrl
        ? ('，且 HLS 音频清单获取失败：' + (hlsErr || '未知原因'))
        : '，且未返回 HLS 音频清单'), 'no_stream') };
  }
  if (hlsUrl && hlsErr) {
    return { ok: false, error: yerr('无法获取可播放的音频地址：HLS 音频清单获取失败（' + hlsErr + '）', 'no_stream') };
  }
  return { ok: false, error: yerr('未能解析到可播放的音频流（streamingData 无音频格式且无可用 HLS 清单），请稍后重试', 'no_stream') };
}

// ---------------- 歌词 ----------------
function emptyLyric(message) {
  return {
    lrc: '',
    translated: '',
    romaji: '',
    yrc: '',
    ytlrc: '',
    yromalrc: '',
    message: toStr(message || ''),
  };
}
function formatLrcTime(ms) {
  const v = Math.max(0, Math.floor(ms));
  const m = Math.floor(v / 60000);
  const s = Math.floor((v % 60000) / 1000);
  const cs = Math.floor((v % 1000) / 10);
  return '[' + pad2(m) + ':' + pad2(s) + '.' + pad2(cs) + ']';
}
function timedLyricsDataFrom(res) {
  let data = dig(res, ['contents', 'elementRenderer', 'newElement', 'type', 'componentType',
    'model', 'timedLyricsModel', 'lyricsData']);
  if (!data) {
    const model = findFirstObject(res, ['timedLyricsModel'], 14);
    if (model) data = model.lyricsData;
  }
  if (!data) {
    const arr = findFirstValueByKey(res, 'timedLyricsData', 16);
    if (Array.isArray(arr)) data = { timedLyricsData: arr };
  }
  if (!data) return null;
  const d = asMap(data);
  if (!Array.isArray(d.timedLyricsData)) return null;
  return d;
}
function lineStartMs(line) {
  const l = asMap(line);
  const cue = asMap(l.cueRange || l.cue_range);
  const candidates = [
    cue.startTimeMilliseconds,
    cue.startTimeMs,
    l.startTimeMilliseconds,
    l.startTimeMs,
    l.startTime,
  ];
  for (let i = 0; i < candidates.length; i++) {
    const v = candidates[i];
    if (v !== undefined && v !== null && v !== '') {
      const n = Number(v);
      if (isFinite(n) && n >= 0) return { ok: true, ms: n };
    }
  }
  return { ok: false, ms: 0 };
}
function sideTextFromRow(row, kind) {
  const r = asMap(row);
  const names = kind === 'translated'
    ? ['translatedLyricLine', 'translationLine', 'translatedLyric', 'translatedText',
      'translation', 'translatedLyrics']
    : ['romajiLine', 'romanizedLyricLine', 'romanizedLyric', 'romaji', 'romanizedText',
      'romanization', 'romanizedLyrics'];
  for (let i = 0; i < names.length; i++) {
    const v = r[names[i]];
    if (v === undefined || v === null) continue;
    const s = cleanLines(txt(v));
    if (s) return s.replace(/\r?\n/g, ' / ');
  }
  return '';
}
function buildTimedLrc(data, withRomaji) {
  const rows = asList(asMap(data).timedLyricsData);
  const lines = [];
  const transLines = [];
  const romaLines = [];
  let hasCue = false;
  let missingCue = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = asMap(rows[i]);
    const textRaw = row.lyricLine !== undefined ? row.lyricLine : row.text;
    const text = toStr(textRaw).replace(/\r/g, '').trim();
    const st = lineStartMs(row);
    if (!st.ok) { missingCue++; continue; }
    hasCue = true;
    if (!text) continue;
    const ts = formatLrcTime(st.ms);
    lines.push({ ms: st.ms, text: text });
    const tr = sideTextFromRow(row, 'translated');
    if (tr) transLines.push({ ms: st.ms, text: ts + tr });
    if (withRomaji) {
      const rm = sideTextFromRow(row, 'romaji');
      if (rm) romaLines.push({ ms: st.ms, text: ts + rm });
    }
  }
  if (!hasCue) {
    return {
      hasCue: false,
      lrc: '',
      translated: '',
      romaji: '',
      staticLines: staticLinesFromTimed(data),
      rowCount: rows.length,
      lineCount: 0,
      missingCue: missingCue,
    };
  }
  lines.sort(function (a, b) { return a.ms - b.ms; });
  transLines.sort(function (a, b) { return a.ms - b.ms; });
  romaLines.sort(function (a, b) { return a.ms - b.ms; });
  return {
    hasCue: true,
    lrc: lines.map(function (x) { return formatLrcTime(x.ms) + x.text; }).join('\n'),
    translated: transLines.map(function (x) { return x.text; }).join('\n'),
    romaji: romaLines.map(function (x) { return x.text; }).join('\n'),
    staticLines: [],
    rowCount: rows.length,
    lineCount: lines.length,
    missingCue: missingCue,
  };
}
function staticLinesFromTimed(data) {
  const rows = asList(asMap(data).timedLyricsData);
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const row = asMap(rows[i]);
    const raw = row.lyricLine !== undefined ? row.lyricLine : row.text;
    const t = toStr(raw).replace(/\r/g, '').trim();
    if (t) out.push(t);
  }
  return out;
}
function staticLyricsFromBrowse(res) {
  const shelf = findFirstObject(res, ['musicDescriptionShelfRenderer'], 14);
  if (!shelf) return '';
  let text = cleanLines(txt(shelf.description));
  if (!text) text = cleanLines(txt(shelf));
  return text;
}
function staticToPlainText(text) {
  // 静态歌词没有官方时间轴：返回纯文本（不带任何 [mm:ss] 估算时间戳），
  // 宿主 LrcParser 解析不到时间行时会按静态文本展示，避免伪造时间轴导致高亮漂移。
  const lines = toStr(text).replace(/\r/g, '').split('\n')
    .map(function (s) { return s.trim(); })
    .filter(function (s) { return !!s; });
  return lines.join('\n');
}
async function fetchLyric(id, withRomaji) {
  const wantRomaji = withRomaji === true || withRomaji === 1 || withRomaji === '1'
    || withRomaji === 'true';
  const rawId = rawFor(id, 'v');
  if (!rawId) return emptyLyric('曲目 ID 已失效，请重新搜索或刷新列表');
  let info = watchCache[rawId];
  if (!info || Date.now() - info.ts > 10 * 60 * 1000) {
    info = await fetchWatchNext(rawId);
  }
  const lyricsId = toStr(info && info.lyricsId || '');
  if (!lyricsId) {
    return emptyLyric('该歌曲暂无歌词');
  }
  const diag = {
    id: id,
    lyricsId: lyricsId,
    mobile: '未请求',
    web: '未请求',
    error: '',
    timedRows: 0,
    timedLines: 0,
  };
  let mobileRes = null;
  let timedData = null;
  try {
    mobileRes = await ytApi('browse', { browseId: lyricsId }, { mobile: true, noAuth: true });
    diag.mobile = 'ok';
    try {
      timedData = timedLyricsDataFrom(mobileRes);
    } catch (pe) {
      diag.error = 'timedLyricsData 解析异常：' + shortMsg(pe);
    }
  } catch (e) {
    diag.mobile = 'error: ' + shortMsg(e);
    diag.error = 'mobile browse 失败：' + shortMsg(e);
  }
  let timedResult = null;
  if (timedData) {
    diag.timedRows = asList(asMap(timedData).timedLyricsData).length;
    try {
      timedResult = buildTimedLrc(timedData, wantRomaji);
      diag.timedLines = timedResult.lineCount;
      if (timedResult.hasCue && timedResult.lrc) {
        const hasTranslated = !!timedResult.translated;
        const hasRomaji = wantRomaji && !!timedResult.romaji;
        let timelyMsg = '';
        if (!hasTranslated && wantRomaji && !hasRomaji) {
          timelyMsg = 'YouTube Music 官方歌词未提供翻译或罗马音';
        } else if (!hasTranslated && wantRomaji) {
          timelyMsg = 'YouTube Music 官方歌词未提供翻译';
        } else if (wantRomaji && !hasRomaji) {
          timelyMsg = 'YouTube Music 官方歌词未提供罗马音';
        }
        return {
          lrc: timedResult.lrc,
          translated: timedResult.translated || '',
          romaji: hasRomaji ? timedResult.romaji : '',
          yrc: '',
          ytlrc: '',
          yromalrc: '',
          message: timelyMsg,
        };
      }
      diag.error = diag.timedRows
        ? 'timedLyricsData 缺少有效时间轴（cueRange）'
        : 'timedLyricsData 为空';
    } catch (pe2) {
      diag.error = 'timed lyrics 构建异常：' + shortMsg(pe2);
    }
  } else if (!diag.error) {
    diag.error = '未找到 timedLyricsData';
  }
  let staticText = '';
  if (timedData) staticText = staticLinesFromTimed(timedData).join('\n');
  if (!staticText && mobileRes) staticText = staticLyricsFromBrowse(mobileRes);
  if (!staticText) {
    try {
      const webRes = await ytApi('browse', { browseId: lyricsId }, { noAuth: true });
      diag.web = 'ok';
      staticText = staticLyricsFromBrowse(webRes);
      if (!staticText && !diag.error) diag.error = 'web browse 未找到静态歌词';
    } catch (e2) {
      diag.web = 'error: ' + shortMsg(e2);
      if (!diag.error) diag.error = 'web browse 失败：' + shortMsg(e2);
    }
  } else if (diag.web === '未请求') {
    diag.web = 'skipped（已从移动端取得静态文本）';
  }
  staticText = cleanLines(staticText);
  if (diag.error) {
    hostLog('lyric timed 解析异常/回退 id=' + id + ' lyricsId=' + lyricsId
      + ' mobile=' + diag.mobile + ' web=' + diag.web
      + ' error=' + diag.error
      + ' timedRows=' + diag.timedRows + ' timedLines=' + diag.timedLines
      + ' fallback=' + (staticText ? 'static' : 'none'));
  }
  if (!staticText) {
    return emptyLyric(diag.error ? ('该歌曲暂无可用歌词（' + diag.error + '）') : '该歌曲暂无歌词');
  }
  const lrc = staticToPlainText(staticText);
  if (!lrc) return emptyLyric('该歌曲暂无歌词');
  return {
    lrc: lrc,
    translated: '',
    romaji: '',
    yrc: '',
    ytlrc: '',
    yromalrc: '',
    message: '仅静态歌词：YouTube Music 未提供时间轴，已按原文静态展示（未估算时间轴，不含翻译或罗马音）',
  };
}

// ---------------- 发现 / 推荐 / 榜单 ----------------
async function fetchHome() {
  if (homepageCache.value && Date.now() - homepageCache.ts < 5 * 60 * 1000) {
    return homepageCache.value;
  }
  const res = await ytApi('browse', { browseId: 'FEmusic_home' });
  const shelves = collectShelfData(res);
  const value = { res: res, shelves: shelves };
  homepageCache.ts = Date.now();
  homepageCache.value = value;
  return value;
}
function dedupeRawTracks(list) {
  const out = [];
  const seen = {};
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    if (!r || !r.videoId || seen[r.videoId]) continue;
    seen[r.videoId] = true;
    out.push(r);
  }
  return out;
}
function tracksFromShelves(shelves) {
  const raw = [];
  for (let i = 0; i < shelves.length; i++) {
    const tracks = asList(asMap(shelves[i].data).tracks);
    for (let j = 0; j < tracks.length; j++) raw.push(tracks[j]);
  }
  return dedupeRawTracks(raw);
}
function playlistsFromShelves(shelves) {
  const out = [];
  const seen = {};
  for (let i = 0; i < shelves.length; i++) {
    const pls = asList(asMap(shelves[i].data).playlists);
    for (let j = 0; j < pls.length; j++) {
      const p = pls[j];
      if (!p || !p.rawPlaylistId || seen[p.rawPlaylistId]) continue;
      seen[p.rawPlaylistId] = true;
      out.push(p);
    }
  }
  return out;
}
function updateFrequencyFor(title, name) {
  const s = clean((title || '') + ' ' + (name || ''));
  if (/每日|每天|daily|day|trending|趋势|今日/i.test(s)) return '每日更新';
  if (/每周|weekly|week/i.test(s)) return '每周更新';
  if (/每月|monthly|month/i.test(s)) return '每月更新';
  return '持续更新';
}
async function fetchCharts(force) {
  if (!force && chartsCache.value && Date.now() - chartsCache.ts < 5 * 60 * 1000) {
    return chartsCache.value;
  }
  let res = await ytApi('browse', { browseId: 'FEmusic_charts', formData: { selectedValues: ['ZZ'] } });
  let shelves = collectShelfData(res);
  if (!shelves.length) {
    try {
      const res2 = await ytApi('browse', { browseId: 'FEmusic_charts' });
      const shelves2 = collectShelfData(res2);
      if (shelves2.length) { res = res2; shelves = shelves2; }
    } catch (e) {
      hostLog('charts.list 无 formData 回退失败：' + shortMsg(e));
    }
  }
  const entries = [];
  const seen = {};
  for (let i = 0; i < shelves.length; i++) {
    const sh = shelves[i];
    const title = clean(sh.data.title || '');
    const pls = asList(sh.data.playlists);
    for (let j = 0; j < pls.length; j++) {
      const p = pls[j];
      if (!p || !p.rawPlaylistId || seen[p.rawPlaylistId]) continue;
      // 过滤 Radio / 自动混音，它们不是稳定可浏览的榜单歌单。
      if (/^(RDAMVM|RDEM|RDAT|RDAO)/.test(p.rawPlaylistId)) continue;
      seen[p.rawPlaylistId] = true;
      entries.push({
        raw: p,
        sectionTitle: title || p.name || 'YouTube Music 榜单',
        updateFrequency: updateFrequencyFor(title, p.name),
      });
    }
  }
  const value = { res: res, shelves: shelves, entries: entries };
  chartsCache.ts = Date.now();
  chartsCache.value = value;
  return value;
}
async function recommendDaily() {
  let tracks = [];
  let lastErr = null;
  try {
    const home = await fetchHome();
    tracks = tracksFromShelves(home.shelves);
  } catch (e) {
    lastErr = e;
    hostLog('recommend.daily 首页获取失败：' + shortMsg(e));
  }
  if (!tracks.length) {
    try {
      const charts = await fetchCharts(true);
      if (charts.entries.length) {
        const raw = charts.entries[0].raw;
        const detail = await fetchPlaylistRawDetail(raw.rawPlaylistId, 20);
        tracks = detail.tracks;
      }
    } catch (e2) {
      lastErr = e2;
      hostLog('recommend.daily 榜单回退失败：' + shortMsg(e2));
    }
  }
  if (!tracks.length) {
    if (lastErr) throw lastErr;
    throw yerr('暂时无法获取每日推荐歌曲，请稍后重试', 'empty');
  }
  return dtoTracks(tracks.slice(0, 30));
}
async function recommendPlaylists() {
  let raw = [];
  let lastErr = null;
  try {
    const home = await fetchHome();
    raw = playlistsFromShelves(home.shelves);
  } catch (e) {
    lastErr = e;
    hostLog('recommend.playlists 首页获取失败：' + shortMsg(e));
  }
  if (raw.length < 6) {
    try {
      const charts = await fetchCharts(false);
      for (let i = 0; i < charts.entries.length && raw.length < 20; i++) {
        const p = charts.entries[i].raw;
        let exists = false;
        for (let k = 0; k < raw.length; k++) {
          if (raw[k].rawPlaylistId === p.rawPlaylistId) { exists = true; break; }
        }
        if (!exists) raw.push(p);
      }
    } catch (e2) {
      if (!lastErr) lastErr = e2;
      hostLog('recommend.playlists 榜单补齐失败：' + shortMsg(e2));
    }
  }
  const out = [];
  const seen = {};
  for (let i = 0; i < raw.length && out.length < 24; i++) {
    const p = raw[i];
    if (!p || seen[p.rawPlaylistId]) continue;
    seen[p.rawPlaylistId] = true;
    const dto = dtoPlaylist(p);
    if (dto) out.push(dto);
  }
  if (!out.length) {
    if (lastErr) throw lastErr;
    throw yerr('暂时无法获取推荐歌单，请稍后重试', 'empty');
  }
  return out;
}

// ---------------- 歌单 ----------------
function normalizePlaylistRawId(raw) {
  let r = clean(toStr(raw));
  if (r.indexOf('VL') === 0) r = r.slice(2);
  return r;
}
function findPlaylistHeader(response) {
  const editable = findFirstObject(response, ['musicEditablePlaylistDetailHeaderRenderer'], 10);
  let innerTitle = '';
  let innerThumb = '';
  if (editable) {
    innerTitle = clean(txt(editable.title));
    innerThumb = thumbFrom(editable);
    const h = findFirstObject(editable, ['musicDetailHeaderRenderer', 'musicResponsiveHeaderRenderer'], 5);
    if (h) {
      const out = asMap(h);
      if (!out.__wrapperTitle && innerTitle) out.__wrapperTitle = innerTitle;
      if (!thumbFrom(out) && innerThumb) out.__wrapperThumb = innerThumb;
      return out;
    }
  }
  const direct = findFirstObject(response, ['musicDetailHeaderRenderer', 'musicResponsiveHeaderRenderer'], 12);
  return asMap(direct);
}
function headerArtistName(header) {
  const h = asMap(header);
  const face = clean(txt(dig(h, ['facepile', 'avatarStackViewModel', 'text'])));
  if (face) return face;
  const faceContent = clean(toStr(dig(h, ['facepile', 'avatarStackViewModel', 'text', 'content']) || ''));
  if (faceContent) return faceContent;
  const strap = clean(txt(h.straplineTextOne));
  if (strap) return strap;
  const subtitleRuns = runsOf(h.subtitle);
  const meta = parseMetaRuns(subtitleRuns, {});
  if (meta.artists.length) {
    return meta.artists.map(function (a) { return a.name; }).join(' / ');
  }
  const segs = segmentsOf(subtitleRuns);
  for (let i = 0; i < segs.length; i++) {
    const s = clean(segs[i].map(function (r) { return txt(r); }).join(' '));
    if (!s || isTypeLabel(s)) continue;
    if (/^\d[\d,.\s]*(?:songs?|tracks?|videos?|首|曲)/i.test(s)) continue;
    if (/^(playlist|歌单|updated|更新|public|公开)$/i.test(s)) continue;
    return s;
  }
  return '';
}
function parsePlaylistHeader(response) {
  const header = findPlaylistHeader(response);
  let name = clean(txt(header.title));
  if (!name) name = clean(toStr(header.__wrapperTitle || ''));
  if (!name) {
    const editable = findFirstObject(response, ['musicEditablePlaylistDetailHeaderRenderer'], 10);
    if (editable) name = clean(txt(editable.title));
  }
  let cover = thumbFrom(header);
  if (!cover) cover = clean(toStr(header.__wrapperThumb || ''));
  let trackCount = countFromSubtitle(header.secondSubtitle);
  if (!trackCount) {
    const subtitleRuns = runsOf(header.subtitle);
    for (let i = 0; i < subtitleRuns.length; i++) {
      const t = clean(txt(subtitleRuns[i]));
      if (t && /songs?|tracks?|首|曲目/i.test(t)) {
        trackCount = parseCountText(t);
        if (trackCount) break;
      }
    }
  }
  const creatorName = headerArtistName(header) || 'YouTube Music';
  let description = '';
  const shelf = findFirstObject(header, ['musicDescriptionShelfRenderer'], 5);
  if (shelf) description = cleanLines(txt(shelf.description));
  const owned = !!findFirstObject(response, ['musicEditablePlaylistDetailHeaderRenderer'], 10);
  return {
    name: name,
    coverUrl: cover,
    creatorName: creatorName,
    trackCount: trackCount,
    description: description,
    hasHeader: !!Object.keys(header).length || !!name,
    owned: owned,
  };
}
function rawTrackFromShelfItem(item, fallback) {
  const it = asMap(item);
  if (it.musicResponsiveListItemRenderer) {
    return rawTrackFromMRLIR(it.musicResponsiveListItemRenderer, fallback);
  }
  if (it.musicTwoRowItemRenderer) {
    return rawTrackFromTwoRow(it.musicTwoRowItemRenderer, fallback);
  }
  if (it.musicMultiRowListItemRenderer) {
    const d = asMap(it.musicMultiRowListItemRenderer);
    const vid = videoIdFromRenderer(d);
    if (!vid) return null;
    const title = clean(txt(d.title) || '未知歌曲');
    const subRuns = asList(dig(d, ['subtitle', 'runs']));
    const meta = parseMetaRuns(subRuns, fallback || {});
    return cacheTrack({
      videoId: vid,
      name: title,
      artists: meta.artists,
      albumId: meta.albumId || 0,
      albumName: meta.albumName || '',
      coverUrl: extractThumb(d),
      durationMs: meta.durationMs || 0,
    });
  }
  return null;
}
function tracksFromTrackShelves(response, fallback) {
  const tracks = [];
  let token = '';
  walkShelves(response, function (kind, shelf) {
    if (kind !== 'musicShelfRenderer' && kind !== 'musicPlaylistShelfRenderer') return;
    const items = shelfContents(kind, shelf);
    for (let i = 0; i < items.length; i++) {
      const it = asMap(items[i]);
      if (it.continuationItemRenderer) continue;
      const raw = rawTrackFromShelfItem(it, fallback);
      if (raw) tracks.push(raw);
    }
    if (!token) {
      token = tokenFromNode(asMap(shelf).continuations || [], 0);
      if (!token) token = tokenFromNode(items, 0);
    }
  });
  return { tracks: tracks, token: token };
}
const MAX_PLAYLIST_PAGES = 1000;
function playlistFetchLimit(maxTracks) {
  if (maxTracks === undefined || maxTracks === null) return Infinity;
  const n = Number(maxTracks);
  if (!isFinite(n)) return Infinity;
  const i = Math.floor(n);
  return i > 0 ? i : Infinity;
}
function playlistOwnedFromMenuItem(renderer, rawId) {
  const menuItems = asList(dig(asMap(renderer), ['menu', 'menuRenderer', 'items']));
  let matched = false;
  function scan(node, depth) {
    if (matched || !node || typeof node !== 'object' || depth > 12) return;
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length && !matched; i++) scan(node[i], depth + 1);
      return;
    }
    for (const k in node) {
      if (!Object.prototype.hasOwnProperty.call(node, k)) continue;
      const v = node[k];
      if ((k === 'playlistEditorEndpoint' || k === 'playlistEditEndpoint') && v && typeof v === 'object') {
        const pid = toStr(dig(v, ['playlistId']) || '');
        if (pid === rawId) { matched = true; return; }
      }
      if (v && typeof v === 'object') scan(v, depth + 1);
      if (matched) return;
    }
  }
  scan(menuItems, 0);
  return matched;
}
function isNewPlaylistLibraryTile(renderer) {
  const t = titleOfRenderer(renderer).toLowerCase();
  if (!t) return false;
  return /new playlist|create playlist|新建歌单|创建歌单|新建播放列表|建立播放清单|新增播放列表|新規プレイリスト/.test(t);
}
function shelfContinuationToken(shelf) {
  const s = asMap(shelf);
  return tokenFromNode(s.continuations || [], 0)
    || tokenFromNode(s.items || [], 0)
    || tokenFromNode(s.contents || [], 0);
}
async function fetchLikedPlaylistHeader(force) {
  if (!force && likedHeaderCache.value && Date.now() - likedHeaderCache.ts < 2 * 60 * 1000) {
    return likedHeaderCache.value;
  }
  const res = await ytApi('browse', { browseId: 'VLLM' });
  const header = parsePlaylistHeader(res);
  if (header.hasHeader || header.name || header.coverUrl || header.trackCount) {
    likedHeaderCache.value = header;
    likedHeaderCache.ts = Date.now();
  }
  return header;
}
async function fetchAccountPlaylistsRaw(acc, targetCount) {
  const result = { items: [], likedRaw: null };
  const seen = {};
  const seenTokens = {};
  const label = '账号歌单';
  let res = await ytApi('browse', { browseId: 'FEmusic_liked_playlists' });
  const shelf = findFirstObject(asMap(res), ['gridRenderer', 'musicShelfRenderer'], 16);
  if (!shelf) {
    const emptyText = libraryEmptyText(res);
    if (emptyText || isLibraryEmptyShell(res)) {
      hostLog('playlist.user 账号歌单为空：' + (emptyText || '账号没有歌单').slice(0, 120));
      return result;
    }
    throw yerr('读取账号歌单失败：接口未返回可解析的列表数据，请稍后重试', 'parse');
  }
  function collectContents(contents) {
    const list = asList(contents);
    let recognized = 0;
    let unknown = 0;
    let token = '';
    for (let i = 0; i < list.length; i++) {
      const it = asMap(list[i]);
      if (it.continuationItemRenderer) {
        if (!token) token = tokenFromNode(it, 0);
        continue;
      }
      let renderer = null;
      let raw = null;
      if (it.musicTwoRowItemRenderer) {
        renderer = asMap(it.musicTwoRowItemRenderer);
        raw = rawPlaylistFromTwoRow(renderer);
      } else if (it.musicResponsiveListItemRenderer) {
        renderer = asMap(it.musicResponsiveListItemRenderer);
        raw = rawPlaylistFromMRLIR(renderer);
      } else if (Array.isArray(it.items)) {
        const nested = asList(it.items);
        for (let j = 0; j < nested.length; j++) {
          const ni = asMap(nested[j]);
          if (ni.musicTwoRowItemRenderer || ni.musicResponsiveListItemRenderer) {
            const r = asMap(ni.musicTwoRowItemRenderer || ni.musicResponsiveListItemRenderer);
            const nr = ni.musicTwoRowItemRenderer ? rawPlaylistFromTwoRow(r) : rawPlaylistFromMRLIR(r);
            if (nr && nr.rawPlaylistId === 'LM' && !result.likedRaw) result.likedRaw = nr;
            else if (nr && !seen[nr.rawPlaylistId]) {
              seen[nr.rawPlaylistId] = true;
              const ownedN = playlistOwnedFromMenuItem(r, nr.rawPlaylistId);
              nr.kind = ownedN ? 'created' : 'collected';
              nr.subscribed = !ownedN;
              if (ownedN && (!nr.creatorName || nr.creatorName === 'YouTube Music') && acc && acc.nickname) nr.creatorName = acc.nickname;
              accountPlaylistMeta[nr.rawPlaylistId] = { kind: nr.kind, subscribed: nr.subscribed, name: nr.name, creatorName: nr.creatorName };
              result.items.push(nr);
              recognized++;
            }
          }
        }
        continue;
      } else {
        unknown++;
        continue;
      }
      if (!raw) {
        if (isNewPlaylistLibraryTile(renderer)) continue;
        unknown++;
        continue;
      }
      if (raw.rawPlaylistId === 'LM') {
        if (!result.likedRaw) result.likedRaw = raw;
        continue;
      }
      if (seen[raw.rawPlaylistId]) continue;
      seen[raw.rawPlaylistId] = true;
      const owned = playlistOwnedFromMenuItem(renderer, raw.rawPlaylistId);
      raw.kind = owned ? 'created' : 'collected';
      raw.subscribed = !owned;
      if (owned && (!raw.creatorName || raw.creatorName === 'YouTube Music') && acc && acc.nickname) {
        raw.creatorName = acc.nickname;
      }
      accountPlaylistMeta[raw.rawPlaylistId] = {
        kind: raw.kind, subscribed: raw.subscribed, name: raw.name, creatorName: raw.creatorName,
      };
      result.items.push(raw);
      recognized++;
    }
    return { recognized: recognized, unknown: unknown, token: token };
  }
  const firstContents = shelf.items !== undefined ? asList(shelf.items) : asList(shelf.contents);
  const first = collectContents(firstContents);
  if (first.unknown > 0 && first.recognized === 0) {
    throw yerr('读取账号歌单失败：接口返回的节点无法识别，请稍后重试', 'parse');
  }
  let token = first.token || shelfContinuationToken(shelf);
  let pages = 0;
  while (token && result.items.length < targetCount) {
    if (seenTokens[token]) {
      hostLog('playlist.user 分页异常：续页标记重复');
      throw yerr('读取账号歌单分页失败：续页标记重复，请稍后重试', 'parse');
    }
    if (pages >= MAX_PLAYLIST_PAGES) {
      hostLog('playlist.user 分页超过上限 pages=' + pages);
      throw yerr('读取账号歌单分页未完成（分页过多），请稍后重试', 'parse');
    }
    seenTokens[token] = true;
    pages++;
    let pageRes;
    try {
      pageRes = await ytApi('browse', { continuation: token });
    } catch (e) {
      hostLog('playlist.user 分页失败 page=' + pages + '：' + shortMsg(e));
      if (e && e.authInvalid) throw e;
      throw yerr('读取账号歌单分页失败（第 ' + (pages + 1) + ' 页），请稍后重试：' + shortMsg(e), (e && e.ytTag) || 'network');
    }
    const cp = extractContinuationPayload(pageRes);
    const page = collectContents(cp.items);
    token = cp.token || page.token || '';
    if (page.unknown > 0 && page.recognized === 0) {
      hostLog('playlist.user 分页节点无法识别 page=' + pages);
      throw yerr('读取账号歌单分页失败：接口返回的节点无法识别，请稍后重试', 'parse');
    }
    if (page.recognized === 0 && page.unknown === 0 && token) {
      hostLog('playlist.user 分页异常：后续页为空但仍有续页标记 page=' + pages);
      throw yerr('读取账号歌单分页异常（后续页为空），请稍后重试', 'parse');
    }
    if (page.recognized === 0 && !token) break;
  }
  if (token && result.items.length < targetCount) {
    hostLog('playlist.user 分页未完成：已收集=' + result.items.length + ' 目标=' + targetCount);
    throw yerr('读取账号歌单分页未完成（数据未加载完整），请稍后重试', 'parse');
  }
  return result;
}
async function buildLikedPlaylistRaw(acc, gridLikedRaw) {
  const grid = asMap(gridLikedRaw);
  const raw = {
    rawPlaylistId: 'LM',
    name: '喜欢的歌曲',
    coverUrl: toStr(grid.coverUrl || ''),
    creatorName: acc && acc.nickname ? acc.nickname : 'YouTube Music',
    trackCount: toInt(grid.trackCount, 0),
    kind: 'liked',
    subscribed: false,
  };
  try {
    const h = await fetchLikedPlaylistHeader(false);
    if (h) {
      if (h.coverUrl) raw.coverUrl = h.coverUrl;
      if (h.trackCount) raw.trackCount = h.trackCount;
    }
  } catch (e) {
    if (e && e.authInvalid) throw e;
    hostLog('playlist.user 读取喜欢的歌曲歌单信息失败：' + shortMsg(e));
    throw yerr('读取“喜欢的歌曲”歌单信息失败，请稍后重试：' + shortMsg(e), (e && e.ytTag) || 'network');
  }
  accountPlaylistMeta['LM'] = {
    kind: 'liked', subscribed: false, name: raw.name, creatorName: raw.creatorName,
  };
  return raw;
}
async function playlistUser(params) {
  const p = asMap(params);
  const offset = Math.max(0, toInt(p.offset, 0));
  const limit = Math.max(1, Math.min(200, toInt(p.limit, 100)));
  const acc = await requireLoginAccount('读取账号歌单');
  const accountTarget = Math.max(0, offset + limit - 1);
  const lib = await fetchAccountPlaylistsRaw(acc, accountTarget);
  const likedRaw = await buildLikedPlaylistRaw(acc, lib.likedRaw);
  const combined = [likedRaw].concat(lib.items);
  const dtos = [];
  for (let i = offset; i < combined.length && i < offset + limit; i++) {
    const d = dtoPlaylist(combined[i]);
    if (d) dtos.push(d);
  }
  hostLog('playlist.user 加载成功：liked + 账号歌单=' + lib.items.length + '，返回=' + dtos.length);
  return dtos;
}
async function playlistLikedIds() {
  await requireLoginAccount('读取喜欢的歌曲');
  if (likedIdsCache.ids && Date.now() - likedIdsCache.ts < 60 * 1000) {
    return likedIdsCache.ids.slice();
  }
  const detail = await fetchPlaylistRawDetail('LM');
  const out = [];
  const seen = {};
  for (let i = 0; i < detail.tracks.length; i++) {
    const vid = detail.tracks[i] && detail.tracks[i].videoId;
    if (!vid) continue;
    const n = idFor('v', vid);
    if (!n || seen[n]) continue;
    seen[n] = true;
    out.push(n);
  }
  likedIdsCache.ids = out;
  likedIdsCache.ts = Date.now();
  hostLog('playlist.likedIds 加载成功：' + out.length + ' 首');
  return out.slice();
}
function parseLikeValue(v) {
  if (v === undefined || v === null) return true;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  const s = toStr(v).trim().toLowerCase();
  if (s === 'false' || s === '0' || s === 'no' || s === 'unlike') return false;
  return true;
}
function applyLocalLikeState(id, videoId, liked) {
  if (likedIdsCache.ids) {
    const next = likedIdsCache.ids.filter(function (x) { return x !== id; });
    if (liked) next.unshift(id);
    likedIdsCache.ids = next;
    likedIdsCache.ts = Date.now();
  }
  const cached = playlistCache['LM'];
  if (!cached) return;
  if (!liked) {
    const before = cached.tracks.length;
    cached.tracks = cached.tracks.filter(function (t) { return t && t.videoId !== videoId; });
    if (before !== cached.tracks.length && cached.rawPlaylist) {
      const tc = toInt(cached.rawPlaylist.trackCount, 0);
      cached.rawPlaylist.trackCount = tc > 0 ? Math.max(0, tc - 1) : cached.tracks.length;
    }
    return;
  }
  const existing = cached.tracks.some(function (t) { return t && t.videoId === videoId; });
  if (existing) return;
  const rawTrack = trackCache[videoId];
  if (rawTrack && cached.complete) {
    cached.tracks.unshift(rawTrack);
    if (cached.rawPlaylist) {
      const tc = toInt(cached.rawPlaylist.trackCount, 0);
      cached.rawPlaylist.trackCount = tc > 0 ? tc + 1 : cached.tracks.length;
    }
  } else {
    delete playlistCache['LM'];
  }
}
async function likeSet(idValue, likeValue) {
  const id = toInt(idValue, 0);
  const liked = parseLikeValue(likeValue);
  await requireLoginAccount(liked ? '喜欢歌曲' : '取消喜欢歌曲');
  const videoId = id > 0 ? rawFor(id, 'v') : '';
  if (!videoId) {
    throw yerr('歌曲不可用或歌曲 ID 已失效，请重新搜索后再试', 'unavailable');
  }
  const endpoint = liked ? 'like/like' : 'like/removelike';
  let res;
  try {
    res = await ytApi(endpoint, { target: { videoId: videoId } });
  } catch (e) {
    if (e && e.authInvalid) throw e;
    const detail = msgOf(e);
    if (/video not found|not found|unavailable|private|removed|invalid.*video|video.*invalid|blocked|not available|available in your country|copyright|不可用|下架|不存在|无权访问|版权|地区/i.test(detail)) {
      hostLog('like.set 歌曲不可用或已下架 videoId=' + videoId + '，liked=' + liked + '：' + shortMsg(e));
      throw yerr('歌曲不可用或已下架，无法' + (liked ? '喜欢' : '取消喜欢') + '：' + shortMsg(e), 'unavailable');
    }
    hostLog('like.set 失败 videoId=' + videoId + '，liked=' + liked + '：' + shortMsg(e));
    throw yerr((liked ? '喜欢歌曲' : '取消喜欢歌曲') + '失败，请稍后重试：' + shortMsg(e), (e && e.ytTag) || 'api');
  }
  if (findFirstObject(asMap(res), ['showEngagementPanelEndpoint'], 10)) {
    hostLog('like.set 响应要求账号验证 videoId=' + videoId + '，liked=' + liked);
    throw yerr('YouTube Music 要求先完成账号验证才能' + (liked ? '喜欢' : '取消喜欢') + '歌曲，请在官方客户端完成验证后重试', 'api');
  }
  applyLocalLikeState(id, videoId, liked);
  hostLog('like.set 成功 videoId=' + videoId + '，liked=' + liked);
  return { ok: true, id: id, liked: liked };
}
async function fetchPlaylistRawDetail(rawInput, maxTracks) {
  const raw = normalizePlaylistRawId(rawInput);
  if (!raw) throw yerr('歌单 ID 无效', 'input');
  const limit = playlistFetchLimit(maxTracks);
  const cached = playlistCache[raw];
  if (cached && Date.now() - cached.ts < 2 * 60 * 1000
    && (cached.complete || cached.tracks.length >= limit)) {
    return cached;
  }
  const browseId = raw.indexOf('VL') === 0 ? raw : 'VL' + raw;
  const res = await ytApi('browse', { browseId: browseId });
  const header = parsePlaylistHeader(res);
  const parsed = tracksFromTrackShelves(res, {
    albumName: '',
  });
  const tracks = [];
  const seenVid = {};
  function addTracks(list) {
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (!t || !t.videoId || seenVid[t.videoId]) continue;
      seenVid[t.videoId] = true;
      tracks.push(t);
    }
  }
  addTracks(parsed.tracks);
  let token = parsed.token || '';
  let pages = 0;
  let complete = false;
  while (true) {
    if (!token) {
      complete = true;
      break;
    }
    if (tracks.length >= limit) {
      complete = false;
      break;
    }
    if (pages >= MAX_PLAYLIST_PAGES) {
      hostLog('playlist 分页超过上限 raw=' + raw + ' pages=' + pages + ' tracks=' + tracks.length);
      throw yerr('歌单分页过多，未能完整加载（已加载 ' + tracks.length + ' 首），请稍后重试', 'parse');
    }
    const prev = token;
    pages++;
    let res2;
    try {
      res2 = await ytApi('browse', { continuation: token });
    } catch (e) {
      hostLog('playlist 分页失败 raw=' + raw + ' page=' + pages + '：' + shortMsg(e));
      if (e && e.authInvalid) throw e;
      throw yerr('歌单分页加载失败（第 ' + (pages + 1) + ' 页），请稍后重试：' + shortMsg(e), (e && e.ytTag) || 'network');
    }
    const payload = extractContinuationPayload(res2);
    const pageTracks = [];
    let trackLikeCount = 0;
    for (let i = 0; i < payload.items.length; i++) {
      const it = asMap(payload.items[i]);
      if (it.continuationItemRenderer) continue;
      if (it.musicResponsiveListItemRenderer || it.musicTwoRowItemRenderer || it.musicMultiRowListItemRenderer) trackLikeCount++;
      const t = rawTrackFromShelfItem(payload.items[i], { albumName: '' });
      if (t) pageTracks.push(t);
    }
    if (trackLikeCount > 0 && pageTracks.length === 0) {
      hostLog('playlist 分页解析失败 raw=' + raw + ' page=' + pages + ' 曲目节点无法识别');
      throw yerr('歌单分页解析失败（第 ' + (pages + 1) + ' 页曲目无法识别），请稍后重试', 'parse');
    }
    const before = tracks.length;
    addTracks(pageTracks);
    const next = payload.token || '';
    if (!next) {
      complete = true;
      token = '';
      break;
    }
    if (next === prev) {
      hostLog('playlist 分页异常 raw=' + raw + ' 续页标记重复 page=' + pages);
      throw yerr('歌单分页异常（续页标记重复），请稍后重试', 'parse');
    }
    if (tracks.length === before && pageTracks.length === 0) {
      hostLog('playlist 分页异常 raw=' + raw + ' 第 ' + (pages + 1) + ' 页为空但仍有续页');
      throw yerr('歌单分页异常（第 ' + (pages + 1) + ' 页为空但仍有续页），请稍后重试', 'parse');
    }
    token = next;
  }
  if (!header.hasHeader && !tracks.length) {
    throw yerr('未找到该歌单（可能已删除、设为私密或当前账号无权访问）', 'not_found');
  }
  let name = raw === 'LM' ? '喜欢的歌曲' : header.name;
  let cover = header.coverUrl;
  if (!name) {
    for (let i = 0; i < tracks.length; i++) {
      if (tracks[i].albumName) { name = tracks[i].albumName; break; }
    }
  }
  if (!name) name = raw === 'LM' ? '喜欢的歌曲' : 'YouTube Music 歌单';
  if (!cover) {
    for (let i = 0; i < tracks.length; i++) {
      if (tracks[i].coverUrl) { cover = tracks[i].coverUrl; break; }
    }
  }
  const meta = accountPlaylistMeta[raw];
  let kind = 'other';
  let subscribed = false;
  let creatorName = header.creatorName || 'YouTube Music';
  if (raw === 'LM') {
    kind = 'liked';
    subscribed = false;
    if (meta && meta.creatorName) creatorName = meta.creatorName;
  } else if (meta) {
    kind = normalizePlaylistKind(meta.kind);
    subscribed = kind === 'collected';
    if (meta.creatorName && (!creatorName || creatorName === 'YouTube Music')) creatorName = meta.creatorName;
  } else if (header.owned) {
    kind = 'created';
  }
  const rawPlaylist = {
    rawPlaylistId: raw,
    name: name,
    coverUrl: cover,
    creatorName: creatorName,
    trackCount: header.trackCount || tracks.length,
    kind: kind,
    subscribed: subscribed,
  };
  const value = {
    ts: Date.now(),
    rawPlaylist: rawPlaylist,
    tracks: tracks,
    complete: complete,
  };
  playlistCache[raw] = value;
  return value;
}
async function playlistDetail(id) {
  const pid = toInt(id, 0);
  if (pid <= 0) throw yerr('歌单 ID 无效', 'input');
  const raw = rawFor(pid, 'p');
  if (!raw) throw yerr('歌单 ID 已失效，请重新搜索或刷新列表', 'stale');
  const detail = await fetchPlaylistRawDetail(raw);
  const info = dtoPlaylist(detail.rawPlaylist);
  if (info) info.trackCount = detail.rawPlaylist.trackCount || detail.tracks.length;
  return { info: info, tracks: dtoTracks(detail.tracks) };
}
async function playlistTracks(pidValue, offset, limit) {
  const pid = toInt(pidValue, 0);
  if (pid <= 0) throw yerr('歌单 ID 无效', 'input');
  const raw = rawFor(pid, 'p');
  if (!raw) throw yerr('歌单 ID 已失效，请重新搜索或刷新列表', 'stale');
  const off = Math.max(0, toInt(offset, 0));
  const lim = Math.max(1, Math.min(100, toInt(limit, 30)));
  const detail = await fetchPlaylistRawDetail(raw, off + lim);
  const slice = detail.tracks.slice(off, off + lim);
  const total = detail.rawPlaylist.trackCount || detail.tracks.length;
  const hasMore = !detail.complete ? true : (off + slice.length < detail.tracks.length);
  return { items: dtoTracks(slice), total: total, hasMore: hasMore };
}
async function hotPlaylists(offset, limit) {
  const off = Math.max(0, toInt(offset, 0));
  const lim = Math.max(1, Math.min(50, toInt(limit, 30)));
  let raw = [];
  try {
    const charts = await fetchCharts(false);
    for (let i = 0; i < charts.entries.length; i++) raw.push(charts.entries[i].raw);
  } catch (e) {
    hostLog('playlist.hot 榜单获取失败：' + shortMsg(e));
  }
  if (!raw.length) {
    try {
      const home = await fetchHome();
      raw = playlistsFromShelves(home.shelves);
    } catch (e2) {
      hostLog('playlist.hot 首页回退失败：' + shortMsg(e2));
    }
  }
  const out = [];
  const seen = {};
  for (let i = 0; i < raw.length; i++) {
    const p = raw[i];
    if (!p || !p.rawPlaylistId || seen[p.rawPlaylistId]) continue;
    seen[p.rawPlaylistId] = true;
    const dto = dtoPlaylist(p);
    if (dto) out.push(dto);
  }
  return out.slice(off, off + lim);
}
async function chartsList() {
  const charts = await fetchCharts(true);
  const out = [];
  for (let i = 0; i < charts.entries.length; i++) {
    const e = charts.entries[i];
    const dto = dtoPlaylist(e.raw);
    if (!dto) continue;
    if (e.sectionTitle && e.sectionTitle !== dto.name && dto.creatorName === 'YouTube Music') {
      // 榜单卡片作者保留 YouTube Music，不伪造额外来源；标题仍用于更新频率判断。
    }
    out.push({
      playlist: dto,
      updateFrequency: e.updateFrequency,
    });
  }
  if (!out.length) {
    throw yerr('暂时无法解析 YouTube Music 榜单数据，请稍后重试', 'empty');
  }
  return out;
}

// ---------------- 艺人 ----------------
function rawAlbumFromHeader(header, fallbackName, fallbackCover) {
  const h = asMap(header);
  let name = clean(txt(h.title));
  if (!name) name = clean(txt(h.titleText));
  if (!name) name = clean(toStr(fallbackName || '未知专辑'));
  const subtitleRuns = runsOf(h.subtitle);
  const subMeta = parseMetaRuns(subtitleRuns, {});
  const strapRuns = runsOf(h.straplineTextOne);
  const strapArtists = parseArtistsFromRuns(strapRuns);
  let artists = strapArtists.length ? strapArtists : subMeta.artists.map(function (a) { return a.name; });
  let artistName = artists.join(' / ');
  if (!artistName) {
    const segs = segmentsOf(subtitleRuns);
    for (let i = 0; i < segs.length; i++) {
      const s = clean(segs[i].map(function (r) { return txt(r); }).join(' '));
      if (!s || isTypeLabel(s)) continue;
      if (/^(album|single|ep|专辑|单曲)$/i.test(s)) continue;
      artistName = s;
      break;
    }
  }
  let year = subMeta.year || 0;
  if (!year) {
    const allHeaderText = clean(txt(h.subtitle) + ' ' + txt(h.secondSubtitle));
    const ym = allHeaderText.match(/\b(19|20)\d{2}\b/);
    if (ym) year = parseInt(ym[0], 10);
  }
  let trackCount = countFromSubtitle(h.secondSubtitle);
  let cover = thumbFrom(h);
  if (!cover) cover = clean(toStr(fallbackCover || ''));
  return {
    name: name,
    coverUrl: cover,
    artistName: artistName || '未知艺人',
    year: year,
    trackCount: trackCount,
    hasHeader: Object.keys(h).length > 0,
  };
}
async function artistDetail(id) {
  const aid = toInt(id, 0);
  if (aid <= 0) throw yerr('艺人 ID 无效', 'input');
  const raw = rawFor(aid, 'a');
  if (!raw) throw yerr('艺人 ID 已失效，请重新搜索或刷新列表', 'stale');
  const cached = artistCache[raw];
  if (cached && Date.now() - cached.ts < 10 * 60 * 1000) {
    return {
      artist: dtoArtist(cached.rawArtist),
      hotSongs: dtoTracks(cached.hotSongs),
    };
  }
  const browseId = raw.indexOf('MPLA') === 0 ? raw.slice(4) : raw;
  const res = await ytApi('browse', { browseId: browseId });
  let header = findFirstObject(res, ['musicImmersiveHeaderRenderer', 'musicVisualHeaderRenderer',
    'musicResponsiveHeaderRenderer'], 14);
  header = asMap(header);
  let name = clean(txt(header.title));
  if (!name) name = clean(txt(dig(header, ['title', 'runs', 0, 'text'])));
  if (!name) {
    const sub = findFirstObject(res, ['musicImmersiveHeaderRenderer', 'musicResponsiveHeaderRenderer'], 14);
    if (sub) name = clean(txt(sub.title));
  }
  const hasArtistHeader = !!name;
  let avatar = thumbFrom(header);
  if (!avatar) {
    const alt = findFirstObject(res, ['musicVisualHeaderRenderer'], 14);
    if (alt) avatar = thumbFrom(alt);
  }
  let briefDesc = '';
  const descShelf = findFirstObject(res, ['musicDescriptionShelfRenderer'], 14);
  if (descShelf) briefDesc = cleanLines(txt(descShelf.description)).slice(0, 2000);
  let songsBrowseId = '';
  const rawHot = [];
  let seenHot = {};
  const shelves = collectShelfData(res);
  for (let i = 0; i < shelves.length; i++) {
    const sh = shelves[i];
    const st = sh.data.title || '';
    if (!songsBrowseId) {
      const titleRuns = asList(runsOf(asMap(sh.shelf).title));
      for (let r = 0; r < titleRuns.length; r++) {
        const bid = browseIdOfRun(titleRuns[r]);
        if (/^VL(PL|OLAK|RDCL|LA)/.test(bid)) {
          // “Songs / 全部歌曲” shelf 的标题通常指向完整歌曲列表。
          if (/songs|全部|所有|歌曲|tracks/i.test(st) || sh.kind === 'musicShelfRenderer') {
            songsBrowseId = bid;
            break;
          }
        }
      }
    }
    const list = asList(sh.data.tracks);
    for (let j = 0; j < list.length && rawHot.length < 20; j++) {
      const t = list[j];
      if (!t || !t.videoId || seenHot[t.videoId]) continue;
      seenHot[t.videoId] = true;
      rawHot.push(t);
    }
  }
  if (!hasArtistHeader && !rawHot.length && !songsBrowseId) {
    throw yerr('未找到该艺人（可能已下架或当前地区不可用）', 'not_found');
  }
  if (!name) name = '未知艺人';
  const rawArtist = {
    channelId: raw,
    name: name.slice(0, 200),
    avatarUrl: avatar,
    briefDesc: briefDesc,
    albumCount: 0,
    mvCount: 0,
  };
  const cacheVal = {
    ts: Date.now(),
    rawArtist: rawArtist,
    hotSongs: rawHot,
    songsBrowseId: songsBrowseId,
  };
  artistCache[raw] = cacheVal;
  return {
    artist: dtoArtist(rawArtist),
    hotSongs: dtoTracks(rawHot),
  };
}
async function fetchBrowseTrackList(browseId, maxTracks) {
  const limit = Math.max(1, Math.min(500, toInt(maxTracks, 500)));
  const res = await ytApi('browse', { browseId: browseId });
  const parsed = tracksFromTrackShelves(res, {});
  const tracks = [];
  const seen = {};
  function add(list) {
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (!t || !t.videoId || seen[t.videoId]) continue;
      seen[t.videoId] = true;
      tracks.push(t);
    }
  }
  add(parsed.tracks);
  let token = parsed.token || '';
  let pages = 0;
  while (token && tracks.length < limit && pages < 20) {
    const prev = token;
    const res2 = await ytApi('browse', { continuation: token });
    const payload = extractContinuationPayload(res2);
    const pageTracks = [];
    for (let i = 0; i < payload.items.length; i++) {
      const t = rawTrackFromShelfItem(payload.items[i], {});
      if (t) pageTracks.push(t);
    }
    const before = tracks.length;
    add(pageTracks);
    pages++;
    if (!payload.token || payload.token === prev || tracks.length === before && !pageTracks.length) {
      token = '';
      break;
    }
    token = payload.token;
  }
  return { tracks: tracks, complete: !token };
}
async function artistSongs(id, offset, limit) {
  const aid = toInt(id, 0);
  if (aid <= 0) throw yerr('艺人 ID 无效', 'input');
  const raw = rawFor(aid, 'a');
  if (!raw) throw yerr('艺人 ID 已失效，请重新搜索或刷新列表', 'stale');
  const off = Math.max(0, toInt(offset, 0));
  const lim = Math.max(1, Math.min(100, toInt(limit, 30)));
  let info = artistCache[raw];
  if (!info || Date.now() - info.ts > 10 * 60 * 1000) {
    await artistDetail(aid);
    info = artistCache[raw];
  }
  if (info && info.songsBrowseId) {
    try {
      const listRes = await fetchBrowseTrackList(info.songsBrowseId, Math.min(500, off + lim));
      const slice = listRes.tracks.slice(off, off + lim);
      const hasMore = !listRes.complete && slice.length === lim;
      return {
        items: dtoTracks(slice),
        total: off + slice.length + (hasMore ? lim : 0),
        hasMore: hasMore,
      };
    } catch (e) {
      hostLog('artist.songs 歌曲列表获取失败：' + shortMsg(e));
      if (e && e.authInvalid) throw e;
      throw yerr('艺人歌曲列表加载失败，请稍后重试：' + shortMsg(e), (e && e.ytTag) || 'parse');
    }
  }
  const hot = asList(info && info.hotSongs);
  const slice = hot.slice(off, off + lim);
  return {
    items: dtoTracks(slice),
    total: hot.length,
    hasMore: off + slice.length < hot.length,
  };
}

// ---------------- 专辑 ----------------
async function albumDetail(id) {
  const bidNum = toInt(id, 0);
  if (bidNum <= 0) throw yerr('专辑 ID 无效', 'input');
  const raw = rawFor(bidNum, 'b');
  if (!raw) throw yerr('专辑 ID 已失效，请重新搜索或刷新列表', 'stale');
  if (!/^MPRE/.test(raw)) throw yerr('无效的专辑 ID', 'input');
  const res = await ytApi('browse', { browseId: raw });
  const headerObj = findFirstObject(res, ['musicDetailHeaderRenderer', 'musicResponsiveHeaderRenderer'], 14);
  const header = rawAlbumFromHeader(headerObj || {}, '', '');
  if (!header.hasHeader && !header.name) {
    // 没有 header 时再检查是否有可见曲目，避免把正常响应误判为不存在。
    const parsed0 = tracksFromTrackShelves(res, {});
    if (!parsed0.tracks.length) {
      throw yerr('未找到该专辑（可能已下架或当前地区不可用）', 'not_found');
    }
  }
  let albumName = header.name;
  if ((!albumName || albumName === '未知专辑')) {
    // 某些响应 header 在别处，兜底再查找一次。
    const h2 = findFirstObject(res, ['musicResponsiveHeaderRenderer'], 14);
    if (h2) {
      const tmp = rawAlbumFromHeader(h2, '', '');
      if (tmp.name && tmp.name !== '未知专辑') albumName = tmp.name;
    }
  }
  if (!albumName) albumName = '未知专辑';
  const parsed = tracksFromTrackShelves(res, {
    albumName: albumName,
    coverUrl: header.coverUrl,
  });
  const tracks = [];
  const seen = {};
  function add(list) {
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (!t || !t.videoId || seen[t.videoId]) continue;
      seen[t.videoId] = true;
      t.albumId = idFor('b', raw);
      t.albumName = albumName;
      if (!t.coverUrl) t.coverUrl = header.coverUrl;
      cacheTrack(t);
      tracks.push(t);
    }
  }
  add(parsed.tracks);
  let token = parsed.token || '';
  let pages = 0;
  while (token && tracks.length < 300 && pages < 15) {
    const prev = token;
    const res2 = await ytApi('browse', { continuation: token });
    const payload = extractContinuationPayload(res2);
    const pageTracks = [];
    for (let i = 0; i < payload.items.length; i++) {
      const t = rawTrackFromShelfItem(payload.items[i], { albumName: albumName, coverUrl: header.coverUrl });
      if (t) pageTracks.push(t);
    }
    const before = tracks.length;
    add(pageTracks);
    pages++;
    if (!payload.token || payload.token === prev || tracks.length === before && !pageTracks.length) {
      token = '';
      break;
    }
    token = payload.token;
  }
  if (!header.hasHeader && !tracks.length) {
    throw yerr('未找到该专辑（可能已下架或当前地区不可用）', 'not_found');
  }
  let cover = header.coverUrl;
  if (!cover) {
    for (let i = 0; i < tracks.length; i++) {
      if (tracks[i].coverUrl) { cover = tracks[i].coverUrl; break; }
    }
  }
  const albumDto = dtoAlbum({
    browseId: raw,
    name: albumName,
    coverUrl: cover,
    artistName: header.artistName || '未知艺人',
    // YouTube Music 只提供发行年份，不虚构具体日期，publishTimeMs 保持 0。
    publishTimeMs: 0,
  });
  return {
    album: albumDto,
    tracks: dtoTracks(tracks),
  };
}

// ---------------- 评论（只读浏览） ----------------
const commentCache = {};
function commentUserId(channelId, name) {
  const n = hash52(toStr(channelId || '') + '|' + toStr(name || ''));
  return n > 0 ? n : 1000001;
}
function parseCountMaybe(v) {
  if (typeof v === 'number') return Math.max(0, Math.floor(v));
  const s = clean(toStr(v));
  if (!s) return 0;
  return parseCountText(s);
}
function dtoCommentFromEntity(payload) {
  const p = asMap(payload);
  const props = asMap(p.properties);
  const commentId = toStr(props.commentId || p.key || '');
  if (!commentId) return null;
  const contentObj = asMap(props.content);
  let content = cleanLines(toStr(contentObj.content !== undefined ? contentObj.content : contentObj.text));
  if (!content) content = cleanLines(txt(contentObj));
  const author = asMap(p.author || props.author);
  const authorName = clean(author.displayName || author.name || '匿名用户') || '匿名用户';
  const avatar = fixImage(author.avatarThumbnailUrl || '');
  const channelId = toStr(author.channelId || '');
  const toolbar = asMap(p.toolbar || props.toolbar);
  const likeCount = parseCountMaybe(toolbar.likeCountNotliked !== undefined
    ? toolbar.likeCountNotliked : (toolbar.likeCountLiked !== undefined ? toolbar.likeCountLiked : toolbar.likeCount));
  return {
    commentId: commentId,
    userId: commentUserId(channelId, authorName),
    nickname: authorName.slice(0, 120),
    avatarUrl: avatar,
    content: content,
    ipLocation: '',
    likedCount: likeCount,
    timeMs: 0,
  };
}
function dtoCommentFromRenderer(c) {
  const cr = asMap(c);
  const commentId = toStr(cr.commentId || '');
  if (!commentId) return null;
  const content = cleanLines(txt(cr.contentText));
  const authorName = clean(txt(cr.authorText) || '匿名用户') || '匿名用户';
  const avatar = largestThumb(dig(cr, ['authorThumbnail', 'thumbnails']));
  const channelId = toStr(dig(cr, ['authorChannelId', 'value']) || '');
  const likeCount = parseCountMaybe(txt(cr.voteCount));
  if (!content) return null;
  return {
    commentId: commentId,
    userId: commentUserId(channelId, authorName),
    nickname: authorName.slice(0, 120),
    avatarUrl: avatar,
    content: content,
    ipLocation: '',
    likedCount: likeCount,
    timeMs: 0,
  };
}
function collectCommentsFromResponse(res) {
  const out = [];
  const seen = {};
  function push(c) {
    if (!c || !c.commentId || !c.content || seen[c.commentId]) return;
    seen[c.commentId] = true;
    out.push(c);
  }
  const mutations = asList(dig(res, ['frameworkUpdates', 'entityBatchUpdate', 'mutations']));
  for (let i = 0; i < mutations.length; i++) {
    const payload = asMap(asMap(mutations[i]).payload);
    if (payload.commentEntityPayload) push(dtoCommentFromEntity(payload.commentEntityPayload));
  }
  // 旧结构 commentRenderer 兜底（只遍历一次，避免重复）。
  const visited = new Set();
  function walk(node, depth) {
    if (!node || typeof node !== 'object' || depth > 20 || visited.has(node)) return;
    visited.add(node);
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) walk(node[i], depth + 1);
      return;
    }
    if (node.commentRenderer) push(dtoCommentFromRenderer(node.commentRenderer));
    if (node.commentThreadRenderer) {
      const cr = dig(node, ['comment', 'commentRenderer']);
      if (cr) push(dtoCommentFromRenderer(cr));
    }
    for (const k in node) {
      if (!Object.prototype.hasOwnProperty.call(node, k)) continue;
      const v = node[k];
      if (v && typeof v === 'object') walk(v, depth + 1);
    }
  }
  walk(res, 0);
  return out;
}
function findCommentContinuationOnPage(initialData) {
  // 优先评论区的 continuation（官方评论 section / engagement panel）。
  let foundToken = '';
  const visited = new Set();
  function walk(node, depth) {
    if (foundToken || !node || typeof node !== 'object' || depth > 22 || visited.has(node)) return;
    visited.add(node);
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) walk(node[i], depth + 1);
      return;
    }
    const n = node;
    if (n.itemSectionRenderer) {
      const sec = asMap(n.itemSectionRenderer);
      const sid = toStr(sec.sectionIdentifier || '');
      if (sid === 'comment-item-section' || toStr(sec.targetId || '') === 'comments-section') {
        const tok = tokenFromNode(sec.contents || [], 0);
        if (tok) { foundToken = tok; return; }
      }
    }
    if (n.sectionListRenderer) {
      const contents = asList(n.sectionListRenderer.contents);
      for (let i = 0; i < contents.length; i++) {
        const sec = asMap(contents[i]);
        const sid = toStr(dig(sec, ['itemSectionRenderer', 'sectionIdentifier']) || '');
        if (sid === 'comment-item-section') {
          const tok = tokenFromNode(dig(sec, ['itemSectionRenderer', 'contents']) || [], 0);
          if (tok) { foundToken = tok; return; }
        }
      }
    }
    for (const k in n) {
      if (!Object.prototype.hasOwnProperty.call(n, k)) continue;
      const v = n[k];
      if (v && typeof v === 'object') walk(v, depth + 1);
    }
  }
  walk(initialData, 0);
  return foundToken;
}
function findCommentNextToken(res) {
  const r = asMap(res);
  const actions = asList(r.onResponseReceivedEndpoints).concat(asList(r.onResponseReceivedActions));
  for (let i = 0; i < actions.length; i++) {
    const a = asMap(actions[i]);
    const items = dig(a, ['appendContinuationItemsAction', 'continuationItems']);
    if (Array.isArray(items)) {
      const t = tokenFromNode(items, 0);
      if (t) return t;
    }
  }
  const cont = findFirstObject(r, ['continuationItemRenderer'], 18);
  if (cont) return tokenFromNode(cont, 0);
  const cc = asMap(r.continuationContents);
  const keys = Object.keys(cc);
  for (let i = 0; i < keys.length; i++) {
    const t = tokenFromNode(asMap(cc[keys[i]]).continuations || [], 0);
    if (t) return t;
  }
  return '';
}
async function commentsGet(id, offset, limit) {
  const off = Math.max(0, toInt(offset, 0));
  const lim = Math.max(1, Math.min(50, toInt(limit, 20)));
  const rawId = rawFor(id, 'v');
  if (!rawId) throw yerr('曲目 ID 已失效，请重新搜索或刷新列表', 'stale');
  const now = Date.now();
  let cache = commentCache[rawId];
  if (!cache || now - cache.ts > 5 * 60 * 1000) {
    cache = { ts: now, items: [], token: '', initialized: false, done: false, total: 0 };
    commentCache[rawId] = cache;
  }
  try {
    if (!cache.initialized) {
      const watchUrl = 'https://www.youtube.com/watch?v=' + encodeURIComponent(rawId) + '&hl=zh-CN';
      const headers = baseWebHeaders(true);
      headers['Accept'] = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';
      const pageRes = await httpRaw({ url: watchUrl, method: 'GET', headers: headers });
      const pst = toInt(pageRes.status, 0);
      if (pst === 404 || pst === 410) {
        cache.initialized = true;
        cache.done = true;
        return { hot: [], items: [], total: 0 };
      }
      if (pst < 200 || pst >= 300) {
        throw statusError(pst, '评论页面', pageRes.body);
      }
      const html = toStr(pageRes.body);
      let initialData = null;
      const m = html.match(/ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
      if (m) initialData = parseJsonSafe(m[1]);
      if (!initialData) {
        hostLog('comments.get 页面解析失败 id=' + id + '：未找到可解析的 ytInitialData');
        throw yerr('评论页面解析失败，请稍后重试', 'parse');
      }
      const apiKey = matchFirst(html, /"INNERTUBE_API_KEY"\s*:\s*"([^"]+)"/);
      const clientVersion = matchFirst(html, /"INNERTUBE_CLIENT_VERSION"\s*:\s*"([^"]+)"/) || fallbackClientVersion();
      cache.apiKey = apiKey;
      cache.clientVersion = clientVersion;
      cache.watchUrl = watchUrl;
      cache.initialized = true;
      const initialComments = initialData ? collectCommentsFromResponse(initialData) : [];
      for (let i = 0; i < initialComments.length; i++) cache.items.push(initialComments[i]);
      cache.token = initialData ? findCommentContinuationOnPage(initialData) : '';
      if (!cache.token) cache.done = true;
    }
    let pages = 0;
    while (!cache.done && cache.token && cache.items.length < off + lim && pages < 5) {
      const prev = cache.token;
      let url = 'https://www.youtube.com/youtubei/v1/next?prettyPrint=false&alt=json';
      if (cache.apiKey) url += '&key=' + encodeURIComponent(cache.apiKey);
      const body = {
        context: {
          client: {
            clientName: 'WEB',
            clientVersion: cache.clientVersion || fallbackClientVersion(),
            hl: 'zh-CN',
          },
        },
        continuation: prev,
      };
      const headers = {
        'User-Agent': UA,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Origin': 'https://www.youtube.com',
        'Referer': cache.watchUrl || 'https://www.youtube.com/',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      };
      const res = await httpRaw({ url: url, method: 'POST', headers: headers, body: JSON.stringify(body) });
      const st = toInt(res.status, 0);
      if (st < 200 || st >= 300) throw statusError(st, '评论', res.body);
      const data = parseJsonSafe(res.body);
      if (!data) break;
      const pageComments = collectCommentsFromResponse(data);
      for (let i = 0; i < pageComments.length; i++) {
        const c = pageComments[i];
        let exists = false;
        for (let k = 0; k < cache.items.length; k++) {
          if (cache.items[k].commentId === c.commentId) { exists = true; break; }
        }
        if (!exists) cache.items.push(c);
      }
      const nextToken = findCommentNextToken(data);
      if (!nextToken || nextToken === prev || pageComments.length === 0) {
        cache.token = '';
        cache.done = true;
      } else {
        cache.token = nextToken;
      }
      pages++;
    }
  } catch (e) {
    hostLog('comments.get 失败 id=' + id + '：' + shortMsg(e));
    if (e && (e.authInvalid || e.ytTag === 'network' || e.ytTag === 'server' || e.ytTag === 'rate' || e.ytTag === 'http' || e.ytTag === 'parse' || e.ytTag === 'host')) throw e;
    throw yerr('评论加载失败，请稍后重试：' + shortMsg(e), 'parse');
  }
  const slice = cache.items.slice(off, off + lim);
  const hasMore = !cache.done && !!cache.token;
  const total = hasMore ? Math.max(cache.items.length, off + slice.length + lim) : cache.items.length;
  const hot = cache.items.slice().sort(function (a, b) {
    return toInt(b.likedCount, 0) - toInt(a.likedCount, 0);
  }).slice(0, 5);
  return { hot: hot, items: slice, total: total };
}

// ---------------- 账号登录 ----------------
function loggedOutAccount() {
  return { loggedIn: false, userId: 0, nickname: '', avatarUrl: '', vip: false };
}
function parseAccountFromMenu(res) {
  let header = findFirstObject(res, ['activeAccountHeaderRenderer'], 14);
  if (!header) {
    const mpm = dig(res, ['actions', 0, 'openPopupAction', 'popup', 'multiPageMenuRenderer', 'header']);
    if (mpm && mpm.activeAccountHeaderRenderer) header = mpm.activeAccountHeaderRenderer;
  }
  if (!header) return null;
  const h = asMap(header);
  const accountName = clean(txt(h.accountName));
  const channelHandle = clean(txt(h.channelHandle));
  const email = clean(toStr(h.email || '') || txt(h.accountByline) || '');
  const nickname = accountName || email || channelHandle;
  if (!nickname) return null;
  const avatar = largestThumb(dig(h, ['accountPhoto', 'thumbnails'])) || thumbFrom(h);
  const hashKey = email || accountName || channelHandle;
  let uid = hash52(hashKey);
  if (!uid) uid = 1000001;
  return {
    loggedIn: true,
    userId: uid,
    nickname: nickname.slice(0, 120),
    avatarUrl: avatar,
    vip: false,
  };
}
async function fetchAccountMenu() {
  const res = await ytApi('account/account_menu', {});
  return parseAccountFromMenu(res);
}
async function authAccount() {
  if (!hasCookieCredential()) return loggedOutAccount();
  let acc = null;
  try {
    acc = await fetchAccountMenu();
  } catch (e) {
    if (e && e.authInvalid) {
      state.cookie = '';
      dirty = true;
      clearSessionCaches();
      saveState();
      hostLog('auth.account 检测到 Cookie 已失效，已清理本地凭证');
      return loggedOutAccount();
    }
    throw e;
  }
  if (!acc || !acc.loggedIn) {
    state.cookie = '';
    dirty = true;
    clearSessionCaches();
    saveState();
    hostLog('auth.account 未返回有效账号，已清理本地凭证');
    return loggedOutAccount();
  }
  return acc;
}
async function requireLoginAccount(actionText) {
  const action = clean(toStr(actionText)) || '执行该操作';
  if (!hasCookieCredential()) {
    throw yerr('请先使用 Cookie 登录 YouTube Music 后' + action + '。' + cookieHelpText(), 'auth');
  }
  const acc = await authAccount();
  if (!acc || !acc.loggedIn) {
    hostLog(action + ' 登录状态已失效或 Cookie 已过期，未返回空结果，请重新登录');
    throw yerr('登录状态已失效或 Cookie 已过期，请重新登录 YouTube Music 后' + action + '。' + cookieHelpText(), 'auth');
  }
  return acc;
}
async function authLoginCookie(raw) {
  const cleaned = sanitizeCookie(normalizeCookieInput(raw));
  if (!cleaned) {
    throw yerr('Cookie 为空或格式不正确。' + cookieHelpText(), 'input');
  }
  const map = parseCookieMap(cleaned);
  if (!map['__Secure-3PAPISID'] && !map['__Secure-1PAPISID'] && !map['SAPISID']) {
    throw yerr('Cookie 缺少 __Secure-3PAPISID。' + cookieHelpText(), 'input');
  }
  const oldCookie = state.cookie;
  state.cookie = cleaned;
  let acc = null;
  try {
    acc = await fetchAccountMenu();
  } catch (e) {
    state.cookie = oldCookie;
    if (e && e.authInvalid) {
      throw yerr('Cookie 无效或已过期，未能登录 YouTube Music。' + cookieHelpText(), 'auth');
    }
    if (e && (e.ytTag === 'forbidden')) {
      throw yerr('YouTube Music 拒绝验证该 Cookie（可能当前网络或地区受限），请稍后重试', 'forbidden');
    }
    if (e && e.ytTag === 'network') {
      throw yerr('无法验证 Cookie：当前网络无法访问 YouTube Music，请检查网络连接后重试', 'network');
    }
    throw e;
  }
  if (!acc || !acc.loggedIn) {
    state.cookie = oldCookie;
    throw yerr('Cookie 无效或已过期，未能登录 YouTube Music。' + cookieHelpText(), 'auth');
  }
  state.cookie = cleaned;
  dirty = true;
  clearSessionCaches();
  saveState();
  hostLog('Cookie 登录成功');
  return { ok: true, account: acc };
}
function authQrUnsupported(method) {
  return yerr('YouTube Music 不支持扫码登录（' + method + ' 未启用）。Google OAuth 设备码登录需要应用 client_id/client_secret，且无法替代 YouTube Music 的 Cookie 会话；本插件不内置密钥，因此仅支持 Cookie 登录，请打开登录页的 Cookie 页签。' + cookieHelpText(), 'unsupported');
}
function authCookieHelp() {
  return {
    mode: 'single',
    fields: ['__Secure-3PAPISID'],
    summary: '填写 __Secure-3PAPISID 值即可 | 也可以粘贴整串 Cookie',
    steps: '登录 music.youtube.com → F12 → 应用 / Application → Cookies → https://music.youtube.com → 复制 / Copy __Secure-3PAPISID 的值',
    placeholder: '__Secure-3PAPISID 值 | 整串 Cookie',
  };
}
function authCookieExport() {
  if (!state.cookie || !hasCookieCredential()) {
    throw yerr('当前未登录，无法导出 Cookie', 'auth');
  }
  return { cookie: state.cookie };
}
function authLogout() {
  state.cookie = '';
  dirty = true;
  clearSessionCaches();
  saveState();
  hostLog('已退出登录并清理本地凭证');
  return { ok: true };
}

// ---------------- 账号资料与最近在听 ----------------
const HISTORY_LIMIT = 30;
function emptyUserInfo() {
  // YouTube Music 不提供关注、粉丝、个人动态等社交图谱，社交计数字段不返回，避免把占位 0 当成真实数据。
  return {
    userId: 0,
    nickname: '',
    avatarUrl: '',
    signature: '',
    listenSongs: 0,
    birthdayMs: 0,
    province: 0,
    city: 0,
    recentSongs: [],
  };
}
function dtoUserInfoFromAccount(acc, recentSongs) {
  const a = asMap(acc);
  if (!a.loggedIn) return emptyUserInfo();
  return {
    userId: toInt(a.userId, 0),
    nickname: toStr(a.nickname, ''),
    avatarUrl: toStr(a.avatarUrl, ''),
    signature: toStr(a.signature, ''),
    listenSongs: toInt(a.listenSongs, 0),
    birthdayMs: toInt(a.birthdayMs, 0),
    province: toInt(a.province, 0),
    city: toInt(a.city, 0),
    recentSongs: asList(recentSongs),
  };
}
function collectHistoryRawTracks(response, limit) {
  const max = Math.max(1, Math.min(HISTORY_LIMIT, toInt(limit, HISTORY_LIMIT)));
  const out = [];
  const seen = {};
  function push(raw) {
    if (!raw || !raw.videoId || seen[raw.videoId] || out.length >= max) return;
    seen[raw.videoId] = true;
    out.push(raw);
  }
  function walk(node, depth) {
    if (!node || typeof node !== 'object' || depth > 30 || out.length >= max) return;
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length && out.length < max; i++) walk(node[i], depth + 1);
      return;
    }
    const d = asMap(node);
    if (d.musicResponsiveListItemRenderer) {
      push(rawTrackFromMRLIR(asMap(d.musicResponsiveListItemRenderer), {}));
      return;
    }
    if (d.musicMultiRowListItemRenderer) {
      push(rawTrackFromShelfItem({ musicMultiRowListItemRenderer: d.musicMultiRowListItemRenderer }, {}));
      return;
    }
    if (d.musicTwoRowItemRenderer) {
      push(rawTrackFromTwoRow(asMap(d.musicTwoRowItemRenderer), {}));
      return;
    }
    if (d.playlistPanelVideoRenderer) {
      push(parsePlaylistPanelEntry({ playlistPanelVideoRenderer: d.playlistPanelVideoRenderer }));
      return;
    }
    if (d.playlistPanelVideoWrapperRenderer) {
      const wrapped = parsePlaylistPanelEntry(d);
      if (wrapped) {
        push(wrapped);
        return;
      }
    }
    for (const k in d) {
      if (!Object.prototype.hasOwnProperty.call(d, k)) continue;
      const v = d[k];
      if (v && typeof v === 'object') {
        walk(v, depth + 1);
        if (out.length >= max) return;
      }
    }
  }
  walk(response, 0);
  return out.slice(0, max);
}
function parseHistoryTracks(response, limit) {
  return dtoTracks(collectHistoryRawTracks(response, limit));
}
async function fetchRecentHistory(limit) {
  if (!hasCookieCredential()) {
    throw yerr('请先使用 Cookie 登录 YouTube Music 后查看最近在听。' + cookieHelpText(), 'auth');
  }
  const res = await ytApi('browse', { browseId: 'FEmusic_history' });
  const notifier = findFirstObject(res, ['musicNotifierShelfRenderer'], 12);
  if (notifier) {
    const note = clean(txt(notifier.title)).slice(0, 120);
    if (note) hostLog('user.detail 最近在听提示：' + note);
  }
  const rawTracks = collectHistoryRawTracks(res, limit || HISTORY_LIMIT);
  const songs = dtoTracks(rawTracks);
  if (songs.length) {
    hostLog('user.detail 最近在听加载成功：' + songs.length + ' 首');
    return songs;
  }
  if (rawTracks.length) {
    hostLog('user.detail 最近在听接口返回 ' + rawTracks.length + ' 个曲目节点但无法映射为 DTO');
    throw yerr('最近在听返回的曲目数据无法解析，请稍后重试', 'parse');
  }
  const emptyText = libraryEmptyText(res);
  const knownList = findFirstObject(res, ['musicShelfRenderer', 'musicPlaylistShelfRenderer', 'gridRenderer'], 20);
  if (emptyText || isLibraryEmptyShell(res) || knownList) {
    hostLog('user.detail 最近在听为空：' + (emptyText || '接口明确返回空列表').slice(0, 120));
    return [];
  }
  hostLog('user.detail 最近在听接口未返回可识别的曲目或空状态数据');
  throw yerr('最近在听接口返回异常，请稍后重试', 'parse');
}
async function userDetail(params) {
  const p = asMap(params);
  const requestedUid = toInt(p.uid !== undefined ? p.uid : p.userId, 0);
  if (!hasCookieCredential()) {
    throw yerr('请先使用 Cookie 登录 YouTube Music 后查看账号信息。' + cookieHelpText(), 'auth');
  }
  const acc = await authAccount();
  if (!acc || !acc.loggedIn) {
    hostLog('user.detail 登录状态已失效或 Cookie 已过期，未返回空资料占位，请重新登录');
    throw yerr('登录状态已失效，请重新登录 YouTube Music 后查看账号信息。' + cookieHelpText(), 'auth');
  }
  const uid = toInt(acc.userId, 0);
  if (requestedUid > 0 && requestedUid !== uid) {
    throw yerr('YouTube Music 插件仅支持查看当前登录账号的资料，暂不支持查看其他用户资料', 'unsupported');
  }
  let recentSongs = [];
  try {
    recentSongs = await fetchRecentHistory(HISTORY_LIMIT);
  } catch (e) {
    if (e && e.authInvalid) {
      state.cookie = '';
      dirty = true;
      clearSessionCaches();
      saveState();
      hostLog('user.detail 历史记录检测到 Cookie 已失效，已清理本地凭证，请重新登录');
      throw yerr('登录状态已失效，请重新登录 YouTube Music 后查看最近在听。' + cookieHelpText(), 'auth');
    }
    hostLog('user.detail 最近在听接口失败：' + shortMsg(e));
    throw yerr('最近在听加载失败，请稍后重试：' + shortMsg(e), (e && e.ytTag) || 'network');
  }
  return dtoUserInfoFromAccount(acc, recentSongs);
}
async function userLevel() {
  if (!hasCookieCredential()) {
    throw yerr('请先使用 Cookie 登录 YouTube Music 后查看等级信息。' + cookieHelpText(), 'auth');
  }
  const acc = await authAccount();
  if (!acc || !acc.loggedIn) {
    hostLog('user.level 登录状态已失效或 Cookie 已过期，未返回空等级占位，请重新登录');
    throw yerr('登录状态已失效，请重新登录 YouTube Music 后查看等级信息。' + cookieHelpText(), 'auth');
  }
  hostLog('user.level YouTube Music 没有等级体系，返回 level=0 progress=0 listenSongs=0');
  return { level: 0, progress: 0, listenSongs: 0, nextPlayCount: 0 };
}
function socialUnsupported(field) {
  return yerr('YouTube Music 不提供关注、粉丝或个人动态等社交数据（' + field + ' 不支持），当前插件不返回空列表占位', 'unsupported');
}
function rawLibraryArtistFromItem(item) {
  const it = asMap(item);
  if (it.musicResponsiveListItemRenderer) {
    return rawArtistFromMRLIR(asMap(it.musicResponsiveListItemRenderer), '');
  }
  if (it.musicTwoRowItemRenderer) {
    return rawArtistFromTwoRow(asMap(it.musicTwoRowItemRenderer));
  }
  return null;
}
function rawLibraryAlbumFromItem(item) {
  const it = asMap(item);
  if (it.musicTwoRowItemRenderer) {
    const alb = rawAlbumFromTwoRow(asMap(it.musicTwoRowItemRenderer));
    if (alb) return alb;
  }
  if (it.musicResponsiveListItemRenderer) {
    const alb2 = rawAlbumFromMRLIR(asMap(it.musicResponsiveListItemRenderer));
    if (alb2) return alb2;
  }
  const nested = asList(it.items);
  for (let i = 0; i < nested.length; i++) {
    const gi = asMap(nested[i]);
    if (gi.musicTwoRowItemRenderer) {
      const a = rawAlbumFromTwoRow(asMap(gi.musicTwoRowItemRenderer));
      if (a) return a;
    }
    if (gi.musicResponsiveListItemRenderer) {
      const b = rawAlbumFromMRLIR(asMap(gi.musicResponsiveListItemRenderer));
      if (b) return b;
    }
  }
  return null;
}
function libraryEmptyText(res) {
  const r = asMap(res);
  const notifier = findFirstObject(r, ['musicNotifierShelfRenderer', 'musicDescriptionShelfRenderer'], 14);
  if (notifier) {
    const t = clean(txt(notifier.title) || txt(notifier.subtitle) || txt(notifier.description) || '');
    if (t) return t;
  }
  const msg = findFirstObject(r, ['messageRenderer'], 12);
  if (msg) return clean(txt(msg.text) || txt(msg.description) || '');
  return '';
}
function isLibraryEmptyShell(res) {
  const r = asMap(res);
  if (!findFirstObject(r, ['singleColumnBrowseResultsRenderer'], 8)) return false;
  return !findFirstObject(r, [
    'musicResponsiveListItemRenderer', 'musicTwoRowItemRenderer',
    'gridRenderer', 'musicShelfRenderer',
  ], 20);
}
async function fetchLibraryCollection(kind, params) {
  const p = asMap(params);
  const maxLimit = Math.max(1, Math.min(100, toInt(p.limit, 30)));
  const offset = Math.max(0, toInt(p.offset, 0));
  const label = kind === 'albums' ? '收藏的专辑' : '订阅的歌手或频道';
  if (!hasCookieCredential()) {
    throw yerr('请先使用 Cookie 登录 YouTube Music 后再查看' + label, 'auth');
  }
  const browseId = kind === 'albums' ? 'FEmusic_liked_albums' : 'FEmusic_library_corpus_artists';
  const seen = {};
  const collected = [];
  function collectFromContents(contents) {
    const list = asList(contents);
    let rawCount = 0, recognized = 0, token = '';
    for (let i = 0; i < list.length; i++) {
      const c = asMap(list[i]);
      if (c.continuationItemRenderer) {
        if (!token) token = tokenFromNode(c, 0);
        continue;
      }
      rawCount++;
      const raw = kind === 'albums' ? rawLibraryAlbumFromItem(c) : rawLibraryArtistFromItem(c);
      if (!raw) continue;
      const key = kind === 'albums' ? raw.browseId : raw.channelId;
      if (!key || seen[key]) continue;
      seen[key] = true;
      collected.push(raw);
      recognized++;
    }
    return { rawCount: rawCount, recognized: recognized, token: token };
  }
  let res;
  try {
    res = await ytApi('browse', { browseId: browseId });
  } catch (e) {
    if (e && (e.authInvalid || e.ytTag === 'network' || e.ytTag === 'server' || e.ytTag === 'rate' || e.ytTag === 'forbidden')) throw e;
    throw yerr('YouTube Music 暂不支持读取当前账号' + label + '：' + shortMsg(e), 'unsupported');
  }
  const shelfKey = kind === 'albums' ? ['gridRenderer', 'musicShelfRenderer'] : ['musicShelfRenderer', 'gridRenderer'];
  const shelf = findFirstObject(asMap(res), shelfKey, 16);
  if (!shelf) {
    const emptyText = libraryEmptyText(res);
    if (emptyText || isLibraryEmptyShell(res)) {
      hostLog('user.subscribed' + (kind === 'albums' ? 'Albums' : 'Artists') + ' 返回空列表：' + (emptyText || '账号没有记录').slice(0, 120));
      return [];
    }
    throw yerr('YouTube Music 暂不支持读取当前账号' + label + '：接口未返回可解析的列表数据，也没有明确空列表标记', 'unsupported');
  }
  const firstContents = kind === 'albums'
    ? asList(shelf.items !== undefined ? shelf.items : shelf.contents)
    : asList(shelf.contents !== undefined ? shelf.contents : shelf.items);
  const first = collectFromContents(firstContents);
  let token = first.token || continuationTokenOf(shelf);
  if (first.rawCount > 0 && first.recognized === 0) {
    throw yerr('YouTube Music 暂不支持读取当前账号' + label + '：接口返回的节点无法识别', 'unsupported');
  }
  let pages = 0;
  const seenTokens = {};
  while (token && !seenTokens[token] && collected.length < offset + maxLimit && pages < 10) {
    seenTokens[token] = true;
    pages++;
    let pageRes;
    try {
      pageRes = await ytApi('browse', { continuation: token });
    } catch (e) {
      hostLog('user.subscribed' + (kind === 'albums' ? 'Albums' : 'Artists') + ' 分页失败：' + shortMsg(e));
      if (e && e.authInvalid) throw e;
      throw yerr('YouTube Music 读取当前账号' + label + '分页失败，请稍后重试：' + shortMsg(e), (e && e.ytTag) || 'network');
    }
    const cp = extractContinuationPayload(pageRes);
    const pageItems = asList(cp.items);
    const page = collectFromContents(pageItems);
    token = cp.token || page.token;
    if (page.rawCount > 0 && page.recognized === 0) {
      hostLog('user.subscribed' + (kind === 'albums' ? 'Albums' : 'Artists') + ' 分页节点无法识别');
      throw yerr('YouTube Music 读取当前账号' + label + '分页失败：接口返回的节点无法识别，请稍后重试', 'parse');
    }
    if (!page.rawCount) {
      if (token) {
        hostLog('user.subscribed' + (kind === 'albums' ? 'Albums' : 'Artists') + ' 分页返回空页但仍有续页标记');
        throw yerr('YouTube Music 读取当前账号' + label + '分页异常（后续页为空），请稍后重试', 'parse');
      }
      break;
    }
  }
  if (token && collected.length < offset + maxLimit) {
    hostLog('user.subscribed' + (kind === 'albums' ? 'Albums' : 'Artists') + ' 分页未完成：已收集=' + collected.length + ' 目标=' + (offset + maxLimit));
    throw yerr('YouTube Music 读取当前账号' + label + '分页未完成（数据未加载完整），请稍后重试', 'parse');
  }
  const dtoList = [];
  for (let i = 0; i < collected.length; i++) {
    const dto = kind === 'albums' ? dtoAlbum(collected[i]) : dtoArtist(collected[i]);
    if (dto) dtoList.push(dto);
  }
  const sliced = dtoList.slice(offset, offset + maxLimit);
  hostLog('user.subscribed' + (kind === 'albums' ? 'Albums' : 'Artists') + ' 加载成功：' + sliced.length + ' 条');
  return sliced;
}
async function userSubscribedArtists(params) {
  return await fetchLibraryCollection('artists', params);
}
async function userSubscribedAlbums(params) {
  return await fetchLibraryCollection('albums', params);
}

// ---------------- 方法分发 ----------------
async function dispatchInner(method, params) {
  const m = toStr(method);
  const p = asMap(params);
  function s(k, def) {
    return toStr(p[k], def === undefined ? '' : def);
  }
  function i(k, def) {
    return toInt(p[k], def === undefined ? 0 : def);
  }
  switch (m) {
    case 'handshake':
      return {
        protocol: PROTOCOL_VERSION,
        plugin: { id: 'ytmusic', name: 'YouTube Music', version: PLUGIN_VERSION, description: 'YouTube Music 在线源' },
        version: PLUGIN_VERSION,
        capabilities: CAPABILITIES,
      };
    case 'shutdown':
      flushState();
      return { ok: true };
    case 'search.tracks':
      return await searchTracks(s('keyword', s('q')), i('offset'), i('limit', 30));
    case 'search.artists':
      return await searchArtists(s('keyword', s('q')), i('offset'), i('limit', 30));
    case 'search.albums':
      return await searchAlbums(s('keyword', s('q')), i('offset'), i('limit', 30));
    case 'search.playlists':
      return await searchPlaylists(s('keyword', s('q')), i('offset'), i('limit', 30));
    case 'search.users':
      throw yerr('YouTube Music 不支持按用户搜索，当前插件未开放用户搜索（可搜索歌曲、歌手、专辑、歌单）', 'unsupported');
    case 'search.podcastShows':
      throw yerr('YouTube Music 插件未声明播客能力，不支持搜索播客节目', 'unsupported');
    case 'search.mvs':
      throw yerr('YouTube Music 插件未声明 MV 能力，不支持搜索 MV', 'unsupported');
    case 'track.detail': {
      const ids = parseIdList(p.ids !== undefined ? p.ids : p.id);
      if (!ids.length) throw yerr('缺少曲目 ID，无法获取歌曲详情', 'input');
      return await trackDetailByIds(ids);
    }
    case 'stream.resolve': {
      const ids = parseIdList(p.ids !== undefined ? p.ids : p.id);
      if (!ids.length) throw yerr('缺少曲目 ID，无法获取播放地址', 'input');
      const br = i('br', 128000);
      const result = {};
      let lastErr = null;
      let okCount = 0;
      for (let k = 0; k < ids.length; k++) {
        try {
          result[String(ids[k])] = await resolveStreamForId(ids[k], br);
          okCount++;
        } catch (e) {
          lastErr = e;
          hostLog('stream.resolve 失败 id=' + ids[k] + '：' + shortMsg(e));
        }
      }
      if (!okCount) throw lastErr || yerr('未获取到可用播放地址', 'no_stream');
      return result;
    }
    case 'lyric.get': {
      const lid = i('id');
      if (lid <= 0) return emptyLyric('无效的曲目 ID');
      let wantRomaji = true;
      if (p.withRomaji !== undefined && p.withRomaji !== null) {
        wantRomaji = p.withRomaji === true || p.withRomaji === 1
          || p.withRomaji === '1' || p.withRomaji === 'true';
      }
      return await fetchLyric(lid, wantRomaji);
    }
    case 'playlist.get':
      return await playlistDetail(p.id !== undefined ? p.id : p.pid);
    case 'playlist.tracks': {
      if (p.ids !== undefined || p.add !== undefined || p.remove !== undefined
        || p.delete !== undefined || p.action !== undefined || p.op !== undefined) {
        throw yerr('YouTube Music 插件歌单能力仅为只读：不支持向歌单添加、移除或改动曲目', 'readonly');
      }
      const pid = p.pid !== undefined ? p.pid : p.id;
      return await playlistTracks(pid, i('offset'), i('limit', 30));
    }
    case 'playlist.hot':
      return await hotPlaylists(i('offset'), i('limit', 30));
    case 'playlist.user':
      return await playlistUser(p);
    case 'playlist.likedIds':
      return await playlistLikedIds();
    case 'like.set':
      return await likeSet(p.id !== undefined ? p.id : p.songId, p.like !== undefined ? p.like : p.liked);
    case 'playlist.create':
    case 'playlist.subscribe':
    case 'playlist.update':
    case 'playlist.delete':
    case 'playlist.reorder':
      throw yerr('YouTube Music 插件歌单能力仅为只读：不支持创建、收藏、编辑、删除或排序歌单（支持读取账号歌单、喜欢歌单与红心操作）', 'readonly');
    case 'recommend.playlists':
      return await recommendPlaylists();
    case 'recommend.daily':
      return await recommendDaily();
    case 'recommend.fm':
    case 'fm.trash':
      throw yerr('YouTube Music 插件未实现私人 FM / 不喜欢：YouTube Music 的 radio/next 队列依赖单曲种子与账号反馈令牌，当前协议无法稳定提供连续私人 FM、下一首与不喜欢；请使用每日推荐、推荐歌单或榜单', 'unsupported');
    case 'charts.list':
      return await chartsList();
    case 'artist.detail':
      return await artistDetail(i('id'));
    case 'artist.songs':
      return await artistSongs(i('id'), i('offset'), i('limit', 30));
    case 'album.detail':
      return await albumDetail(i('id'));
    case 'comments.get':
      return await commentsGet(i('id'), i('offset'), i('limit', 20));
    case 'comments.add':
    case 'comments.delete':
      throw yerr('YouTube Music 插件评论能力仅为只读浏览：不支持发布或删除评论', 'readonly');
    case 'auth.state': {
      const has = hasCookieCredential();
      return { hasSession: has, loggedIn: has };
    }
    case 'auth.account':
      return await authAccount();
    case 'user.detail':
      return await userDetail(p);
    case 'user.level':
      return await userLevel();
    case 'user.follows':
    case 'user.followers':
    case 'user.events':
      throw socialUnsupported(m);
    case 'user.subscribedArtists':
      return await userSubscribedArtists(p);
    case 'user.subscribedAlbums':
      return await userSubscribedAlbums(p);
    case 'auth.login.cookie':
      return await authLoginCookie(s('cookie', s('raw', s('value'))));
    case 'auth.cookie.help':
      return authCookieHelp();
    case 'auth.cookie.export':
      return authCookieExport();
    case 'auth.logout':
      return authLogout();
    case 'auth.qr.create':
      throw authQrUnsupported('auth.qr.create');
    case 'auth.qr.poll':
      throw authQrUnsupported('auth.qr.poll');
    case 'auth.login.phone':
    case 'auth.login.password':
    case 'auth.password.login':
    case 'auth.sms.send':
    case 'auth.login.sms':
      throw yerr('YouTube Music 不支持扫码、手机号、密码或短信验证码登录，登录只保留 Cookie 方式，请使用 Cookie 登录。' + cookieHelpText(), 'unsupported');
    case 'track.wiki':
      throw yerr('YouTube Music 插件暂不支持歌曲百科信息', 'unsupported');
    case 'mv.detail':
      throw yerr('YouTube Music 插件未声明 MV 能力，不支持 MV 视频播放', 'unsupported');
    case 'podcast.recommend':
    case 'podcast.episodes':
    case 'podcast.subscribed':
    case 'podcast.recentVoices':
      throw yerr('YouTube Music 插件未声明播客能力，不支持播客内容', 'unsupported');
  }
  const e = new Error('method not found: ' + m);
  e.code = -32601;
  throw e;
}
async function dispatch(method, params) {
  try {
    return await dispatchInner(method, params);
  } catch (e) {
    if (e && e.authInvalid && state.cookie) {
      state.cookie = '';
      dirty = true;
      clearSessionCaches();
      saveState();
      hostLog('检测到登录凭证失效，已清理本地 Cookie');
      throw yerr('YouTube Music 登录状态已失效或 Cookie 已过期，请重新登录。' + cookieHelpText(), 'auth');
    }
    throw e;
  } finally {
    flushState();
  }
}

module.exports = { dispatch };