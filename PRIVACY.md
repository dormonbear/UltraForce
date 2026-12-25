# Privacy

**隐私政策**

UltraForce for Salesforce does not collect analytics, usage events, API request
statistics, or automatic error reports. It has no vendor telemetry service and
does not upload diagnostic data. Search and navigation run in your browser using
your existing Salesforce session. Functional workspace data stays in this
extension's `chrome.storage.local` in your browser profile.

UltraForce for Salesforce 不收集分析数据、使用事件、API 请求统计信息或自动错误报告。
扩展没有供应商遥测服务，也不会上传诊断数据。搜索和导航在浏览器中使用您现有的
Salesforce 会话执行。用于提供功能的工作区数据保存在浏览器配置文件中本扩展的 `chrome.storage.local`。

## Network and session access

**网络与会话访问**

The extension's four `fetch` call sites (`src/lib/auth.ts` and
`src/lib/salesforce-api.ts`) call Salesforce APIs for session validation,
permission checks, metadata search, record previews, and user-configured SOQL
commands. These requests go to the Salesforce host resolved from your session.
Your queries and the requested record or metadata identifiers are sent to
Salesforce to perform these functions; they are not sent to UltraForce.

扩展中的四处 `fetch` 调用（位于 `src/lib/auth.ts` 和 `src/lib/salesforce-api.ts`）使用
Salesforce API 验证会话、检查权限、搜索元数据、预览记录以及执行用户配置的 SOQL 命令。
请求发往根据您的会话确定的 Salesforce 主机。为执行这些功能，查询内容及所请求的记录或
元数据标识符会发送给 Salesforce，不会发送给 UltraForce。

Only the background worker reads the Salesforce `sid` cookie. It attaches the credential to approved read-only Salesforce requests and refuses redirects. Content scripts receive a session fingerprint. Local keys use a hashed host and user ID, falling back to session isolation when identity is unavailable. Unassigned legacy data stays separate.

只有后台服务读取 Salesforce 的 `sid` Cookie。它只向允许的 Salesforce 只读请求添加凭据，并拒绝重定向。内容脚本接收会话指纹。本地键按主机和用户 ID 的哈希值隔离，无法获取身份时按会话隔离。归属不明的旧数据保持独立。

The cookie bridge accepts only this extension's content-script messages from
supported HTTPS Salesforce document origins. Host resolution and session
requests are bound to that document, including supported Setup, Lightning,
Visualforce and China domain mappings. Discovery for unknown legacy instance
domains requires an exact match with the document's own session cookie, rather
than just an organization ID prefix. If this cannot be established, the bridge
keeps the current host; open the organization's MyDomain or Lightning page if
an older Visualforce page cannot authenticate. An unrelated hostname in a
message cannot choose another organization's session.

Cookie 桥接仅接受本扩展内容脚本从受支持的 HTTPS Salesforce 文档源发来的消息。
主机解析和会话请求均绑定到该文档，包括受支持的设置、Lightning、Visualforce 和中国区域名映射。
对于未知的旧版实例域名，必须与文档自身的会话 Cookie 完全匹配，不能仅凭组织 ID 前缀确定。
若无法确认匹配，桥接会保留当前主机。如果旧版 Visualforce 页面无法通过身份验证，
请打开该组织的 MyDomain 或 Lightning 页面。消息中无关的主机名无法选用其他组织的会话。

There is no analytics SDK, beacon, WebSocket, EventSource, or XMLHttpRequest in
the application source. Fonts are bundled with the extension and loaded from
`chrome-extension://` URLs. Version notifications compare packaged and locally
stored version numbers without contacting an update server. Chrome's own
extension update service and the host Salesforce page operate independently of
UltraForce's application requests.

应用源码中没有分析 SDK、信标、WebSocket、EventSource 或 XMLHttpRequest。
字体随扩展打包，并通过 `chrome-extension://` URL 加载。版本通知比较打包版本号和本地存储的
版本号，无需联系更新服务器。Chrome 自身的扩展更新服务和当前 Salesforce 页面独立于
UltraForce 的应用请求运行。

Documentation, release notes, and the privacy policy are links opened when you
click them. The destination website receives a normal browser navigation and
is governed by its own hosting policy. The extension does not automatically
open these links or append organization, session, query, or record data.

文档、发行说明和隐私政策链接会在您点击时打开。目标网站接收普通的浏览器导航请求，
并适用其自身的托管政策。扩展不会自动打开这些链接，也不会附加组织、会话、查询或记录数据。

## Functional data on your device

**设备上的功能数据**

These are local features for your work, not telemetry or data collected by the
developer. They can still contain organization information and personal content.

以下数据用于在本地提供工作所需的功能，不属于遥测数据，也不会由开发者收集。
其中仍可能包含组织信息和个人内容。

