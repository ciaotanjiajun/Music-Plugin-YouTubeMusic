// Deterministic regression tests for the YouTube Music plugin.
// Run: node tests/ytmusic_regression_test.js
// Uses an in-process mock host so network failures / fallback branches are reproducible.

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const pluginPath = path.join(__dirname, '..', 'plugins', 'ytmusic', 'plugin.js');
const code = fs.readFileSync(pluginPath, 'utf8');

let passed = 0;
let failed = 0;
function ok(cond, msg) {
  if (cond) {
    passed++;
    console.log('[PASS] ' + msg);
  } else {
    failed++;
    console.log('[FAIL] ' + msg);
  }
}
function eq(actual, expected, msg) {
  ok(actual === expected, msg + (actual === expected ? '' : ' (actual=' + JSON.stringify(actual) + ', expected=' + JSON.stringify(expected) + ')'));
}
function includes(text, part, msg) {
  const s = String(text || '');
  ok(s.indexOf(part) >= 0, msg + (s.indexOf(part) >= 0 ? '' : ' (missing ' + JSON.stringify(part) + ' in ' + JSON.stringify(s.slice(0, 260)) + ')'));
}
function res(status, body) {
  return { status: status, body: typeof body === 'string' ? body : JSON.stringify(body), headers: {} };
}
const BOOT_HTML = '<html><script>"INNERTUBE_API_KEY":"TEST_KEY","INNERTUBE_CLIENT_VERSION":"2.20261224.00.00"</script></html>';

function newHost(initialState, handler) {
  let saved = JSON.parse(JSON.stringify(initialState || {}));
  const logs = [];
  const requests = [];
  const host = {
    state: saved,
    request: async (opts) => {
      requests.push({ url: opts.url, method: opts.method || 'GET', body: opts.body || '', headers: opts.headers || {} });
      if (handler) {
        const r = await handler(opts, String(opts.url || ''), (r) => res(r.status || 200, r.body), (b) => { try { return JSON.parse(b || '{}'); } catch (_) { return {}; } });
        if (r) return r;
      }
      const u = String(opts.url || '');
      if (u === 'https://music.youtube.com/' || u === 'https://www.youtube.com/') return res(200, BOOT_HTML);
      return res(404, '');
    },
    log: (m) => logs.push(String(m)),
    saveState: (s) => { saved = JSON.parse(JSON.stringify(s)); host.state = saved; },
  };
  const mod = { exports: {} };
  const fn = vm.runInThisContext('(function(module, exports, musicHost){' + code + '\n})', { filename: 'ytmusic-regression-plugin.js' });
  fn(mod, mod.exports, host);
  return { plugin: mod.exports, host, logs, requests, getSaved: () => saved };
}
function parseBody(opts) {
  try { return JSON.parse(opts.body || '{}'); } catch (_) { return {}; }
}
function clientNameOf(req) {
  const b = parseBody(req);
  return b && b.context && b.context.client ? String(b.context.client.clientName || '') : '';
}
function trackMRLIR(videoId, name, artist) {
  return {
    musicResponsiveListItemRenderer: {
      playlistItemData: { videoId: videoId },
      flexColumns: [
        { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: name }] } } },
        { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: artist, navigationEndpoint: { browseEndpoint: { browseId: 'UC_test_artist' } } }] } } },
      ],
      fixedColumns: [{ musicResponsiveListItemFixedColumnRenderer: { text: { runs: [{ text: '3:21' }] } } }],
      thumbnail: { musicThumbnailRenderer: { thumbnail: { thumbnails: [{ url: 'https://img.test/track.jpg', width: 60, height: 60 }] } } },
    },
  };
}
const ACCOUNT_MENU = {
  actions: [{
    openPopupAction: {
      popup: {
        multiPageMenuRenderer: {
          header: {
            activeAccountHeaderRenderer: {
              accountName: { runs: [{ text: '测试账号' }] },
              email: 'tester@example.com',
              accountPhoto: { thumbnails: [{ url: 'https://img.test/avatar.jpg', width: 120, height: 120 }] },
            },
          },
        },
      },
    },
  }],
};
const VALID_COOKIE = '__Secure-3PAPISID=TEST_SECRET_VALUE; SAPISID=SAPISID_SECRET';
const SEARCH_TRACKS_RESP = { contents: { sectionListRenderer: { contents: [{ musicShelfRenderer: { contents: [trackMRLIR('stream_test', '测试歌曲', '测试歌手')] } }] } } };
const COMMENT_SEARCH_RESP = { contents: { sectionListRenderer: { contents: [{ musicShelfRenderer: { contents: [trackMRLIR('cmt_test', '测试歌曲', '测试歌手')] } }] } } };
function accountHandler(extra) {
  return async (opts, u) => {
    if (u === 'https://music.youtube.com/' || u === 'https://www.youtube.com/') return res(200, BOOT_HTML);
    if (u.indexOf('/youtubei/v1/account/account_menu') >= 0) return res(200, ACCOUNT_MENU);
    if (extra) return extra(opts, u);
    return null;
  };
}
function contItem(token) {
  return { continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token: token } } } };
}
function plTwoRow(pid, name, count, creator, owned, cover) {
  const r = {
    navigationEndpoint: { browseEndpoint: { browseId: 'VL' + pid } },
    title: { runs: [{ text: name }] },
    subtitle: { runs: [{ text: '歌单' }, { text: ' • ' }, { text: String(count) + ' 首' }, { text: ' • ' }, { text: creator || '测试账号' }] },
    thumbnailRenderer: { musicThumbnailRenderer: { thumbnail: { thumbnails: [{ url: cover || 'https://img.test/playlist.jpg', width: 120, height: 120 }] } } },
  };
  if (owned) {
    r.menu = { menuRenderer: { items: [{ menuNavigationItemRenderer: { navigationEndpoint: { playlistEditorEndpoint: { playlistId: pid } } } }] } };
  }
  return { musicTwoRowItemRenderer: r };
}
function plAddTile() {
  return { musicTwoRowItemRenderer: { title: { runs: [{ text: '新建歌单' }] } } };
}
function likedHeaderObj(count) {
  return {
    musicResponsiveHeaderRenderer: {
      title: { runs: [{ text: 'Liked Music' }] },
      subtitle: { runs: [{ text: '歌单' }, { text: ' • ' }, { text: '测试账号' }] },
      secondSubtitle: { runs: [{ text: String(count) + ' 首歌' }] },
      thumbnail: { musicThumbnailRenderer: { thumbnail: { thumbnails: [{ url: 'https://img.test/liked.jpg', width: 240, height: 240 }] } } },
    },
  };
}
function likedPlaylistResp(vids, count, token) {
  const items = vids.map(function (v) { return trackMRLIR(v, '歌曲' + v, '歌手' + v); });
  if (token) items.push(contItem(token));
  return {
    contents: {
      singleColumnBrowseResultsRenderer: {
        tabs: [{ tabRenderer: { content: { sectionListRenderer: { contents: [
          likedHeaderObj(count),
          { musicPlaylistShelfRenderer: { contents: items } },
        ] } } } }],
      },
    },
  };
}
function playlistContResp(vids, token) {
  const items = vids.map(function (v) { return trackMRLIR(v, '歌曲' + v, '歌手' + v); });
  if (token) items.push(contItem(token));
  return {
    continuationContents: {
      musicPlaylistShelfRenderer: {
        contents: items,
        continuations: token ? [{ nextContinuationData: { continuation: token } }] : [],
      },
    },
  };
}
function libraryGridResp(items, token) {
  const all = items.slice();
  if (token) all.push(contItem(token));
  return {
    contents: {
      singleColumnBrowseResultsRenderer: {
        tabs: [{ tabRenderer: { content: { sectionListRenderer: { contents: [{ gridRenderer: { items: all } }] } } } }],
      },
    },
  };
}
function libraryContResp(items, token) {
  const all = items.slice();
  if (token) all.push(contItem(token));
  return { onResponseReceivedActions: [{ appendContinuationItemsAction: { continuationItems: all } }] };
}

