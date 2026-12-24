# YouTube Music 插件 | Music-Plugin-YouTubeMusic

**「音乐」播放器的 YouTube Music 在线源插件仓库**：与主程序仓库 [`ciaotanjiajun/Music`](https://github.com/ciaotanjiajun/Music) 完全分离，只维护 YouTube Music「`ytmusic`」这一个在线源，源码位于 `plugins/ytmusic/plugin.js`。单文件 UTF-8 JavaScript，同一份脚本在 Windows 与 Android 宿主「QuickJS 运行时」上运行；联网统一走宿主 `musicHost.request`，不依赖平台专属二进制或外部服务端。

其他在线源不在本仓库 | 每个在线源独立一个插件仓库，互不牵连。

> [!IMPORTANT]
> ### 免责与分发来源声明
>
> 1. **零中转服务器**：本仓库只分发 JavaScript 插件脚本，**不设立、不运营、不持有任何用于存储、托管或分发音频流、歌词、封面或元数据的服务器**。
> 2. **数据源直连**：插件在运行时由用户本机**直接向 YouTube / YouTube Music 公开接口请求**曲目信息、封面、歌词与音频流；用户自行提供的登录 Cookie「`__Secure-3PAPISID` 等」只保存在用户本机「宿主数据目录 `<数据根>/plugins/ytmusic/state.json`」。
> 3. **原包与安全**：插件不对在线源返回的任何内容做二次打包、注入或篡改，不内置任何密钥、代理，不绕过付费、DRM 或地区限制。
> 4. **版权与合规**：所有音频、歌词、封面、商标的版权均归各自权利人所有。用户需自行判断使用场景的合法性，并遵守 YouTube 服务条款与版权规范。本仓库与插件均与 YouTube Music 官方无任何隶属关系。

## 目录

- [YouTube Music 插件 | Music-Plugin-YouTubeMusic](#youtube-music-插件--music-plugin-youtubemusic)
  - [目录](#目录)
  - [特性概览](#特性概览)
  - [支持的在线源](#支持的在线源)
  - [安装](#安装)
  - [插件协议](#插件协议)
  - [发布与 CI](#发布与-ci)
  - [已知限制](#已知限制)
  - [免责声明](#免责声明)

## 特性概览

- **免登录可用 + 可选 Cookie 登录**：无需账号即可搜索、取流播放、歌词、歌单、推荐与榜单；登录仅开放 Cookie「`__Secure-3PAPISID` 等」方式，支持粘贴整串 Cookie 或单独粘贴 `__Secure-3PAPISID` 的 Value，登录后可访问自有账号有权访问的内容。Google OAuth 设备码登录经评估需要应用 `client_id` / `client_secret`，且 OAuth 令牌无法替代 YouTube Music 的 Cookie / `SAPISIDHASH` 会话，本插件不内置任何密钥，因此未启用；`auth.qr.create` / `auth.qr.poll` 与手机号 / 短信登录会返回明确的 Cookie 登录步骤和可读说明，不再返回 `method not found`。
- **在线搜索**：支持曲目 | 艺人 | 专辑 | 歌单四类检索与翻页「continuation」；`search.users` | `search.podcastShows` | `search.mvs` 抛出明确 `unsupported` 错误，不返回空列表占位，也不返回 `method not found`。
- **动态公开配置**：每次会话从 `https://music.youtube.com/` 首页公开页面解析 `INNERTUBE_API_KEY` | `INNERTUBE_CLIENT_VERSION` | `VISITOR_DATA` | `GL`，不内置固定密钥；配置缺失时使用按当天日期生成的回退客户端版本号。
- **播放取流**：调用 `player` 接口并检查 `streamingData` 中确实存在音频格式或 `hlsManifestUrl`，不再只看 `playabilityStatus.status=OK`；主客户端「`web_music` / `WEB_REMIX`」没有可用音频，或音频直链校验与 HLS 回退均失败时，会继续尝试 `android_music`、`visionos`、`tv_samsung` 备用客户端并实际探测其音频地址。`collectAudioFormats` 同时处理 `url`、`signatureCipher`、`cipher` 三种格式并解出音频地址，检测 `n` 节流参数「legacy 转换函数可在安全求值条件下替换，失败时保留原始 `n` 并记录日志，不伪造地址」。每个客户端都会记录 `client` | `playabilityStatus` | 是否有音频格式 | 失败原因；候选直链逐条发 `Range: bytes=0-15` 请求校验并记录 HTTP 状态码与具体失败原因，全部不可用时回退 `hlsManifestUrl` 主清单与音频子清单；仍失败时错误文案附带客户端诊断与直链失败明细。返回的 `headers` 仅含 `User-Agent` | `Referer` | `Origin`，不回传 Cookie；不生成 PO Token、不绕过付费 / DRM / 地区限制。
- **可读错误**：登录限制、年龄限制、会员 / 付费内容、地区受限、私享视频、版权限制、下架 / 不可用、网络不可达、HTTP 401 / 403 / 429 / 5xx 均抛出明确中文文案；取流失败附带客户端与直链诊断，不返回伪造地址。
- **歌词**：`lyric.get` 返回 `{ lrc, translated, romaji, yrc, ytlrc, yromalrc, message }`。优先请求移动端歌词页，把带时间轴歌词转换为行级 `[mm:ss.xx]` LRC；没有可用时间轴时只返回**不带时间戳的纯文本静态歌词**，不按曲目时长估算或伪造时间轴（宿主会静态展示，避免高亮漂移），并在 `message` 中注明「仅静态歌词…未估算时间轴」。timed lyrics 解析异常时记录诊断日志（`id`、`lyricsId`、mobile / web browse 状态与错误）；`withRomaji` 严格生效（`false` 时 `romaji` 必为空串）；仅当接口实际返回翻译 / 罗马音侧栏字段时才解析，YouTube Music 官方未提供时 `translated` | `romaji` | `yrc` | `ytlrc` | `yromalrc` 均诚实返回空字符串，不伪造逐字歌词。无歌词返回空结构与可读原因。
- **发现 | 推荐 | 榜单**：当前**不声明 `recommend.daily`，也不声明 `fm`**，发现页不展示每日推荐与私人 FM；`recommend.fm` | `fm.trash` 返回明确不支持说明，不伪造队列数据。`recommend.playlists` 从首页收集歌单，不足时从榜单补齐；`charts.list` 解析全球榜单「每日 / 每周 / 每月」歌单与更新频率；`playlist.hot` 优先取榜单歌单。`recommend.daily` 方法仅作兼容保留但未写入 `@capabilities`，宿主发现页不会请求或展示；全部基于公开首页与榜单数据，不伪造推荐。
- **歌单（只读）| 艺人 | 专辑**：`playlist.get` 解析歌单头与曲目（含 continuation 分页，上限 500 首，2 分钟缓存），无歌单头的自动生成电台歌单回退曲目信息；`playlist.tracks` 只读分页，写操作抛出明确只读错误；`playlist.create` | `playlist.subscribe` | `playlist.update` | `playlist.delete` | `playlist.reorder` | `like.set` 均抛出「歌单能力仅为只读」的可读错误，不返回 `method not found`；`playlist.user` | `playlist.likedIds` 暂不支持账号歌单 / 收藏列表并给出明确原因；`artist.detail` | `artist.songs` 解析艺人头、简介、热门歌曲与完整歌曲列表；`album.detail` 解析专辑头、曲目（上限 300 首），`publishTimeMs` 保持 `0`，不虚构具体发行日期。
- **评论（只读）**：`comments.get` 只读解析 YouTube 评论区的首屏真实评论，按真实 `commentEntityPayload` 结构读取顶层 `author` / `toolbar`（正确映射昵称、头像、频道与点赞数），并基于已加载真实评论按点赞数排序导出 `hot`（最多 5 条），不伪造热门评论或占位 0；解析失败或接口异常抛出可读错误，不返回空列表冒充真实空。已在 `@capabilities` 声明 `comment` 与 `comment.readonly`，宿主展示评论入口；`comments.add` | `comments.delete` 抛出「评论能力仅为只读浏览」的明确拒绝原因。
- **账号登录**：`auth.login.cookie` 支持整串 Cookie 或单独粘贴 `__Secure-3PAPISID` 的 Value，清理并校验 `__Secure-3PAPISID`「兼容 `__Secure-1PAPISID` / `SAPISID`」，先向 `account/account_menu` 验证 Cookie 有效再落盘；`auth.cookie.help` 无入参返回 `mode: single`、`fields: ['__Secure-3PAPISID']`、`summary`、`steps` 与 `placeholder`；`auth.cookie.export` 已登录返回 `{ cookie: '完整 Cookie 字符串' }`，未登录抛「当前未登录，无法导出 Cookie」；登录成功持久化 Cookie，`auth.logout` 清空插件内 `state.cookie`；`auth.account` 返回登录态账号昵称 / 头像 / 数值 ID，检测 Cookie 失效时清理本地凭证；其他接口遇到 HTTP 401 / 未认证错误也会清理失效 Cookie 并提示重新登录；日志与错误文案不包含 Cookie 或 Token。
- **账号资料与最近在听**：`@capabilities` 声明 `user`，实现 `user.detail`、`user.level`、`user.subscribedArtists` 与 `user.subscribedAlbums`。`user.detail` 使用现有 `authAccount` 返回的真实账号信息作为 `userId` | `nickname` | `avatarUrl` 来源；YouTube Music 不提供关注、粉丝、个人动态这类社交图谱数据，因此 `user.detail` 不返回 `follows` | `followeds` | `eventCount` 占位 `0`，`user.follows` | `user.followers` | `user.events` 明确抛出 `unsupported` 错误，不返回 `[]` 或 `method not found`；签名、听歌量、生日、省份、城市等拿不到的字段仍诚实返回空字符串或 `0`。最近在听通过 InnerTube `browse`「`browseId: FEmusic_history`」获取，解析 `musicShelfRenderer` | `musicPlaylistShelfRenderer` | `musicResponsiveListItemRenderer` | `playlistPanelVideoRenderer` 等曲目节点，映射为现有曲目 DTO，按视频 ID 去重并保持最近播放顺序，上限 30 首；历史接口失败、解析异常或 Cookie 失效时 `user.detail` 抛出可读错误并提示稍后重试 / 重新登录，只有接口明确返回空列表状态时才返回空 `recentSongs`，不把失败显示为「暂无记录」。未登录、Cookie 失效或账号校验接口失败时 `user.detail` / `user.level` 抛出可读认证或重试错误，不返回全 0 空资料或 Lv.0 占位；传入其他用户 `uid` 时抛出明确 `unsupported`。`user.subscribedArtists` 从 `FEmusic_library_corpus_artists` 读取当前账号订阅的歌手 / 频道并映射为艺人 DTO；`user.subscribedAlbums` 从 `FEmusic_liked_albums` 读取资料库保存的专辑并映射为专辑 DTO；两者支持分页、去重，未登录提示登录，接口失败（含分页失败）抛出可读重试错误，不返回部分列表或空数组冒充结果，只有接口明确返回空列表标记时才返回 `[]`。`user.level` 在账号校验通过后返回 `{ level: 0, progress: 0, listenSongs: 0, nextPlayCount: 0 }`（YouTube Music 没有等级体系），不伪造平台等级。
- **纯 JavaScript**：无任何宿主扩展依赖，内置 SHA-1 / UTF-8 工具用于 `SAPISIDHASH` 鉴权；数值 ID 与 YouTube 原始 ID 的映射持久化在 `state.json`「上限 9000 条」，重启后旧 ID 仍可使用。

## 支持的在线源

| 在线源 | 标识 | 搜索 \| 详情 | 登录 | 账号资料 | 歌单 | 推荐 \| 榜单 | 歌词 | 评论 |
|---|---|---|---|---|---|---|---|---|
| **YouTube Music** | `ytmusic` | ✅ 曲目 / 艺人 / 专辑 / 歌单 | ✅ Cookie | ✅ 资料 / 最近在听 / 订阅频道与收藏专辑 | 👁 只读浏览 | ✅ 推荐歌单 \| 榜单 | ✅ 行级时间轴 + 无时间轴静态文本 | 👁 只读浏览 |

说明：

- 当前源码：[`plugins/ytmusic/plugin.js`](plugins/ytmusic/plugin.js)，`@capabilities`：`search, track, stream, lyric, playlist, playlist.readOnly, comment, comment.readonly, recommend, chart, artist, album, user, auth, auth.cookie`。
- 只声明真实已实现的能力：`playlist` 与 `comment` 以及只读标记已写入 `@capabilities`；其中宿主精确按 `playlist.readOnly`（大写 O）识别只读，声明后主程序会隐藏创建 / 编辑 / 删除 / 收藏 / 排序 / 喜欢等写入口并显示「当前音源仅支持浏览歌单」；`comment.readonly` 仅作说明，宿主当前不检查该标记，评论写入口由插件抛出明确只读错误拒绝。`user` 对应已实现的 `user.detail` / `user.level` / `user.subscribedArtists` / `user.subscribedAlbums`，不追加未实现的 `user.follows` / `user.followers` / `user.events`；未声明 `recommend.daily`、`recommend.public` 与 `fm`，发现页不展示每日推荐与私人 FM；未实现 MV、播客、扫码 / 设备码 / 短信登录、账号歌单 / 收藏歌曲读取与评论发布，因此未声明 `mv` / `podcast` / `auth.qr` 等能力；`recommend.fm` / `fm.trash` 也返回明确的不支持说明，而不是 `method not found`。
- 发布类型只由 tag 与 GitHub Release 的 Pre-release 标记区分。

## 安装

- 应用内「设置 → 插件管理」或插件页的「官方插件」卡片一键安装 | 更新：宿主会从本仓库最新 Release 下载 `ytmusic.js` 并比较 `@version`。
- 手动安装地址：<https://github.com/ciaotanjiajun/Music-Plugin-YouTubeMusic/releases/latest/download/ytmusic.js>
- 也可以在播放器插件页「＋」里「从地址导入」或「从文件导入」该 `.js`「Android 走 SAF」。
- 安装后落盘在宿主数据目录 `<数据根>/plugins/ytmusic/`「`plugin.js` | `manifest.json` | `state.json`」；Windows 与 Android 完全同构。
- 当前发布记录：`2026.12.24.5`「tag `ytmusic-v2026.12.24.5`，GitHub Pre-release，资产 `ytmusic.js`，大小 `177748` 字节，SHA-256 `61ea134d220d37dbc5aea78701fe9087c913058b7da37ff94ca2eaf7bfa5f1ba`」：<https://github.com/ciaotanjiajun/Music-Plugin-YouTubeMusic/releases/tag/ytmusic-v2026.12.24.5>；`2026.12.24.4`「tag `ytmusic-v2026.12.24.4`，GitHub Pre-release，资产 `ytmusic.js`，大小 `171607` 字节，SHA-256 `636ff2595f1d83a76a2d8b1b690c1b7358c793e0d58ccdd11903e3a4173bc90e`」：<https://github.com/ciaotanjiajun/Music-Plugin-YouTubeMusic/releases/tag/ytmusic-v2026.12.24.4>；`2026.12.24`「tag `ytmusic-v2026.12.24`，Latest，普通 Release，资产 `ytmusic.js`，大小 `160000` 字节，SHA-256 `cf4949ffd2ba2ec7ded626a7dba325bd829c4db113bb66b93a41b983acb87edc`」：<https://github.com/ciaotanjiajun/Music-Plugin-YouTubeMusic/releases/latest/download/ytmusic.js>；更早的 `2026.12.24.3`、`2026.12.24.2` 与 `2026.12.24.1` 均为 GitHub Pre-release。

### Cookie 登录步骤（`ytmusic`）

1. 使用浏览器打开 <https://music.youtube.com> 并登录你的 Google 账号（确保能看到自己的头像 / 账号菜单）。
2. 按 `F12` 打开开发者工具，切换到 **应用 / Application** → **Cookies** → `https://music.youtube.com`。
3. 找到 `__Secure-3PAPISID`，复制 / Copy 它的 **Value**；或右键复制整串 Cookie（必须包含 `__Secure-3PAPISID=...`，同时带 `SID` / `HSID` / `SSID` / `APISID` 等更稳定）。
4. 回到播放器「登录 → Cookie」页签粘贴。插件既接受整串 Cookie，也接受单独粘贴 `__Secure-3PAPISID` 的 Value；宿主也可通过 `auth.cookie.help` 获取同一份 `mode: single` 说明、必填字段与 `placeholder`。
5. 若 Cookie 过期或被登出，`auth.account` 或其他接口会检测到失效、清理本地凭证并提示重新按上述步骤获取；`auth.cookie.export` 在已登录时返回 `{ cookie }` 供宿主保存，未登录时抛出「当前未登录，无法导出 Cookie」；`auth.logout` 清空插件内 `state.cookie`。登录相关日志不会写入 Cookie / Token。
6. 已知宿主问题：较早版本主程序的登录页 Cookie 字段名对 `ytmusic` 仍显示 `MUSIC_U`（`login_page.dart` 仅区分 `bilibili`），请以 `__Secure-3PAPISID` 为准，不要复制 `MUSIC_U`。

## 插件协议

- 单文件 JavaScript，头部 JSDoc 声明 `@id` | `@name` | `@version` | `@description` | `@author` | `@capabilities` | `@updateUrl`；
- 导出 `module.exports = { dispatch(method, params) }`；
- 当前 `ytmusic` 插件实现的方法：`handshake`、`shutdown`、`search.tracks` | `search.artists` | `search.albums` | `search.playlists`、`track.detail`、`stream.resolve`、`lyric.get`、`playlist.get` | `playlist.tracks` | `playlist.hot`、`recommend.playlists`、`charts.list`、`artist.detail` | `artist.songs`、`album.detail`、`comments.get`（`comments.add` | `comments.delete` 明确提示仅支持只读）、`user.detail` | `user.level` | `user.subscribedArtists` | `user.subscribedAlbums`、`auth.state` | `auth.account` | `auth.login.cookie` | `auth.cookie.help` | `auth.cookie.export` | `auth.logout`；`search.users` | `search.podcastShows` | `search.mvs` 明确抛 `unsupported`，不返回空列表；`track.wiki` | `mv.detail` | `podcast.recommend` | `podcast.episodes` | `podcast.subscribed` | `podcast.recentVoices` 明确抛 `unsupported`，不返回 `method not found`；`user.follows` | `user.followers` | `user.events` 明确抛 `unsupported` 错误「YouTube Music 不提供关注、粉丝或个人动态等社交数据」，不返回 `[]`；`recommend.daily` 方法仅作兼容保留但未声明能力，发现页不展示；`recommend.fm` | `fm.trash` 明确提示未实现私人 FM；`auth.qr.create` | `auth.qr.poll` 与手机号 / 密码 / 短信登录返回可读的不支持说明与 Cookie 获取步骤；`playlist.create` | `playlist.subscribe` | `playlist.update` | `playlist.delete` | `playlist.reorder` | `like.set` 返回只读错误；`playlist.user` | `playlist.likedIds` 返回明确未支持说明；
- 完整协议与宿主 API 见主程序仓库的 [`docs/PLUGIN_PROTOCOL.md`](https://github.com/ciaotanjiajun/Music/blob/main/docs/PLUGIN_PROTOCOL.md)。
- 第三方可以按同一协议自写在线源插件，通过宿主插件页导入即可运行。

## 发布与 CI

推送 `main` 后由 GitHub Actions 自动触发 `Publish YouTube Music plugin`：先运行确定性回归测试 `node tests/ytmusic_regression_test.js` 与真实联网自测「`selftest` job」，再校验头部元数据与 `node --check`，最后把 `plugins/ytmusic/plugin.js` 原样复制为 `ytmusic.js` 并发布 GitHub Release，同时把自测摘要写入 Release notes，便于验收留档。

版本号与 GitHub Release 标记规则：

- 日期型版本：`@version` 为 `YYYY.MM.DD`，tag 为 `ytmusic-vYYYY.MM.DD`，发布为普通 Release 并标为 Latest，附 `ytmusic.js`；版本日期只能使用实际发布当天日期，一天最多一版，禁止使用未来日期。
- 序号型版本：`@version` 为 `YYYY.MM.DD.N`「日期固定为当天日期不递增，`N` 为当天递增且不复用的第 N 版」，tag 为 `ytmusic-vYYYY.MM.DD.N`，发布为 GitHub Pre-release，不影响 Latest，附 `ytmusic.js`；仅供手动下载与自测，不进入 Latest 更新判断。
- 提交信息带 `[stable]` 标记时，允许把同版本号的序号型版本改为普通 Release 发布。
- 可选：在 `.github/release-notes/<version>.md` 补充版本说明，会自动附在发布记录末尾。

版本号锁定规则：

- 版本日期只取实际发布当天，不得预支未来日期；发布前必须核对 `@version`、`PLUGIN_VERSION`、Tag、README 与工作流注释中的版本日期一致且不晚于当天。
- `2026.12.24` 是 2026-12-24 当天唯一 `YYYY.MM.DD` 版本，今天不再发布第二个同日期版本；下一次 `YYYY.MM.DD` 版本最早为 `2026.12.25`。
- `2026.12.24.N` 序号型版本固定使用 `2026.12.24` 作为日期、不能递增；`2026.12.24.1`、`2026.12.24.2`、`2026.12.24.3`、`2026.12.24.4` 与 `2026.12.24.5` 已发布且不复用，下一序号为 `2026.12.24.6`，Tag 为 `ytmusic-v2026.12.24.6`，GitHub Release 标记为 Pre-release。
- `2026.12.24.5` 用于全量功能巡检修复（`playlist.readOnly` 精确声明、评论真实解析与热门排序、多客户端取流探测回退、未实现方法明确错误、账号 / 历史 / 收藏分页失败语义、收藏歌手 / 专辑 ID 映射校验与回归测试），不提前使用 `2026.12.25`，也不复用旧序号；`2026.12.24.4` 已用于社交假数据清理、订阅频道 / 收藏专辑映射验收。

当前发布记录：`2026.12.24.5`「GitHub Pre-release，tag `ytmusic-v2026.12.24.5`，资产 `ytmusic.js`，大小 `177748` 字节，SHA-256 `61ea134d220d37dbc5aea78701fe9087c913058b7da37ff94ca2eaf7bfa5f1ba`」包含全量功能巡检修复与回归测试；`2026.12.24.4`「GitHub Pre-release，tag `ytmusic-v2026.12.24.4`，资产 `ytmusic.js`，大小 `171607` 字节，SHA-256 `636ff2595f1d83a76a2d8b1b690c1b7358c793e0d58ccdd11903e3a4173bc90e`」包含 `user` 能力声明、`user.detail` 账号资料与 `FEmusic_history` 最近在听解析、`user.subscribedArtists` / `user.subscribedAlbums` 真实订阅与资料库映射、社交接口明确 `unsupported` 处理与相关自测；`2026.12.24`「tag `ytmusic-v2026.12.24`，Latest，普通 Release，资产 `ytmusic.js`，大小 `160000` 字节，SHA-256 `cf4949ffd2ba2ec7ded626a7dba325bd829c4db113bb66b93a41b983acb87edc`」仍为 2026-12-24 当天唯一 `YYYY.MM.DD` 版本；`/releases/latest/download/ytmusic.js` 指向 Latest 资产，资产名固定为 `ytmusic.js`。

核对结果：仓库全部 Release 与 Tag 为 `ytmusic-v2026.12.24`、`ytmusic-v2026.12.24.1`、`ytmusic-v2026.12.24.2`、`ytmusic-v2026.12.24.3`、`ytmusic-v2026.12.24.4` 与 `ytmusic-v2026.12.24.5`，未发现 `2026.12.25` 及之后的版本；当前源码 `@version` 与 `PLUGIN_VERSION` 均为 `2026.12.24.5`，对应最新 GitHub Pre-release Tag。

## 已知限制

- **网络与地区**：YouTube / YouTube Music 在部分网络环境「如中国大陆部分网络」无法直连，插件会抛出「当前网络无法访问 YouTube Music…」等可读提示；能否访问取决于用户本机网络环境，插件不内置代理。
- **取流、n 节流与 PO Token**：YouTube 对 Web 客户端的高码率 HTTPS 音频直链逐步要求 PO Token 或登录态，插件不生成 PO Token、不绕过付费 / 版权 / 地区限制；会解析 `url` / `signatureCipher` / `cipher` 并检测 `n` 节流参数，仅当能从播放器脚本提取到纯计算 legacy 转换函数并安全求值时才替换 `n`，当前混淆版本匹配不到时保留原始 `n` 并记录日志，继续直链校验与 HLS 回退；直链与 HLS 均失败时返回包含客户端诊断、HTTP 状态码与失败明细的可读错误，不返回伪造地址。HLS 在宿主中的播放与缓存兼容性取决于宿主播放器。
- **共享出口 / 云主机网络**：YouTube 可能对云主机、CI 共享出口的播放接口「`player`」要求登录或人机验证。插件在 `playabilityStatus.status=OK` 但 `streamingData` 无音频格式或 `hlsManifestUrl` 时也会继续尝试官方公开的 `android_music`、`visionos`、`tv_samsung` 备用客户端，并记录每个客户端的 `client` | `playabilityStatus` | 音频格式数 | `hls` | 失败原因；仍被要求登录时返回「YouTube 要求验证当前网络环境…」可读错误，不返回伪造地址。GitHub Actions 自测中的 `stream.resolve` 因此可能标为环境警告「`WARN`」；实际取流播放请在用户本地网络「必要时先登录自有账号 Cookie」验收。
- **歌词**：YouTube Music 官方歌词在部分曲目提供行级时间轴（无逐字 YRC），部分曲目只有静态文本。有行级时间轴时返回标准 `[mm:ss.xx]` LRC；只有静态歌词时只返回不带时间戳的纯文本并在 `message` 中注明「仅静态歌词…未估算时间轴」，宿主按静态文本展示，不再用按曲目时长均匀估算的假时间轴，避免高亮漂移。`yrc` | `ytlrc` | `yromalrc` 明确返回空字符串，由宿主回退按行线性进度。`withRomaji` 严格生效；YouTube Music 官方接口未提供翻译 / 罗马音时 `translated` / `romaji` 诚实返回空字符串（若响应实际包含翻译 / 罗马音侧栏字段才会解析）。timed lyrics 解析异常会将 `id`、`lyricsId`、mobile / web browse 状态和错误写入插件日志。
- **账号能力范围**：仅开放 Cookie 登录「`__Secure-3PAPISID` 等」，日志与错误不打印 Cookie / Token，`auth.cookie.help` 提供明确的单字段获取步骤，`auth.cookie.export` 支持宿主在登录成功后导出并保存，登出清空插件内 Cookie；登录态仅用于访问用户自有账号有权访问的内容。Google OAuth 设备码登录需要应用 `client_id` / `client_secret`，且 OAuth 令牌无法替代 YouTube Music 的 Cookie / `SAPISIDHASH` 会话，本插件不内置密钥，因此不启用；扫码 / 手机号 / 密码 / 短信登录同样未实现，调用对应 RPC 会返回可读的 Cookie 登录步骤。较早版本主程序的登录页字段名对 `ytmusic` 仍显示 `MUSIC_U`（`login_page.dart` 硬编码，未修改主程序），请按 README 步骤复制 `__Secure-3PAPISID`。歌单能力为只读：未实现创建 / 修改 / 删除 / 收藏歌单、喜欢歌曲、账号歌单与收藏列表读取，对应 RPC 返回明确的只读或未支持说明；宿主按精确的 `playlist.readOnly` 声明隐藏写入口并显示只读提示。评论只读，未实现发布 / 删除，已声明 `comment` / `comment.readonly`，宿主可能显示评论入口但提交会被明确拒绝。
- **账号资料与最近在听**：`user.detail` 仅返回当前登录账号的真实资料，`userId` | `nickname` | `avatarUrl` 来自 `auth.account` 的 `account/account_menu`；YouTube Music 不提供关注、粉丝、个人动态这类社交数据，插件不返回 `follows` | `followeds` | `eventCount` 字段，也不再以 `0` 冒充真实社交计数；`user.follows` | `user.followers` | `user.events` 抛明确 `unsupported` 错误而非 `[]` 或 `method not found`。注意主程序当前 `SourceUserInfo.fromJson` 会把缺失字段默认成 `0`，账号页仍可能展示 0，需要软件会话调整宿主隐藏未提供的社交计数。签名、听歌量、生日、省份、城市与等级体系在 YouTube Music 公开／账号菜单接口中拿不到，插件诚实返回空字符串或 `0`；传入其他用户 `uid` 时抛出明确 `unsupported`，不串用当前账号，也不返回空资料冒充。最近在听调用 `FEmusic_history`，需要有效登录 Cookie；接口失败、解析异常或 Cookie 失效时 `user.detail` 抛出可读错误并提示稍后重试 / 重新登录，不再返回空 `recentSongs` 掩盖失败；只有接口明确返回空列表状态时才返回空列表。未登录、Cookie 失效或账号校验失败时 `user.detail` / `user.level` 抛出可读认证或重试错误，不返回全 0 空资料或静默 Lv.0；`user.level` 在账号校验通过后返回 `{ level: 0, progress: 0, listenSongs: 0, nextPlayCount: 0 }`。
- **订阅歌手与收藏专辑**：YouTube Music 没有独立的「订阅专辑」社交接口，`user.subscribedAlbums` 映射账号资料库中保存的专辑「`FEmusic_liked_albums`」，与宿主收藏页的专辑语义一致；`user.subscribedArtists` 使用 `FEmusic_library_corpus_artists` 读取订阅的歌手 / 频道。两者支持分页、去重，上限按请求裁剪至 100；未登录抛登录提示，接口返回缺失或无法识别时抛明确 `unsupported`，接口失败（含任一分页失败）抛出带重试提示的错误，不返回部分数据或空数组占位；只有接口明确给出空列表标记时才返回 `[]`。返回的歌手 ID 对应 `artist.detail` / `artist.songs`，专辑 ID 对应 `album.detail`。
- **私人 FM**：YouTube Music 的 radio / `next` 队列依赖单曲种子、队列续页与账号反馈令牌，当前协议下无法稳定实现连续私人 FM、下一首与「不喜欢」；未声明 `fm` 能力，`recommend.fm` / `fm.trash` 返回明确不支持说明，不伪造队列数据。
- **评论**：`comments.get` 依赖 YouTube 网页端上下文，真实 `commentEntityPayload` 的 `author` / `toolbar` 位于顶层；解析失败或接口异常会抛出可读错误，不返回空列表占位。若遇到自动化校验或接口变更会给出可读错误，不影响搜索 / 取流 / 歌词核心链路；评论已按只读能力声明，宿主入口可展示，写操作会被明确拒绝。
- **推荐与榜单**：当前未声明 `recommend.daily` 能力，发现页不展示每日推荐；插件虽保留 `recommend.daily` 兼容方法，但不作为可用能力对外声明。`charts.list` 使用全球榜单「`ZZ`」，不含按国家切换；首页或榜单接口返回结构变化时可能回退到榜单歌单。
- **收藏与用户数据**：`playlist` 能力已按只读声明，宿主会显示歌单相关入口；`playlist.get` | `playlist.hot` | `playlist.tracks` 支持公开歌单 / 榜单纯读取，账号歌单 `playlist.user` 与收藏歌曲 `playlist.likedIds` 尚未实现，调用会返回明确原因，写歌单 / 点赞会被只读拒绝。账号收藏页所需的 `user.subscribedArtists` 与 `user.subscribedAlbums` 已按真实接口实现，后者映射资料库保存的专辑；接口异常不会返回空数组冒充结果。

## 免责声明

1. **用途限制**：本仓库及插件仅供技术研究学习及交流使用，严禁用于任何商业用途或非法牟利行为。
2. **商标与版权**：文中提及的 YouTube、YouTube Music 等商标及产品名称，其商标权与著作权均归其合法所有者所有。
3. **第三方实现**：本插件与 YouTube Music 官方无任何隶属关系；在线接口为个人学习实现，不保证可用性与持续兼容，使用风险由使用者自行承担。