| Storage | Contents and purpose |
| --- | --- |
| `settings`, `ultraforce_search_settings` | Preferences and user-configured commands, including SOQL templates |
| `ultraforce_scope__<host>` | Search types selected for this organization |
| `ultraforce_queries__<host>` | Optional local history of up to 10 searches per organization |
| `ultraforce_history__<host>` | Up to 200 recent items per organization, including names, URLs, descriptions, visit counts, and timestamps |
| `ultraforce_favorites__<host>` | Items you pin, including names, URLs, descriptions, group names and order, scoped to an organization |
| `metadata_<orgId>_<type>` | Metadata names, labels, namespaces and related catalog information, with a 24-hour TTL and a 5 MiB cache cap |
| `ultraforce_unsupported_types` | Inaccessible metadata types, check timestamps and a session-change fingerprint |
| `ultraforce_version_check` | The locally seen extension version and notification status |

| 存储键 | 内容和用途 |
| --- | --- |
| `settings`、`ultraforce_search_settings` | 偏好设置和用户配置的命令，包括 SOQL 模板 |
| `ultraforce_scope__<host>` | 为当前组织选择的搜索类型 |
| `ultraforce_queries__<host>` | 可选的本地搜索词历史，每个组织最多 10 条 |
| `ultraforce_history__<host>` | 每个组织最多 200 条最近访问记录，包括名称、URL、描述、访问次数和时间戳 |
| `ultraforce_favorites__<host>` | 按组织保存您收藏的项目，包括名称、URL、描述、分组名和顺序 |
| `metadata_<orgId>_<type>` | 元数据名称、标签、命名空间及相关目录信息，缓存有效期为 24 小时，上限为 5 MiB |
| `ultraforce_unsupported_types` | 无法访问的元数据类型、检查时间戳和用于识别会话变更的指纹 |
| `ultraforce_version_check` | 本地已见过的扩展版本及通知状态 |

The extension uses neither `chrome.storage.sync` nor `chrome.storage.session`.
Search result lists are held in memory. Record previews use an in-memory cache
of up to 50 entries for five minutes. History and favorites may retain displayed
names or descriptions from items you visit or pin; this means record-related
content can be present locally in those features even though query result
lists are not automatically persisted.

扩展不使用 `chrome.storage.sync` 或 `chrome.storage.session`。搜索结果列表保存在内存中。
记录预览使用内存缓存，最多保留 50 个条目，有效期为五分钟。历史记录和收藏可能保留
您访问或收藏的项目所显示的名称或描述，因此相关记录内容可能存在于这些本地功能中，
但查询结果列表不会自动持久化。

Quick actions write to the clipboard only when you choose a copy action. Previews use
metadata from the current search. Repeated broad searches may reuse up to three
result pages per large index in memory. Clearing this organization’s metadata cache
also clears its in-memory search indexes in the current tab.

快捷操作仅在您选择复制时写入剪贴板。预览复用当前搜索的元数据。
重复的宽泛搜索可复用内存中每个大型索引最近的最多三页结果。
清除此组织的元数据缓存时也会清除当前标签页中该组织的内存搜索索引。

The worker restricts local storage to trusted extension contexts. Search terms expire after 7 days by default (1, 7 or 30 days) and are pruned on access. Filtering reduces the likelihood of retaining personal data but cannot detect every sensitive term. By default, session removal clears recent items, searches and cache. Clear my data also removes this account's preferences and favorites for the org.

后台服务将本地存储权限限于受信任的扩展环境。搜索词默认保留 7 天（可选 1、7 或 30 天），访问时清理过期记录。过滤功能可减少个人信息留存，但无法识别所有敏感词。默认移除会话时清理最近访问、搜索词和缓存。「清除我的数据」还会删除该账号在此组织中的偏好设置和收藏。

Ranking uses favorites, recent visits, visit counts and the current record object locally.
Search history is off by default. If enabled in Settings → Local data, opening a result
saves the search text on this device. It may include sensitive terms. Clear searches or
turn the option off to delete them. The list is never uploaded or synced. Choosing a saved
search runs it again, including any Salesforce requests needed for that search.

排序在本地使用收藏、近期访问、访问次数和当前记录对象。搜索词历史默认关闭。
在设置 → 本地数据中开启后，打开结果时会在本机保存搜索词，其中可能含敏感信息。
点击「清除搜索词」或关闭此选项即可删除。历史列表不会上传或同步。
选择已保存的搜索词会重新执行搜索，包括该搜索所需的 Salesforce 请求。

Use the clear controls for history and favorites to clear the current
organization's items. Rebuilding metadata cache replaces the current
organization's metadata catalog. Uninstalling the extension removes its local
extension storage. Browser profiles, backups, and device access are managed by
you or your organization.

使用历史记录和收藏的清除按钮可清除当前组织的条目。重建元数据缓存会替换当前组织的
元数据目录。卸载扩展会删除其本地扩展存储。浏览器配置文件、备份以及设备访问权限由您
或您的组织管理。

