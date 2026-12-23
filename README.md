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
- **在线搜索**：支持曲目 | 艺人 | 专辑 | 歌单四类检索与翻页「continuation」；`search.users` | `search.podcastShows` | `search.mvs` 返回空结构，不伪造数据。
- **动态公开配置**：每次会话从 `https://music.youtube.com/` 首页公开页面解析 `INNERTUBE_API_KEY` | `INNERTUBE_CLIENT_VERSION` | `VISITOR_DATA` | `GL`，不内置固定密钥；配置缺失时使用按当天日期生成的回退客户端版本号。
- **播放取流**：调用 `player` 接口取 `audio/*` 自适应音频格式，过滤 DRM 与无直链格式，按码率「约 `320k / 256k / 192k / 160k / 128k / 48k`」与 AAC 编码偏好降级；对候选直链逐条发 `Range: bytes=0-15` 请求校验 `200 / 206` 后再返回，避免下发已失效地址。直链全部不可用时回退 `hlsManifestUrl`，拉取主清单并解析 `#EXT-X-MEDIA:TYPE=AUDIO` 音频子清单；不生成 PO Token、不破解 `n` 签名、不绕过付费 / DRM / 地区限制。返回的 `headers` 仅含 `User-Agent` | `Referer` | `Origin`，不回传 Cookie。
- **可读错误**：登录限制、年龄限制、会员 / 付费内容、地区受限、私享视频、版权限制、下架 / 不可用、网络不可达、HTTP 401 / 403 / 429 / 5xx 均抛出明确中文文案；取流失败不返回伪造地址。
- **歌词**：`lyric.get` 返回 `{ lrc, translated, romaji, yrc, ytlrc, yromalrc, message }`。优先请求移动端歌词页，把带时间轴歌词转换为行级 `[mm:ss.xx]` LRC；没有可用时间轴时只返回**不带时间戳的纯文本静态歌词**，不按曲目时长估算或伪造时间轴（宿主会静态展示，避免高亮漂移），并在 `message` 中注明「仅静态歌词…未估算时间轴」。timed lyrics 解析异常时记录诊断日志（`id`、`lyricsId`、mobile / web browse 状态与错误）；`withRomaji` 严格生效（`false` 时 `romaji` 必为空串）；仅当接口实际返回翻译 / 罗马音侧栏字段时才解析，YouTube Music 官方未提供时 `translated` | `romaji` | `yrc` | `ytlrc` | `yromalrc` 均诚实返回空字符串，不伪造逐字歌词。无歌词返回空结构与可读原因。
- **发现 | 推荐 | 榜单**：`recommend.daily` 从首页取曲目并去重（最多 30 首），首页失败时回退榜单歌单；`recommend.playlists` 从首页收集歌单，不足时从榜单补齐；`charts.list` 解析全球榜单「每日 / 每周 / 每月」歌单与更新频率；`playlist.hot` 优先取榜单歌单。全部基于公开首页与榜单数据，不伪造推荐。私人 FM 未实现（见已知限制），未声明 `fm` 能力。
- **歌单（只读）| 艺人 | 专辑**：`playlist.get` 解析歌单头与曲目（含 continuation 分页，上限 500 首，2 分钟缓存），无歌单头的自动生成电台歌单回退曲目信息；`playlist.tracks` 只读分页，写操作抛出明确只读错误；`playlist.create` | `playlist.subscribe` | `playlist.update` | `playlist.delete` | `playlist.reorder` | `like.set` 均抛出「歌单能力仅为只读」的可读错误，不返回 `method not found`；`playlist.user` | `playlist.likedIds` 暂不支持账号歌单 / 收藏列表并给出明确原因；`artist.detail` | `artist.songs` 解析艺人头、简介、热门歌曲与完整歌曲列表；`album.detail` 解析专辑头、曲目（上限 300 首），`publishTimeMs` 保持 `0`，不虚构具体发行日期。
- **评论（只读）**：`comments.get` 只读解析 YouTube 评论区的首屏评论「热门列表为空，不伪造热门评论」；已在 `@capabilities` 声明 `comment` 与 `comment.readonly`，宿主展示评论入口；`comments.add` | `comments.delete` 抛出「评论能力仅为只读浏览」的明确拒绝原因。
- **账号登录**：`auth.login.cookie` 支持整串 Cookie 或单独粘贴 `__Secure-3PAPISID` 的 Value，清理并校验 `__Secure-3PAPISID`「兼容 `__Secure-1PAPISID` / `SAPISID`」，先向 `account/account_menu` 验证 Cookie 有效再落盘；`auth.account` 返回登录态账号昵称 / 头像 / 数值 ID，检测 Cookie 失效时清理本地凭证；其他接口遇到 HTTP 401 / 未认证错误也会清理失效 Cookie 并提示重新登录；`auth.logout` 清除本地凭证与缓存；日志与错误文案不包含 Cookie 或 Token。
- **纯 JavaScript**：无任何宿主扩展依赖，内置 SHA-1 / UTF-8 工具用于 `SAPISIDHASH` 鉴权；数值 ID 与 YouTube 原始 ID 的映射持久化在 `state.json`「上限 9000 条」，重启后旧 ID 仍可使用。