(async () => {
  // 1. capabilities: exact host readOnly token, no fake search empty results
  {
    const ctx = newHost({});
    const hs = await ctx.plugin.dispatch('handshake', {});
    const caps = hs.capabilities || [];
    ok(caps.indexOf('playlist.readOnly') >= 0, 'handshake declares exact playlist.readOnly');
    ok(caps.indexOf('playlist.readonly') < 0, 'handshake does not use unrecognized lowercase playlist.readonly');
    ok(caps.indexOf('playlist.sections') >= 0 && caps.indexOf('playlist.liked') >= 0
      && caps.indexOf('playlist.created') >= 0 && caps.indexOf('playlist.collected') >= 0
      && caps.indexOf('like') >= 0, 'handshake declares account playlist sections/liked/created/collected/like capabilities');
    ok(caps.indexOf('user') >= 0 && caps.indexOf('comment') >= 0 && caps.indexOf('lyric') >= 0, 'handshake declares user/comment/lyric');
    ok(caps.indexOf('mv') < 0 && caps.indexOf('podcast') < 0 && caps.indexOf('fm') < 0 && caps.indexOf('recommend.daily') < 0, 'handshake does not declare unimplemented mv/podcast/fm/daily');

    for (const m of ['search.users', 'search.podcastShows', 'search.mvs']) {
      let err = null;
      try { await ctx.plugin.dispatch(m, { q: 'test' }); } catch (e) { err = e; }
      ok(!!err && err.ytTag === 'unsupported' && !/method not found/.test(String(err.message)), m + ' throws explicit unsupported instead of fake empty list');
    }
    for (const m of ['track.wiki', 'mv.detail', 'podcast.recommend', 'podcast.episodes', 'podcast.subscribed', 'podcast.recentVoices']) {
      let err = null;
      try { await ctx.plugin.dispatch(m, {}); } catch (e) { err = e; }
      ok(!!err && err.ytTag === 'unsupported' && !/method not found/.test(String(err.message)), m + ' returns readable unsupported instead of method not found');
    }
    for (const m of ['playlist.create', 'playlist.update', 'playlist.delete', 'playlist.reorder', 'playlist.subscribe']) {
      let err = null;
      try { await ctx.plugin.dispatch(m, {}); } catch (e) { err = e; }
      ok(!!err && err.ytTag === 'readonly' && /只读/.test(String(err.message)), m + ' throws explicit readonly error');
    }
    for (const m of ['comments.add', 'comments.delete']) {
      let err = null;
      try { await ctx.plugin.dispatch(m, { id: 1 }); } catch (e) { err = e; }
      ok(!!err && err.ytTag === 'readonly' && /只读/.test(String(err.message)), m + ' throws explicit readonly error');
    }
  }

  // 2. comments: top-level author/toolbar + hot sorted by real likes + parse failure is not empty
  {
    const initialData = {
      frameworkUpdates: {
        entityBatchUpdate: {
          mutations: [
            { payload: { commentEntityPayload: { key: 'c1', properties: { commentId: 'c1', content: { content: '普通评论' } }, author: { displayName: '用户甲', channelId: 'UC_c1', avatarThumbnailUrl: 'https://img.test/c1.jpg' }, toolbar: { likeCountNotliked: '12' } } } },
            { payload: { commentEntityPayload: { key: 'c2', properties: { commentId: 'c2', content: { content: '高赞评论' } }, author: { displayName: '用户乙', channelId: 'UC_c2', avatarThumbnailUrl: 'https://img.test/c2.jpg' }, toolbar: { likeCountNotliked: '1.2万' } } } },
          ],
        },
      },
    };
    const html = '<html><script>var ytInitialData = ' + JSON.stringify(initialData) + ';</script></html>';
    const ctx = newHost({}, async (opts, u) => {
      if (u.indexOf('https://www.youtube.com/watch?v=cmt_test') === 0) return res(200, html);
      return null;
    });
    let staleErr = null;
    try { await ctx.plugin.dispatch('comments.get', { id: 123456, limit: 10 }); } catch (e) { staleErr = e; }
    ok(!!staleErr && /ID 已失效/.test(String(staleErr.message)), 'comments.get rejects unknown mapped id with stale error (not empty)');

    // drive through a real search track id from fixture host
    const searchResp = { contents: { sectionListRenderer: { contents: [{ musicShelfRenderer: { contents: [trackMRLIR('cmt_test', '测试歌曲', '测试歌手')] } }] } } };
    const ctx3 = newHost({}, async (opts, u) => {
      if (u === 'https://music.youtube.com/' || u === 'https://www.youtube.com/') return res(200, BOOT_HTML);
      if (u.indexOf('/youtubei/v1/search') >= 0) return res(200, COMMENT_SEARCH_RESP);
      if (u.indexOf('https://www.youtube.com/watch?v=cmt_test') === 0) return res(200, html);
      return null;
    });
    const sr = await ctx3.plugin.dispatch('search.tracks', { q: 'test', limit: 5 });
    const tid = sr.items && sr.items[0] && sr.items[0].id;
    ok(!!tid, 'mock search.tracks returns a mapped track id');
    const cr = await ctx3.plugin.dispatch('comments.get', { id: tid, limit: 10 });
    ok(cr.items.length === 2 && cr.items.every((x) => x.nickname !== '匿名用户'), 'comments parse top-level author nickname/avatar');
    eq(cr.items[0].nickname, '用户甲', 'comments nickname parsed from entity author');
    ok(cr.items[0].avatarUrl.indexOf('c1.jpg') >= 0, 'comments avatar parsed from entity author');
    eq(cr.items[0].likedCount, 12, 'comments likedCount parsed from entity toolbar');
    ok(cr.items[1].likedCount >= 10000, 'comments supports 万 count parsing');
    ok(cr.hot.length >= 2 && cr.hot[0].commentId === 'c2', 'comments.hot is sorted by likedCount');

    const badCtx = newHost({}, async (opts, u) => {
      if (u === 'https://music.youtube.com/') return res(200, BOOT_HTML);
      if (u.indexOf('/youtubei/v1/search') >= 0) return res(200, COMMENT_SEARCH_RESP);
      if (u.indexOf('https://www.youtube.com/watch?v=cmt_test') === 0) return res(200, '<html>no initial data</html>');
      return null;
    });
    const sr2 = await badCtx.plugin.dispatch('search.tracks', { q: 'test', limit: 5 });
    let cErr = null;
    try { await badCtx.plugin.dispatch('comments.get', { id: sr2.items[0].id, limit: 10 }); } catch (e) { cErr = e; }
    ok(!!cErr && /评论页面解析失败/.test(String(cErr.message)) && !/method not found/.test(String(cErr.message)), 'comments parse failure throws readable parse error instead of empty list');
  }

  // 3. stream.resolve: no streamingData -> android_music signatureCipher success
  {
    const ctx = newHost({}, async (opts, u) => {
      if (u === 'https://music.youtube.com/' || u === 'https://www.youtube.com/') return res(200, BOOT_HTML);
      if (u.indexOf('/youtubei/v1/search') >= 0) return res(200, SEARCH_TRACKS_RESP);
      if (u.indexOf('/youtubei/v1/player') >= 0) {
        const cn = clientNameOf(opts);
        if (cn === 'WEB_REMIX') return res(200, { playabilityStatus: { status: 'OK' }, videoDetails: { videoId: 'stream_test' } });
        if (cn === 'ANDROID_MUSIC') {
          return res(200, {
            playabilityStatus: { status: 'OK' },
            videoDetails: { videoId: 'stream_test' },
            streamingData: { formats: [{ mimeType: 'audio/mp4; codecs="mp4a.40.2"', bitrate: 128000, itag: 140, signatureCipher: 'url=' + encodeURIComponent('https://audio.test/stream?foo=1') + '&s=SIG_ABC&sp=sig' }] },
          });
        }
        return res(200, { playabilityStatus: { status: 'UNPLAYABLE', reason: 'unexpected client' } });
      }
      if (u.indexOf('https://audio.test/stream') === 0) return res(206, '0123456789abcdef');
      return null;
    });
    const sr = await ctx.plugin.dispatch('search.tracks', { q: 'test', limit: 5 });
    const r = await ctx.plugin.dispatch('stream.resolve', { ids: [sr.items[0].id], br: 128000 });
    const item = r[String(sr.items[0].id)];
    ok(!!item && item.url.indexOf('https://audio.test/stream?foo=1&sig=SIG_ABC') === 0, 'stream.resolve parses signatureCipher url/sig');
    ok(!!item && item.headers && item.headers['User-Agent'], 'stream.resolve returns playback headers');
    const playerClients = ctx.requests.map((x) => x.url.indexOf('/youtubei/v1/player') >= 0 ? clientNameOf(x) : '').filter(Boolean);
    ok(playerClients.indexOf('WEB_REMIX') >= 0 && playerClients.indexOf('ANDROID_MUSIC') >= 0, 'stream.resolve falls back from WEB_REMIX to ANDROID_MUSIC when primary has no streamingData');
  }

  // 4. stream.resolve: primary direct URL 403 -> backup client visionos HLS success
  {
    const master = '#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="low",DEFAULT=YES,URI="audio_low.m3u8"\n#EXT-X-STREAM-INF:BANDWIDTH=128000,CODECS="mp4a.40.2"\naudio_low.m3u8\n';
    const ctx = newHost({}, async (opts, u) => {
      if (u === 'https://music.youtube.com/' || u === 'https://www.youtube.com/') return res(200, BOOT_HTML);
      if (u.indexOf('/youtubei/v1/search') >= 0) return res(200, SEARCH_TRACKS_RESP);
      if (u.indexOf('/youtubei/v1/player') >= 0) {
        const cn = clientNameOf(opts);
        if (cn === 'WEB_REMIX') {
          return res(200, {
            playabilityStatus: { status: 'OK' },
            videoDetails: { videoId: 'stream_test' },
            streamingData: { formats: [{ mimeType: 'audio/mp4; codecs="mp4a.40.2"', bitrate: 128000, itag: 140, url: 'https://blocked.test/audio?x=1' }] },
          });
        }
        if (cn === 'ANDROID_MUSIC') return res(200, { playabilityStatus: { status: 'LOGIN_REQUIRED', reason: '请登录' } });
        if (cn === 'VISIONOS') {
          return res(200, {
            playabilityStatus: { status: 'OK' },
            videoDetails: { videoId: 'stream_test' },
            streamingData: { hlsManifestUrl: 'https://manifest.googlevideo.com/api/manifest/hls_playlist/test/master.m3u8' },
          });
        }
        return res(200, { playabilityStatus: { status: 'UNPLAYABLE', reason: 'no' } });
      }
      if (u.indexOf('https://blocked.test/audio') === 0) return res(403, 'forbidden');
      if (u.indexOf('https://manifest.googlevideo.com/') === 0) return res(200, master);
      return null;
    });
    const sr = await ctx.plugin.dispatch('search.tracks', { q: 'test', limit: 5 });
    const r = await ctx.plugin.dispatch('stream.resolve', { ids: [sr.items[0].id], br: 128000 });
    const item = r[String(sr.items[0].id)];
    ok(!!item && /manifest\.googlevideo\.com/.test(item.url) && /audio_low\.m3u8$/.test(item.url), 'stream.resolve falls back to backup client HLS after primary direct URL 403');
    const playerClients = ctx.requests.map((x) => x.url.indexOf('/youtubei/v1/player') >= 0 ? clientNameOf(x) : '').filter(Boolean);
    ok(playerClients.indexOf('WEB_REMIX') >= 0 && playerClients.indexOf('ANDROID_MUSIC') >= 0 && playerClients.indexOf('VISIONOS') >= 0, 'stream.resolve tries backup clients after primary direct probe fails');
    ok(ctx.logs.join('\n').indexOf('stream.resolve 直链探测失败') >= 0 && ctx.logs.join('\n').indexOf('HTTP 403') >= 0, 'stream.resolve logs direct probe HTTP status');
  }

  // 5. stream.resolve: all clients unusable -> readable diagnostics with client statuses
  {
    const ctx = newHost({}, async (opts, u) => {
      if (u === 'https://music.youtube.com/' || u === 'https://www.youtube.com/') return res(200, BOOT_HTML);
      if (u.indexOf('/youtubei/v1/search') >= 0) return res(200, SEARCH_TRACKS_RESP);
      if (u.indexOf('/youtubei/v1/player') >= 0) return res(200, { playabilityStatus: { status: 'OK' }, videoDetails: { videoId: 'stream_test' } });
      return null;
    });
    const sr = await ctx.plugin.dispatch('search.tracks', { q: 'test', limit: 5 });
    let err = null;
    try { await ctx.plugin.dispatch('stream.resolve', { ids: [sr.items[0].id], br: 128000 }); } catch (e) { err = e; }
    const msg = String(err && err.message || '');
    includes(msg, 'WEB_REMIX', 'stream.resolve failure includes WEB_REMIX diagnostic');
    includes(msg, 'ANDROID_MUSIC', 'stream.resolve failure includes ANDROID_MUSIC diagnostic');
    includes(msg, 'VISIONOS', 'stream.resolve failure includes VISIONOS diagnostic');
    includes(msg, 'TVHTML5', 'stream.resolve failure includes TVHTML5 diagnostic');
    ok(ctx.logs.join('\n').indexOf('player 客户端诊断') >= 0, 'stream.resolve logs per-client playability/audio diagnostics');
  }

  // 6. account / history failures vs real empty; user.level no fake silent fallback
  {
    const accountOnly = newHost({ cookie: VALID_COOKIE }, accountHandler(async (opts, u) => {
      if (u.indexOf('/youtubei/v1/browse') >= 0) return res(500, 'server error');
      return null;
    }));
    let detailErr = null;
    try { await accountOnly.plugin.dispatch('user.detail', { uid: 0 }); } catch (e) { detailErr = e; }
    ok(!!detailErr && /最近在听加载失败/.test(String(detailErr.message)) && /重试/.test(String(detailErr.message)), 'user.detail surfaces recent-history interface failure for retry instead of empty recentSongs');
    const levelNetCtx = newHost({ cookie: VALID_COOKIE }, async (opts, u) => {
      if (u === 'https://music.youtube.com/' || u === 'https://www.youtube.com/') return res(200, BOOT_HTML);
      if (u.indexOf('/youtubei/v1/account/account_menu') >= 0) return res(500, { error: { code: 500, message: 'backend down' } });
      return null;
    });
    let levelErr = null;
    try { await levelNetCtx.plugin.dispatch('user.level', {}); } catch (e) { levelErr = e; }
    ok(!!levelErr && /请稍后重试|不可用/.test(String(levelErr.message)), 'user.level propagates account validation failure instead of returning silent Lv.0');

    const invalidCookie = newHost({ cookie: VALID_COOKIE }, async (opts, u) => {
      if (u === 'https://music.youtube.com/' || u === 'https://www.youtube.com/') return res(200, BOOT_HTML);
      if (u.indexOf('/youtubei/v1/account/account_menu') >= 0) return res(401, { error: { code: 401, status: 'UNAUTHENTICATED', message: 'unauthorized' } });
      return null;
    });
    let authErr = null;
    try { await invalidCookie.plugin.dispatch('user.detail', { uid: 0 }); } catch (e) { authErr = e; }
    ok(!!authErr && /重新登录/.test(String(authErr.message)), 'user.detail prompts re-login when cookie is expired');
    eq(invalidCookie.getSaved().cookie || '', '', 'expired cookie is cleared from persisted state');
    const invalidLevelCtx = newHost({ cookie: VALID_COOKIE }, async (opts, u) => {
      if (u === 'https://music.youtube.com/' || u === 'https://www.youtube.com/') return res(200, BOOT_HTML);
      if (u.indexOf('/youtubei/v1/account/account_menu') >= 0) return res(401, { error: { code: 401, status: 'UNAUTHENTICATED', message: 'unauthorized' } });
      return null;
    });
    let levelAuthErr = null;
    try { await invalidLevelCtx.plugin.dispatch('user.level', {}); } catch (e) { levelAuthErr = e; }
    ok(!!levelAuthErr && /重新登录/.test(String(levelAuthErr.message)), 'user.level prompts re-login when cookie is expired');

    const emptyCtx = newHost({ cookie: VALID_COOKIE }, accountHandler(async (opts, u) => {
      if (u.indexOf('/youtubei/v1/browse') >= 0) {
        return res(200, { contents: { singleColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { content: { sectionListRenderer: { contents: [{ musicShelfRenderer: { contents: [] } }] } } } }] } } });
      }
      return null;
    }));
    const emptyUser = await emptyCtx.plugin.dispatch('user.detail', { uid: 0 });
    eq(emptyUser.nickname, '测试账号', 'user.detail maps real account nickname');
    ok(Array.isArray(emptyUser.recentSongs) && emptyUser.recentSongs.length === 0, 'user.detail returns empty recentSongs only for real empty history shell');
    ok(emptyUser.userId > 0 && /avatar\.jpg/.test(emptyUser.avatarUrl), 'user.detail maps real account id/avatar');
    const lvl = await emptyCtx.plugin.dispatch('user.level', {});
    ok(lvl.level === 0 && lvl.progress === 0 && lvl.listenSongs === 0, 'user.level returns explicit unsupported level fields (0) after account validation');
    const otherErr = await emptyCtx.plugin.dispatch('user.detail', { uid: 999999999 }).then(() => null).catch((e) => e);
    ok(!!otherErr && otherErr.ytTag === 'unsupported', 'user.detail rejects other uid with explicit unsupported');

    const historyNodes = [
      { playlistPanelVideoRenderer: { videoId: 'hist1', title: { runs: [{ text: '历史歌曲1' }] }, longBylineText: { runs: [{ text: '历史歌手1', navigationEndpoint: { browseEndpoint: { browseId: 'UC_hist1' } } }] }, lengthText: { simpleText: '3:30' }, thumbnail: { thumbnails: [{ url: 'https://img.test/h1.jpg', width: 120, height: 120 }] } } },
      { playlistPanelVideoRenderer: { videoId: 'hist1', title: { runs: [{ text: '重复歌曲' }] }, longBylineText: { runs: [{ text: '历史歌手1' }] }, lengthText: { simpleText: '3:30' } } },
      { playlistPanelVideoRenderer: { videoId: 'hist2', title: { runs: [{ text: '历史歌曲2' }] }, longBylineText: { runs: [{ text: '历史歌手2' }] }, lengthText: { simpleText: '4:00' }, thumbnail: { thumbnails: [{ url: 'https://img.test/h2.jpg', width: 120, height: 120 }] } } },
    ];
    const histCtx = newHost({ cookie: VALID_COOKIE }, accountHandler(async (opts, u) => {
      if (u.indexOf('/youtubei/v1/browse') >= 0) {
        return res(200, {
          contents: {
            singleColumnBrowseResultsRenderer: {
              tabs: [{
                tabRenderer: {
                  content: {
                    sectionListRenderer: {
                      contents: [{ musicPlaylistShelfRenderer: { contents: historyNodes } }],
                    },
                  },
                },
              }],
            },
          },
        });
      }
      return null;
    }));
    const hu = await histCtx.plugin.dispatch('user.detail', { uid: 0 });
    ok(hu.recentSongs.length === 2, 'history parses tracks and deduplicates video ids');
    eq(hu.recentSongs[0].name, '历史歌曲1', 'history keeps most recent order first');
    eq(hu.recentSongs[1].name, '历史歌曲2', 'history preserves second order');
    eq(hu.recentSongs[0].artists[0].name, '历史歌手1', 'history maps artist DTO');
  }

  // 7. subscribed artists/albums IDs map to artist.detail / album.detail; pagination failure is not partial
  {
    const artistPage = {
      contents: { singleColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { content: { sectionListRenderer: { contents: [
        { musicImmersiveHeaderRenderer: { title: { runs: [{ text: '订阅歌手A' }] }, thumbnail: { thumbnails: [{ url: 'https://img.test/artist.jpg', width: 200, height: 200 }] } } },
        { musicShelfRenderer: { contents: [trackMRLIR('art_song1', '歌手歌曲1', '订阅歌手A')] } },
      ] } } } }] } },
    };
    const albumPage = {
      contents: { singleColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { content: { sectionListRenderer: { contents: [
        { musicDetailHeaderRenderer: { title: { runs: [{ text: '收藏专辑A' }] }, subtitle: { runs: [{ text: '订阅歌手A' }] }, thumbnail: { thumbnails: [{ url: 'https://img.test/album.jpg', width: 200, height: 200 }] } } },
        { musicShelfRenderer: { contents: [trackMRLIR('alb_song1', '专辑歌曲1', '订阅歌手A')] } },
      ] } } } }] } },
    };
    const libArtists = {
      contents: { singleColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { content: { sectionListRenderer: { contents: [{
        musicShelfRenderer: { contents: [{
          musicResponsiveListItemRenderer: {
            navigationEndpoint: { browseEndpoint: { browseId: 'MPLAUC_sub_artist', browseEndpointContextSupportedConfigs: { browseEndpointContextMusicConfig: { pageType: 'MUSIC_PAGE_TYPE_ARTIST' } } } },
            flexColumns: [
              { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: '订阅歌手A' }] } } },
              { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: '艺术家' }] } } },
            ],
            thumbnail: { musicThumbnailRenderer: { thumbnail: { thumbnails: [{ url: 'https://img.test/artist.jpg', width: 120, height: 120 }] } } },
          },
        }] },
      }] } } } }] } },
    };
    const libAlbums = {
      contents: { singleColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { content: { sectionListRenderer: { contents: [{
        gridRenderer: { items: [{
          musicTwoRowItemRenderer: {
            navigationEndpoint: { browseEndpoint: { browseId: 'MPREb_sub_album', browseEndpointContextSupportedConfigs: { browseEndpointContextMusicConfig: { pageType: 'MUSIC_PAGE_TYPE_ALBUM' } } } },
            title: { runs: [{ text: '收藏专辑A' }] },
            subtitle: { runs: [{ text: '专辑' }, { text: ' • ' }, { text: '订阅歌手A' }] },
            thumbnailRenderer: { musicThumbnailRenderer: { thumbnail: { thumbnails: [{ url: 'https://img.test/album.jpg', width: 120, height: 120 }] } } },
          },
        }] },
      }] } } } }] } },
    };
    let continuationFails = false;
    const ctx = newHost({ cookie: VALID_COOKIE }, accountHandler(async (opts, u) => {
      if (u.indexOf('/youtubei/v1/browse') < 0) return null;
      const b = parseBody(opts);
      if (b.continuation) {
        if (continuationFails) return res(500, 'page failed');
        return res(200, { continuationContents: { musicShelfRenderer: { contents: [] } } });
      }
      if (b.browseId === 'FEmusic_library_corpus_artists') return res(200, libArtists);
      if (b.browseId === 'FEmusic_liked_albums') return res(200, libAlbums);
      if (b.browseId === 'UC_sub_artist') return res(200, artistPage);
      if (b.browseId === 'MPREb_sub_album') return res(200, albumPage);
      return res(404, '');
    }));
    const artists = await ctx.plugin.dispatch('user.subscribedArtists', { offset: 0, limit: 10 });
    ok(artists.length === 1 && artists[0].name === '订阅歌手A', 'user.subscribedArtists maps real artist item');
    const ad = await ctx.plugin.dispatch('artist.detail', { id: artists[0].id });
    eq(ad.artist.id, artists[0].id, 'subscribed artist id opens matching artist.detail');
    eq(ad.artist.name, '订阅歌手A', 'artist.detail returns matched artist name');
    const as = await ctx.plugin.dispatch('artist.songs', { id: artists[0].id, offset: 0, limit: 10 });
    ok(as.items.length >= 1 && as.items[0].name === '歌手歌曲1', 'subscribed artist id opens artist.songs');

    const albums = await ctx.plugin.dispatch('user.subscribedAlbums', { offset: 0, limit: 10 });
    ok(albums.length === 1 && albums[0].name === '收藏专辑A', 'user.subscribedAlbums maps real album item');
    const albd = await ctx.plugin.dispatch('album.detail', { id: albums[0].id });
    eq(albd.album.id, albums[0].id, 'subscribed album id opens matching album.detail');
    eq(albd.album.name, '收藏专辑A', 'album.detail returns matched album name');
    ok(albd.tracks.length >= 1 && albd.tracks[0].name === '专辑歌曲1', 'album.detail returns album tracks');

    // pagination failure must throw, not return partial/empty
    const contArtists = {
      contents: { singleColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { content: { sectionListRenderer: { contents: [{
        musicShelfRenderer: {
          contents: [libArtists.contents.singleColumnBrowseResultsRenderer.tabs[0].tabRenderer.content.sectionListRenderer.contents[0].musicShelfRenderer.contents[0], { continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token: 'CONT_FAIL' } } } }],
        },
      }] } } } }] } },
    };
    continuationFails = true;
    const libAlbumsCont = JSON.parse(JSON.stringify(libAlbums));
    libAlbumsCont.contents.singleColumnBrowseResultsRenderer.tabs[0].tabRenderer.content.sectionListRenderer.contents[0].gridRenderer.items.push({ continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token: 'CONT_FAIL' } } } });
    const pctx = newHost({ cookie: VALID_COOKIE }, accountHandler(async (opts, u) => {
      if (u.indexOf('/youtubei/v1/browse') < 0) return null;
      const b = parseBody(opts);
      if (b.continuation === 'CONT_FAIL') return res(500, 'page failed');
      if (b.browseId === 'FEmusic_library_corpus_artists') return res(200, contArtists);
      if (b.browseId === 'FEmusic_liked_albums') return res(200, libAlbumsCont);
      return null;
    }));
    let pErr = null;
    try { await pctx.plugin.dispatch('user.subscribedArtists', { offset: 0, limit: 30 }); } catch (e) { pErr = e; }
    ok(!!pErr && /分页失败/.test(String(pErr.message)) && /重试/.test(String(pErr.message)), 'subscribed artists pagination failure throws readable retry error instead of partial list');
    let pEmptyErr = null;
    try { await pctx.plugin.dispatch('user.subscribedAlbums', { offset: 0, limit: 30 }); } catch (e) { pEmptyErr = e; }
    ok(!!pEmptyErr && /分页失败/.test(String(pEmptyErr.message)) && /重试/.test(String(pEmptyErr.message)), 'subscribed albums pagination failure throws readable retry error instead of partial list');
  }

  // 8. artist detail not found / artist.songs failure not silently fallback
  {
    const ctx = newHost({}, async (opts, u) => {
      if (u === 'https://music.youtube.com/') return res(200, BOOT_HTML);
      if (u.indexOf('/youtubei/v1/search') >= 0) return res(200, { contents: { sectionListRenderer: { contents: [{ musicShelfRenderer: { contents: [] } }] } } });
      if (u.indexOf('/youtubei/v1/browse') >= 0) return res(200, { contents: {} });
      return null;
    });
    // obtain artist id through search.artists fixture
    const searchArtistsResp = { contents: { sectionListRenderer: { contents: [{ musicShelfRenderer: { contents: [{ musicResponsiveListItemRenderer: {
      navigationEndpoint: { browseEndpoint: { browseId: 'UC_missing_artist' } },
      flexColumns: [{ musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: '不存在艺人' }] } } }],
    } }] } }] } } };
    const ctx2 = newHost({}, async (opts, u) => {
      if (u === 'https://music.youtube.com/') return res(200, BOOT_HTML);
      if (u.indexOf('/youtubei/v1/search') >= 0) return res(200, searchArtistsResp);
      if (u.indexOf('/youtubei/v1/browse') >= 0) return res(200, { contents: {} });
      return null;
    });
    const sa = await ctx2.plugin.dispatch('search.artists', { q: 'x', limit: 5 });
    let ae = null;
    try { await ctx2.plugin.dispatch('artist.detail', { id: sa.items[0].id }); } catch (e) { ae = e; }
    ok(!!ae && ae.ytTag === 'not_found', 'artist.detail throws not_found for empty unrecognized response');

    const songsArtistPage = {
      contents: { singleColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { content: { sectionListRenderer: { contents: [
        { musicImmersiveHeaderRenderer: { title: { runs: [{ text: '完整歌曲艺人' }] } } },
        { musicShelfRenderer: {
          title: { runs: [{ text: '歌曲', navigationEndpoint: { browseEndpoint: { browseId: 'VLPL_songlist' } } }] },
          contents: [trackMRLIR('songs_hot_1', '热门歌曲1', '完整歌曲艺人')],
        } },
      ] } } } }] } },
    };
    const songsCtx = newHost({}, async (opts, u) => {
      if (u === 'https://music.youtube.com/') return res(200, BOOT_HTML);
      if (u.indexOf('/youtubei/v1/search') >= 0) return res(200, searchArtistsResp);
      if (u.indexOf('/youtubei/v1/browse') >= 0) {
        const b = parseBody(opts);
        if (b.browseId === 'VC_missing_fix') return res(200, songsArtistPage);
        if (b.browseId === 'UC_songs_fail') return res(200, songsArtistPage);
        if (b.browseId === 'VLPL_songlist') return res(500, 'songs list failed');
        return res(200, { contents: {} });
      }
      return null;
    });
    const searchSongsArtist = { contents: { sectionListRenderer: { contents: [{ musicShelfRenderer: { contents: [{ musicResponsiveListItemRenderer: {
      navigationEndpoint: { browseEndpoint: { browseId: 'UC_songs_fail' } },
      flexColumns: [{ musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: '完整歌曲艺人' }] } } }],
    } }] } }] } } };
    const songsCtx2 = newHost({}, async (opts, u) => {
      if (u === 'https://music.youtube.com/') return res(200, BOOT_HTML);
      if (u.indexOf('/youtubei/v1/search') >= 0) return res(200, searchSongsArtist);
      if (u.indexOf('/youtubei/v1/browse') >= 0) {
        const b = parseBody(opts);
        if (b.browseId === 'UC_songs_fail') return res(200, songsArtistPage);
        if (b.browseId === 'VLPL_songlist') return res(500, 'songs list failed');
        return res(200, { contents: {} });
      }
      return null;
    });
    const sas = await songsCtx2.plugin.dispatch('search.artists', { q: 'x', limit: 5 });
    let se = null;
    try { await songsCtx2.plugin.dispatch('artist.songs', { id: sas.items[0].id, offset: 0, limit: 10 }); } catch (e) { se = e; }
    ok(!!se && /艺人歌曲列表加载失败/.test(String(se.message)) && /重试/.test(String(se.message)), 'artist.songs propagates full-list failure instead of silent hot fallback');
  }

  // 9. cookie login persistence/export/logout and no cookie leaking into logs
  {
    const ctx = newHost({}, accountHandler(async () => null));
    const lr = await ctx.plugin.dispatch('auth.login.cookie', { raw: VALID_COOKIE });
    ok(!!lr && lr.ok === true, 'auth.login.cookie succeeds with mock account');
    ok((ctx.getSaved().cookie || '').indexOf('TEST_SECRET_VALUE') >= 0, 'cookie login persists cookie in host state');
    const ex = await ctx.plugin.dispatch('auth.cookie.export', {});
    ok(ex.cookie.indexOf('TEST_SECRET_VALUE') >= 0, 'auth.cookie.export returns complete cookie after login');
    ok(ctx.logs.join('\n').indexOf('TEST_SECRET_VALUE') < 0, 'logs do not print full cookie secret');
    const lo = await ctx.plugin.dispatch('auth.logout', {});
    ok(!!lo && lo.ok === true && (ctx.getSaved().cookie || '') === '', 'auth.logout clears persisted cookie');
    let exErr = null;
    try { await ctx.plugin.dispatch('auth.cookie.export', {}); } catch (e) { exErr = e; }
    ok(!!exErr && exErr.message === '当前未登录，无法导出 Cookie', 'auth.cookie.export rejects after logout');
  }

  // 10. account playlists, liked ids, continuation pagination and like.set
  {
    const created = plTwoRow('PL_own', '自建歌单', 3, '测试账号', true);
    const collected = plTwoRow('PL_col', '收藏歌单', 1, '其他作者', false);
    const dupOwn = plTwoRow('PL_own', '自建歌单副本', 9, '测试账号', true);
    const lmItem = plTwoRow('LM', 'Liked Music', 1, '测试账号', true);
    const library = libraryGridResp([plAddTile(), created, collected], 'LIB_P2');
    const libPage2 = libraryContResp([dupOwn, lmItem], '');

    const noAuth = newHost({});
    for (const item of [
      ['playlist.user', { limit: 100, offset: 0 }, 'playlist.user'],
      ['playlist.likedIds', {}, 'playlist.likedIds'],
      ['like.set', { id: 1234567, like: true }, 'like.set'],
    ]) {
      let e = null;
      try { await noAuth.plugin.dispatch(item[0], item[1]); } catch (err) { e = err; }
      includes(String(e && e.message || ''), 'Cookie', item[2] + ' unauthenticated error instructs Cookie login');
      ok(!!e && e.ytTag === 'auth', item[2] + ' unauthenticated error tag is auth');
    }

    for (const item of [
      ['playlist.user', { limit: 100, offset: 0 }, 'playlist.user'],
      ['playlist.likedIds', {}, 'playlist.likedIds'],
      ['like.set', { id: 1234567, like: false }, 'like.set'],
    ]) {
      const exp = newHost({ cookie: VALID_COOKIE }, async (opts, u) => {
        if (u === 'https://music.youtube.com/' || u === 'https://www.youtube.com/') return res(200, BOOT_HTML);
        if (u.indexOf('/youtubei/v1/account/account_menu') >= 0) return res(401, { error: { code: 401, status: 'UNAUTHENTICATED', message: 'unauthorized' } });
        return null;
      });
      let e = null;
      try { await exp.plugin.dispatch(item[0], item[1]); } catch (err) { e = err; }
      ok(!!e && /重新登录/.test(String(e.message)) && e.ytTag === 'auth', item[2] + ' expired cookie prompts re-login');
      eq(exp.getSaved().cookie || '', '', item[2] + ' expired cookie clears persisted state');
    }

    let browseVllmCount = 0;
    const ctx = newHost({ cookie: VALID_COOKIE }, accountHandler(async (opts, u) => {
      if (u.indexOf('/youtubei/v1/search') >= 0) {
        return res(200, { contents: { sectionListRenderer: { contents: [{ musicShelfRenderer: { contents: [trackMRLIR('like_vid', '红心歌曲', '歌手')] } }] } } });
      }
      if (u.indexOf('/youtubei/v1/browse') >= 0) {
        const b = parseBody(opts);
        if (b.continuation === 'LIB_P2') return res(200, libPage2);
        if (b.continuation === 'PL_T1') return res(200, playlistContResp(['pg2', 'pg1'], 'PL_T2'));
        if (b.continuation === 'PL_T2') return res(200, playlistContResp(['pg3'], ''));
        if (b.browseId === 'FEmusic_liked_playlists') return res(200, library);
        if (b.browseId === 'VLLM') {
          browseVllmCount++;
          return res(200, likedPlaylistResp(['liked_other'], 1, ''));
        }
        if (b.browseId === 'VLPL_own') {
          return res(200, { contents: { singleColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { content: { sectionListRenderer: { contents: [
            { musicResponsiveHeaderRenderer: { title: { runs: [{ text: '自建歌单' }] }, subtitle: { runs: [{ text: '测试账号' }] }, secondSubtitle: { runs: [{ text: '3 首歌' }] } } },
            { musicPlaylistShelfRenderer: { contents: [trackMRLIR('pg1', '歌曲pg1', '歌手'), contItem('PL_T1')] } },
          ] } } } }] } } });
        }
        if (b.browseId === 'VLPL_col') {
          return res(200, { contents: { singleColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { content: { sectionListRenderer: { contents: [
            { musicResponsiveHeaderRenderer: { title: { runs: [{ text: '收藏歌单' }] }, subtitle: { runs: [{ text: '其他作者' }] }, secondSubtitle: { runs: [{ text: '1 首歌' }] } } },
            { musicPlaylistShelfRenderer: { contents: [trackMRLIR('col1', '收藏歌曲', '歌手')] } },
          ] } } } }] } } });
        }
        return res(404, '');
      }
      if (u.indexOf('/youtubei/v1/like/like') >= 0) return res(200, { responseContext: {} });
      if (u.indexOf('/youtubei/v1/like/removelike') >= 0) return res(200, { responseContext: {} });
      return null;
    }));

    const ps = await ctx.plugin.dispatch('playlist.user', { uid: 1, limit: 100, offset: 0 });
    ok(ps.length === 3, 'playlist.user returns liked playlist + deduplicated account playlists across pages');
    eq(ps[0].kind, 'liked', 'playlist.user first item is kind liked');
    eq(ps[0].name, '喜欢的歌曲', 'liked playlist uses 喜欢的歌曲 name');
    ok(ps[0].coverUrl.indexOf('liked.jpg') >= 0 && ps[0].trackCount === 1, 'liked playlist maps real cover/trackCount from header');
    eq(ps[0].creatorName, '测试账号', 'liked playlist creatorName uses account nickname');
    eq(ps[0].subscribed, false, 'liked playlist subscribed=false');
    const own = ps.filter(function (x) { return x.name === '自建歌单'; })[0];
    const col = ps.filter(function (x) { return x.name === '收藏歌单'; })[0];
    ok(!!own && own.kind === 'created' && own.subscribed === false, 'owned playlist maps kind=created subscribed=false');
    ok(!!col && col.kind === 'collected' && col.subscribed === true, 'collected playlist maps kind=collected subscribed=true');
    ok(!!own && ps.filter(function (x) { return x.id === own.id; }).length === 1, 'same playlist is not duplicated across kinds/sections');
    ok(ps.every(function (x) { return !!x.kind && typeof x.subscribed === 'boolean'; }), 'playlist.user items include kind and subscribed');

    const ownDetail = await ctx.plugin.dispatch('playlist.get', { id: own.id });
    eq(ownDetail.info.kind, 'created', 'playlist.get preserves account playlist kind created');
    ok(ownDetail.tracks.length === 3 && ownDetail.tracks[0].name === '歌曲pg1' && ownDetail.tracks[2].name === '歌曲pg3', 'playlist.get follows continuation pages for account playlist');
    eq(ownDetail.info.trackCount, 3, 'account playlist info keeps real header trackCount');
    const colDetail = await ctx.plugin.dispatch('playlist.get', { id: col.id });
    eq(colDetail.info.kind, 'collected', 'playlist.get maps collected playlist kind');
    eq(colDetail.info.subscribed, true, 'playlist.get collected playlist subscribed=true');

    const likedId = ps[0].id;
    const likedDetail = await ctx.plugin.dispatch('playlist.get', { id: likedId });
    eq(likedDetail.info.kind, 'liked', 'playlist.get maps liked playlist kind');
    eq(likedDetail.tracks.length, 1, 'liked playlist detail returns initial tracks');
    const otherId = likedDetail.tracks[0].id;
    const likedTracks = await ctx.plugin.dispatch('playlist.tracks', { pid: likedId, offset: 0, limit: 10 });
    ok(likedTracks.items.length === 1 && likedTracks.items[0].id === otherId && likedTracks.hasMore === false, 'playlist.tracks opens liked playlist');
    const idsBefore = await ctx.plugin.dispatch('playlist.likedIds', { uid: 1 });
    ok(idsBefore.length === 1 && idsBefore[0] === otherId, 'playlist.likedIds returns real liked track ids');

    const sr = await ctx.plugin.dispatch('search.tracks', { q: '红心', limit: 5 });
    const likeId = sr.items[0].id;
    const vllmBefore = browseVllmCount;
    const lr = await ctx.plugin.dispatch('like.set', { id: likeId, like: true });
    ok(lr && lr.ok === true && lr.liked === true, 'like.set returns success for like');
    const likeReq = ctx.requests.filter(function (x) { return x.url.indexOf('/youtubei/v1/like/like') >= 0; })[0];
    ok(!!likeReq && likeReq.method === 'POST', 'like.set calls InnerTube like/like via POST');
    ok(parseBody(likeReq).target && parseBody(likeReq).target.videoId === 'like_vid', 'like.set body carries target.videoId');
    ok(/SAPISIDHASH/.test(likeReq.headers.Authorization || ''), 'like.set sends SAPISIDHASH auth header');
    ok(/__Secure-3PAPISID=TEST_SECRET_VALUE/.test(likeReq.headers.Cookie || ''), 'like.set sends persisted cookie');
    const idsAfterLike = await ctx.plugin.dispatch('playlist.likedIds', { uid: 1 });
    ok(idsAfterLike.length === 2 && idsAfterLike[0] === likeId && idsAfterLike[1] === otherId, 'like.set updates likedIds local state immediately');
    eq(browseVllmCount, vllmBefore, 'likedIds local state avoids refetch after like');
    const likedAfterLike = await ctx.plugin.dispatch('playlist.get', { id: likedId });
    ok(likedAfterLike.tracks.length === 2 && likedAfterLike.tracks[0].id === likeId && likedAfterLike.info.trackCount === 2, 'like.set updates 我喜欢的 playlist cache immediately');

    const ur = await ctx.plugin.dispatch('like.set', { id: likeId, like: false });
    ok(ur && ur.ok === true && ur.liked === false, 'like.set returns success for unlike');
    const unlikeReq = ctx.requests.filter(function (x) { return x.url.indexOf('/youtubei/v1/like/removelike') >= 0; })[0];
    ok(!!unlikeReq && parseBody(unlikeReq).target.videoId === 'like_vid', 'like.set calls like/removelike for unlike');
    const idsAfterUnlike = await ctx.plugin.dispatch('playlist.likedIds', { uid: 1 });
    ok(idsAfterUnlike.length === 1 && idsAfterUnlike[0] === otherId, 'unlike updates likedIds local state immediately');
    const likedAfterUnlike = await ctx.plugin.dispatch('playlist.get', { id: likedId });
    ok(likedAfterUnlike.tracks.length === 1 && likedAfterUnlike.tracks[0].id === otherId && likedAfterUnlike.info.trackCount === 1, 'unlike updates 我喜欢的 playlist cache immediately');
    ok(ctx.logs.join('\n').indexOf('TEST_SECRET_VALUE') < 0, 'playlist/like logs do not leak cookie secret');

    // unavailable / invalid song before request
    let unavailableErr = null;
    const likeReqCountBefore = ctx.requests.filter(function (x) { return x.url.indexOf('/youtubei/v1/like/') >= 0; }).length;
    try { await ctx.plugin.dispatch('like.set', { id: 999999999, like: true }); } catch (e) { unavailableErr = e; }
    ok(!!unavailableErr && unavailableErr.ytTag === 'unavailable' && /歌曲不可用/.test(String(unavailableErr.message)), 'like.set returns explicit unavailable error for unmapped song');
    eq(ctx.requests.filter(function (x) { return x.url.indexOf('/youtubei/v1/like/') >= 0; }).length, likeReqCountBefore, 'unavailable song does not send fake like request');

    // keep playlist.user pagination failure readable
    const libFailCtx = newHost({ cookie: VALID_COOKIE }, accountHandler(async (opts, u) => {
      if (u.indexOf('/youtubei/v1/browse') >= 0) {
        const b = parseBody(opts);
        if (b.continuation === 'LIB_P2') return res(500, 'library page failed');
        if (b.browseId === 'FEmusic_liked_playlists') return res(200, libraryGridResp([plAddTile(), created], 'LIB_P2'));
        return null;
      }
      return null;
    }));
    let libFailErr = null;
    try { await libFailCtx.plugin.dispatch('playlist.user', { uid: 1, limit: 100, offset: 0 }); } catch (e) { libFailErr = e; }
    ok(!!libFailErr && /账号歌单分页失败/.test(String(libFailErr.message)) && /重试/.test(String(libFailErr.message)), 'playlist.user pagination failure throws readable retry error instead of partial');

    // playlist.get pagination failure must throw, not return partial tracks
    const failCtx = newHost({ cookie: VALID_COOKIE, idMap: { 'p:PL_fail': 3333333 }, revMap: { '3333333': 'p:PL_fail' } }, accountHandler(async (opts, u) => {
      if (u.indexOf('/youtubei/v1/browse') < 0) return null;
      const b = parseBody(opts);
      if (b.continuation === 'PL_FAIL') return res(500, 'playlist page failed');
      if (b.browseId === 'VLPL_fail') {
        return res(200, { contents: { singleColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { content: { sectionListRenderer: { contents: [
          { musicResponsiveHeaderRenderer: { title: { runs: [{ text: '分页失败歌单' }] }, secondSubtitle: { runs: [{ text: '2 首歌' }] } } },
          { musicPlaylistShelfRenderer: { contents: [trackMRLIR('fail1', '第一首', '歌手'), contItem('PL_FAIL')] } },
        ] } } } }] } } });
      }
      return null;
    }));
    let pageErr = null;
    try { await failCtx.plugin.dispatch('playlist.get', { id: 3333333 }); } catch (e) { pageErr = e; }
    ok(!!pageErr && /分页加载失败/.test(String(pageErr.message)) && /重试/.test(String(pageErr.message)), 'playlist.get continuation failure throws readable retry error');
    let pageTracksErr = null;
    try { await failCtx.plugin.dispatch('playlist.tracks', { pid: 3333333, offset: 0, limit: 30 }); } catch (e) { pageTracksErr = e; }
    ok(!!pageTracksErr && /分页加载失败/.test(String(pageTracksErr.message)) && /重试/.test(String(pageTracksErr.message)), 'playlist.tracks continuation failure throws readable retry error');

    // cookie invalid during playlist.get clears state with re-login message
    const expiredDetailCtx = newHost({ cookie: VALID_COOKIE, idMap: { 'p:PL_col': 4444444 }, revMap: { '4444444': 'p:PL_col' } }, accountHandler(async (opts, u) => {
      if (u.indexOf('/youtubei/v1/browse') >= 0) return res(401, { error: { code: 401, status: 'UNAUTHENTICATED', message: 'unauthorized' } });
      return null;
    }));
    let expiredDetailErr = null;
    try { await expiredDetailCtx.plugin.dispatch('playlist.get', { id: 4444444 }); } catch (e) { expiredDetailErr = e; }
    ok(!!expiredDetailErr && /重新登录/.test(String(expiredDetailErr.message)), 'playlist.get cookie expiry prompts re-login');
    eq(expiredDetailCtx.getSaved().cookie || '', '', 'playlist.get cookie expiry clears persisted cookie');

    // >500 tracks are not silently truncated; continuation pages accumulate and slice works
    const bigInitial = [];
    const bigPage2 = [];
    const bigPage3 = [];
    for (let n = 0; n < 501; n++) {
      if (n < 200) bigInitial.push('big_' + n);
      else if (n < 400) bigPage2.push('big_' + n);
      else bigPage3.push('big_' + n);
    }
    const bigCtx = newHost({ idMap: { 'p:PL_big': 5555555 }, revMap: { '5555555': 'p:PL_big' } }, async (opts, u) => {
      if (u === 'https://music.youtube.com/' || u === 'https://www.youtube.com/') return res(200, BOOT_HTML);
      if (u.indexOf('/youtubei/v1/browse') < 0) return null;
      const b = parseBody(opts);
      if (!b.continuation && b.browseId === 'VLPL_big') {
        const items = bigInitial.map(function (v) { return trackMRLIR(v, '歌曲' + v, '歌手'); });
        items.push(contItem('BIG_1'));
        return res(200, { contents: { singleColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { content: { sectionListRenderer: { contents: [
          { musicResponsiveHeaderRenderer: { title: { runs: [{ text: '大歌单' }] }, secondSubtitle: { runs: [{ text: '501 首歌' }] } } },
          { musicPlaylistShelfRenderer: { contents: items } },
        ] } } } }] } } });
      }
      if (b.continuation === 'BIG_1') return res(200, playlistContResp(bigPage2, 'BIG_2'));
      if (b.continuation === 'BIG_2') return res(200, playlistContResp(bigPage3, ''));
      return res(404, '');
    });
    const bigDetail = await bigCtx.plugin.dispatch('playlist.get', { id: 5555555 });
    eq(bigDetail.tracks.length, 501, 'playlist.get loads more than 500 tracks via continuation pages');
    const bigPage = await bigCtx.plugin.dispatch('playlist.tracks', { pid: 5555555, offset: 495, limit: 10 });
    ok(bigPage.items.length === 6 && bigPage.items[5].name === '歌曲big_500' && bigPage.hasMore === false && bigPage.total === 501, 'playlist.tracks supports offsets beyond 500 without truncation');

    // liked IDs pagination, dedupe and order (no 500 limit)
    const likedCtx = newHost({ cookie: VALID_COOKIE }, accountHandler(async (opts, u) => {
      if (u.indexOf('/youtubei/v1/browse') < 0) return null;
      const b = parseBody(opts);
      if (!b.continuation && b.browseId === 'VLLM') return res(200, likedPlaylistResp(['lk1', 'lk2'], 4, 'LIKED_2'));
      if (b.continuation === 'LIKED_2') return res(200, playlistContResp(['lk2', 'lk3'], 'LIKED_3'));
      if (b.continuation === 'LIKED_3') return res(200, playlistContResp(['lk4'], ''));
      return res(404, '');
    }));
    const likedIds = await likedCtx.plugin.dispatch('playlist.likedIds', { uid: 1 });
    ok(likedIds.length === 4 && new Set(likedIds).size === 4, 'playlist.likedIds paginates all pages and deduplicates ids');
    // verify order stable against playlist.get using a seeded LM mapping
    const likedOrderCtx = newHost({ cookie: VALID_COOKIE, idMap: { 'p:LM': 6666666 }, revMap: { '6666666': 'p:LM' } }, accountHandler(async (opts, u) => {
      if (u.indexOf('/youtubei/v1/browse') < 0) return null;
      const b = parseBody(opts);
      if (!b.continuation && b.browseId === 'VLLM') return res(200, likedPlaylistResp(['lk1', 'lk2'], 4, 'LIKED_2'));
      if (b.continuation === 'LIKED_2') return res(200, playlistContResp(['lk2', 'lk3'], 'LIKED_3'));
      if (b.continuation === 'LIKED_3') return res(200, playlistContResp(['lk4'], ''));
      return res(404, '');
    }));
    const expectedLikedDetail = await likedOrderCtx.plugin.dispatch('playlist.get', { id: 6666666 });
    const expectedIds = expectedLikedDetail.tracks.map(function (t) { return t.id; });
    const orderedLikedIds = await likedOrderCtx.plugin.dispatch('playlist.likedIds', { uid: 1 });
    eq(JSON.stringify(orderedLikedIds), JSON.stringify(expectedIds), 'playlist.likedIds preserves real playlist order after dedupe');

    const likedFailCtx = newHost({ cookie: VALID_COOKIE }, accountHandler(async (opts, u) => {
      if (u.indexOf('/youtubei/v1/browse') < 0) return null;
      const b = parseBody(opts);
      if (!b.continuation && b.browseId === 'VLLM') return res(200, likedPlaylistResp(['lk1'], 2, 'LIKED_FAIL'));
      if (b.continuation === 'LIKED_FAIL') return res(500, 'liked page failed');
      return null;
    }));
    let likedFailErr = null;
    try { await likedFailCtx.plugin.dispatch('playlist.likedIds', { uid: 1 }); } catch (e) { likedFailErr = e; }
    ok(!!likedFailErr && /分页加载失败/.test(String(likedFailErr.message)) && /重试/.test(String(likedFailErr.message)), 'playlist.likedIds continuation failure throws readable retry error instead of partial ids');

    // like.set error mapping: not found, gated, server error
    const errorCases = [
      { key: 'v:bad_vid', id: 7777771, status: 404, body: { error: { code: 404, message: 'Video not found' } }, pattern: /歌曲不可用|已下架/, label: 'like.set maps not-found video to unavailable error' },
      { key: 'v:gated_vid', id: 7777772, status: 200, body: { actions: [{ showEngagementPanelEndpoint: {} }] }, pattern: /账号验证/, label: 'like.set rejects gated response instead of fake success' },
      { key: 'v:err_vid', id: 7777773, status: 500, body: { error: { code: 500, message: 'backend down' } }, pattern: /喜欢歌曲失败|重试/, label: 'like.set maps server failure to readable retry error' },
    ];
    for (const ec of errorCases) {
      const errCtx = newHost({ cookie: VALID_COOKIE, idMap: { [ec.key]: ec.id }, revMap: { [String(ec.id)]: ec.key } }, accountHandler(async (opts, u) => {
        if (u.indexOf('/youtubei/v1/like/like') >= 0) return res(ec.status, ec.body);
        return null;
      }));
      let err = null;
      try { await errCtx.plugin.dispatch('like.set', { id: ec.id, like: true }); } catch (e) { err = e; }
      ok(!!err && ec.pattern.test(String(err.message)), ec.label);
    }
  }

  console.log('SUMMARY: passed=' + passed + ', failed=' + failed);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error('UNEXPECTED TEST ERROR:', e && e.stack || e);
  process.exit(1);
});

// shared fixtures (function declarations are hoisted, so defined below for readability)
function searchResp() {}