## Errors and deprecated diagnostics

**错误与已弃用的诊断功能**

Render errors display a local recovery screen and retry controls. Error
messages and technical details may appear in that screen while it is open;
they are not saved or uploaded by the error boundary. Application
logging in both development and production emits only a static generic failure
message and never forwards caller arguments, queries, response bodies, URLs, or
session values. Debug, info and warning logger calls are silent in all builds.
React root caught, uncaught, and recoverable error reporters also discard raw
errors and component stacks and use the same fixed message.
Browser-generated exception messages are outside the application's control.

发生渲染错误时，扩展会在本地显示恢复界面及重试控件。界面打开时可能显示错误消息和
技术细节，错误边界不会保存或上传这些内容。开发版和生产版的应用日志均只输出固定的
通用失败消息，从不转发调用方参数、查询、响应正文、URL 或会话值。调试、信息和警告级别
的日志调用在所有构建中均无输出。React 根节点的已捕获、未捕获和可恢复错误报告器也会
丢弃原始错误及组件堆栈，并使用同一条固定消息。浏览器自行生成的异常消息不受应用控制。

Older releases saved render diagnostics (`ultraforce_error_logs`) and API
request counts/timestamps (`ultraforce_api_stats`) locally. The current worker
removes exactly these two legacy keys on activation, browser startup, and
install/update. It removes them by name without reading their contents and
preserves functional settings, history, favorites, and metadata caches.
The former API Statistics UI and request tracking have been removed.

旧版本曾在本地保存渲染诊断信息（`ultraforce_error_logs`）和 API 请求次数及时间戳
（`ultraforce_api_stats`）。当前后台工作线程会在激活、浏览器启动以及安装或更新时
删除且仅删除这两个旧存储键。删除操作只按键名执行，不读取其中的内容，并保留功能设置、历史记录、
收藏和元数据缓存。旧版 API 统计界面及请求跟踪功能已移除。

## Permissions and verification limits

**权限与验证范围**

The packaged extension requests `scripting`, `storage`, `cookies`, and host permissions for Salesforce-family domains. The
[`scripting` permission](https://developer.chrome.com/docs/extensions/reference/api/scripting)
lets UltraForce restore search in open Salesforce tabs after an extension update. Chrome
allows JavaScript/CSS injection with host permissions or temporary active-tab
access. Cookies support existing-session authentication. See the manifest configuration in
`package.json` for the exact domain list and the generated production manifest
for the packaged permission list.

打包后的扩展请求 `scripting`、`storage`、`cookies`，以及
Salesforce 系列域名的主机权限。[`scripting` 权限](https://developer.chrome.com/docs/extensions/reference/api/scripting)
让 UltraForce 在扩展更新后恢复已打开的 Salesforce 标签页中的搜索功能。
Chrome 允许在具有主机权限或临时活动标签页访问权限的页面中注入 JavaScript／CSS。
Cookie 用于现有会话认证。
准确域名列表见 `package.json` 中的清单配置，打包权限列表见生成的生产清单。

Regression tests cover error handling without storage writes, request handling
without statistics, static production logging, and key-only migration. A
controlled Chromium test loads the built extension with synthetic Salesforce
responses, checks startup migration preserves workspace data, runs successful
and failed searches, and checks storage and outgoing request destinations.
This is a scoped verification, not proof of behavior in every live organization
or of the privacy practices of Salesforce, Chrome, linked websites, or browser
extensions installed alongside UltraForce.

回归测试覆盖错误处理不写入存储、请求处理不记录统计信息、生产版日志只输出固定消息，
以及迁移时仅按键名清理数据。受控的 Chromium 测试使用模拟 Salesforce 响应加载已构建的
扩展，确认启动迁移会保留工作区数据，运行成功和失败的搜索，并检查存储内容及出站请求
的目标位置。验证仅涵盖这些场景，无法证明扩展在每个真实组织中的行为，也无法验证
Salesforce、Chrome、链接目标网站或与 UltraForce 一同安装的其他浏览器扩展的隐私做法。

### Manual preference transfers / 手动迁移偏好

Export creates a local JSON file containing appearance and search preferences, an account fingerprint, org nickname and color, and supported favorites including their names and links. The file is not encrypted. Keep it private and delete it when finished. It excludes cookies, search and visit history, cached metadata, and custom commands. Imports require the same verified Salesforce account and do not replace administrator policies.

导出会生成未加密的本地 JSON 文件，包含外观与搜索偏好、账号指纹、组织别名与颜色，以及受支持收藏的名称和链接。请妥善保管，用后删除。文件不包含 Cookie、搜索及访问历史、元数据缓存或自定义命令。仅相同的已验证 Salesforce 账号可以导入，导入不会覆盖管理员策略。