## 支持的在线源

| 在线源 | 标识 | 搜索 \| 详情 | 登录 | 歌单 | 推荐 \| 榜单 | 歌词 | 评论 |
|---|---|---|---|---|---|---|---|
| **YouTube Music** | `ytmusic` | ✅ 曲目 / 艺人 / 专辑 / 歌单 | ✅ Cookie | 👁 只读浏览 | ✅ 每日推荐 \| 歌单 \| 榜单 | ✅ 行级时间轴 + 无时间轴静态文本 | 👁 只读浏览 |

说明：

- 当前源码：[`plugins/ytmusic/plugin.js`](plugins/ytmusic/plugin.js)，`@capabilities`：`search, track, stream, lyric, playlist, playlist.readonly, comment, comment.readonly, recommend, recommend.public, chart, artist, album, auth, auth.cookie`。
- 只声明真实已实现的能力：`playlist` / `comment` 以及显式的 `playlist.readonly` / `comment.readonly` 只读标记已写入 `@capabilities`，让宿主正确显示歌单 / 评论入口；`*.readonly` 是只读声明标记，主程序当前版本按基础能力名（`playlist` / `comment`）显示入口，写操作由插件抛出明确的只读错误。未实现私人 FM、MV、播客、扫码 / 设备码 / 短信登录、账号歌单 / 收藏读取与评论发布，因此未声明 `fm` / `mv` / `podcast` / `auth.qr` 等能力；`recommend.fm` / `fm.trash` 也返回明确的不支持说明，而不是 `method not found`。
- 插件分正式版 | 测试版双通道，随宿主「设置 → 更新渠道」切换；稳定版只接收正式版本，测试版可额外接收测试版更新。

## 安装

- 应用内「设置 → 插件管理」或插件页的「官方插件」卡片一键安装 | 更新：宿主会从本仓库最新 Release 下载 `ytmusic.js` 并比较 `@version`。
- 手动安装地址：<https://github.com/ciaotanjiajun/Music-Plugin-YouTubeMusic/releases/latest/download/ytmusic.js>
- 也可以在播放器插件页「＋」里「从地址导入」或「从文件导入」该 `.js`「Android 走 SAF」。
- 安装后落盘在宿主数据目录 `<数据根>/plugins/ytmusic/`「`plugin.js` | `manifest.json` | `state.json`」；Windows 与 Android 完全同构。
- 当前已发布正式版 `2026.12.24`「tag `ytmusic-v2026.12.24`，Latest，资产 `ytmusic.js`」：<https://github.com/ciaotanjiajun/Music-Plugin-YouTubeMusic/releases/latest/download/ytmusic.js>；此前的测试版 `2026.12.24.1` 仍保留为 Pre-release「<https://github.com/ciaotanjiajun/Music-Plugin-YouTubeMusic/releases/tag/ytmusic-v2026.12.24.1>」，不占用 Latest 通道。

### Cookie 登录步骤（`ytmusic`）

1. 使用浏览器打开 <https://music.youtube.com> 并登录你的 Google 账号（确保能看到自己的头像 / 账号菜单）。
2. 按 `F12` 打开开发者工具，切换到 **Application / 应用** → **Cookies** → `https://music.youtube.com`。
3. 找到 `__Secure-3PAPISID`，复制它的 **Value**；或右键复制整串 Cookie（必须包含 `__Secure-3PAPISID=...`，同时带 `SID` / `HSID` / `SSID` / `APISID` 等更稳定）。
4. 回到播放器「登录 → Cookie」页签粘贴。插件既接受整串 Cookie，也接受单独粘贴 `__Secure-3PAPISID` 的 Value。
5. 若 Cookie 过期或被登出，`auth.account` 或其他接口会检测到失效、清理本地凭证并提示重新按上述步骤获取；登录相关日志不会写入 Cookie / Token。
6. 已知宿主问题：主程序当前登录页 Cookie 字段名对 `ytmusic` 仍显示 `MUSIC_U`（`login_page.dart` 仅区分 `bilibili`），请以 `__Secure-3PAPISID` 为准，不要复制 `MUSIC_U`。

## 插件协议

- 单文件 JavaScript，头部 JSDoc 声明 `@id` | `@name` | `@version` | `@description` | `@author` | `@capabilities` | `@updateUrl`；
- 导出 `module.exports = { dispatch(method, params) }`；
- 当前 `ytmusic` 插件实现的方法：`handshake`、`shutdown`、`search.tracks` | `search.artists` | `search.albums` | `search.playlists`「`search.users` | `search.podcastShows` | `search.mvs` 返回空」、`track.detail`、`stream.resolve`、`lyric.get`、`playlist.get` | `playlist.tracks` | `playlist.hot`、`recommend.daily` | `recommend.playlists`、`charts.list`、`artist.detail` | `artist.songs`、`album.detail`、`comments.get`「`comments.add` | `comments.delete` 明确提示仅支持只读」、`auth.state` | `auth.account` | `auth.login.cookie` | `auth.logout`；`auth.qr.create` | `auth.qr.poll` 与手机号 / 短信登录返回可读的不支持说明与 Cookie 获取步骤；`playlist.create` | `playlist.subscribe` | `playlist.update` | `playlist.delete` | `playlist.reorder` | `like.set` 返回只读错误；`playlist.user` | `playlist.likedIds` 返回明确未支持说明；`recommend.fm` | `fm.trash` 明确提示未实现私人 FM；
- 完整协议与宿主 API 见主程序仓库的 [`docs/PLUGIN_PROTOCOL.md`](https://github.com/ciaotanjiajun/Music/blob/main/docs/PLUGIN_PROTOCOL.md)。
- 第三方可以按同一协议自写在线源插件，通过宿主插件页导入即可运行。

## 发布与 CI

推送 `main` 后由 GitHub Actions 自动触发 `Publish YouTube Music plugin`：先跑真实联网自测「`selftest` job」，再校验头部元数据与 `node --check`，最后把 `plugins/ytmusic/plugin.js` 原样复制为 `ytmusic.js` 并发布 GitHub Release，同时把自测摘要写入 Release notes，便于验收留档。

双通道口径与宿主一致：

- **正式版**：`@version` 为 `YYYY.MM.DD`，tag 为 `ytmusic-vYYYY.MM.DD`，发布为普通 Release 并标为 Latest，附 `ytmusic.js`。
- **测试版**：`@version` 为 `YYYY.MM.DD.N`「`N` 为当天第 N 版」，tag 为 `ytmusic-vYYYY.MM.DD.N`，发布为 Pre-release，不影响 Latest，附 `ytmusic.js`；仅供手动下载与测试，不进入正式版在线更新通道。
- 提交信息带 `[stable]` 标记时，允许把同版本号的测试版转为正式版发布。
- 可选：在 `.github/release-notes/<version>.md` 补充版本说明，会自动附在发布记录末尾。

当前发布状态：测试版 `2026.12.24.1`「Pre-release，tag `ytmusic-v2026.12.24.1`」保留用于验收留档；正式版 `2026.12.24`「tag `ytmusic-v2026.12.24`，Latest，普通 Release」已发布，`/releases/latest/download/ytmusic.js` 指向正式版资产，资产名固定为 `ytmusic.js`。

## 已知限制

- **网络与地区**：YouTube / YouTube Music 在部分网络环境「如中国大陆部分网络」无法直连，插件会抛出「当前网络无法访问 YouTube Music…」等可读提示；能否访问取决于用户本机网络环境，插件不内置代理。
- **取流与 PO Token**：YouTube 对 Web 客户端的高码率 HTTPS 音频直链逐步要求 PO Token 或登录态，插件不生成 PO Token、不破解签名；直链校验失败时回退 HLS 音频清单，HLS 在宿主中的播放与缓存兼容性取决于宿主播放器。高码率优先降级可能实际落到 128k 或 HLS。
- **共享出口 / 云主机网络**：YouTube 可能对云主机、CI 共享出口的播放接口「`player`」要求登录或人机验证。插件会依次尝试 YouTube 官方公开的 YouTube Music 移动端与 YouTube TV / visionOS 客户端上下文，仍被要求登录时返回「YouTube 要求验证当前网络环境…」可读错误，不返回伪造地址。GitHub Actions 自测中的 `stream.resolve` 因此可能标为环境警告「`WARN`」；实际取流播放请在用户本地网络「必要时先登录自有账号 Cookie」验收。
- **歌词**：YouTube Music 官方歌词在部分曲目提供行级时间轴（无逐字 YRC），部分曲目只有静态文本。有行级时间轴时返回标准 `[mm:ss.xx]` LRC；只有静态歌词时只返回不带时间戳的纯文本并在 `message` 中注明「仅静态歌词…未估算时间轴」，宿主按静态文本展示，不再用按曲目时长均匀估算的假时间轴，避免高亮漂移。`yrc` | `ytlrc` | `yromalrc` 明确返回空字符串，由宿主回退按行线性进度。`withRomaji` 严格生效；YouTube Music 官方接口未提供翻译 / 罗马音时 `translated` / `romaji` 诚实返回空字符串（若响应实际包含翻译 / 罗马音侧栏字段才会解析）。timed lyrics 解析异常会将 `id`、`lyricsId`、mobile / web browse 状态和错误写入插件日志。
- **账号能力范围**：仅开放 Cookie 登录「`__Secure-3PAPISID` 等」，登录态仅用于访问用户自有账号有权访问的内容。Google OAuth 设备码登录需要应用 `client_id` / `client_secret`，且 OAuth 令牌无法替代 YouTube Music 的 Cookie / `SAPISIDHASH` 会话，本插件不内置密钥，因此不启用；扫码 / 短信登录同样未实现，调用对应 RPC 会返回可读的 Cookie 登录步骤。主程序当前登录页字段名对 `ytmusic` 仍显示 `MUSIC_U`（`login_page.dart` 硬编码，未修改主程序），请按 README 步骤复制 `__Secure-3PAPISID`。歌单能力为只读：未实现创建 / 修改 / 删除 / 收藏歌单、喜欢歌曲、账号歌单与收藏列表读取，对应 RPC 返回明确的只读或未支持说明；评论只读，未实现发布 / 删除，已声明 `comment` / `comment.readonly`，宿主可能显示评论入口但提交会被明确拒绝。
- **私人 FM**：YouTube Music 的 radio / `next` 队列依赖单曲种子、队列续页与账号反馈令牌，当前协议下无法稳定实现连续私人 FM、下一首与「不喜欢」；未声明 `fm` 能力，`recommend.fm` / `fm.trash` 返回明确不支持说明，不伪造队列数据。
- **评论**：`comments.get` 依赖 YouTube 网页端上下文，若遇到自动化校验或接口变更可能返回空列表或可读错误，不影响搜索 / 取流 / 歌词核心链路；评论已按只读能力声明，宿主入口可展示，写操作会被明确拒绝。
- **推荐与榜单**：`recommend.daily` 为首页精选内容，非个性化账号每日推荐；`charts.list` 使用全球榜单「`ZZ`」，不含按国家切换；首页或榜单接口返回结构变化时可能回退到榜单歌单。
- **收藏与用户数据**：`playlist` 能力已按只读声明，宿主会显示歌单相关入口；`playlist.get` | `playlist.hot` | `playlist.tracks` 支持公开歌单 / 榜单纯读取，但账号歌单 `playlist.user` 与收藏歌曲 `playlist.likedIds` 尚未实现，调用会返回明确原因，写歌单 / 点赞会被只读拒绝。

## 免责声明

1. **用途限制**：本仓库及插件仅供技术研究学习及交流使用，严禁用于任何商业用途或非法牟利行为。
2. **商标与版权**：文中提及的 YouTube、YouTube Music 等商标及产品名称，其商标权与著作权均归其合法所有者所有。
3. **第三方实现**：本插件与 YouTube Music 官方无任何隶属关系；在线接口为个人学习实现，不保证可用性与持续兼容，使用风险由使用者自行承担。