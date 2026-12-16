# Release Notes

## v0.7.0

Release Date: 2026-12-16 / 发布日期：2026-12-16

### Before updating / 更新前须知

UltraForce now separates local data by Salesforce org and user. Older favorites, preferences, history and custom commands without a verified owner stay on the device and are not automatically assigned to your account. If you still have the old version, export your custom commands before updating. Review the file and import it in the intended account after updating.

UltraForce 现在按 Salesforce 组织和用户隔离本地数据。无法确认归属的旧收藏、偏好、历史和自定义命令仍保留在设备上，不会自动分配给当前账号。如果你仍在使用旧版，请先导出自定义命令，更新后检查文件，再在目标账号中导入。

### Search and navigation / 搜索与导航

- Find names by initials, see matching text highlighted and scroll through long lists. Ranking takes your favorites, recent visits and current record into account.
  可用首字母查找名称，匹配文字会高亮显示，长列表滚动更流畅。排序会参考收藏、近期访问和当前记录。
- Preview a result or open **Actions** to copy its API name or Salesforce URL when available. Group and reorder favorites.
  可以预览结果，或打开「操作」复制可用的 API 名称或 Salesforce 链接。收藏支持分组和排序。
- Choose a system, light or dark theme, save the search scope for each org, and inspect or clear the local metadata cache.
  主题可跟随系统或选择浅色、深色。可按组织保存搜索范围，查看或清理本地元数据缓存。

### Privacy and permissions / 隐私与权限

- Search history is optional and off by default. When enabled it keeps up to 10 searches locally for 7 days by default. Choose 1, 7 or 30 days in **Settings → Local data**.
  搜索词历史默认关闭。开启后仅在本机保存最多 10 条，默认保留 7 天。可在「设置 → 本地数据」选择 1、7 或 30 天。
- The background worker handles Salesforce credentials. UltraForce checks navigation destinations and read-only SOQL templates and no longer requests `tabs` or `activeTab`.
  Salesforce 凭据由后台服务处理。扩展会校验导航目标和只读 SOQL 模板，不再申请 `tabs` 和 `activeTab` 权限。

## v0.6.3

Release Date: 2026-12-16 / 发布日期：2026-12-16

### Search responsiveness and reliability / 搜索响应与稳定性

- Changing your query cancels obsolete live requests. Searches that need the same metadata now share the work of building its index.
  更改搜索内容时会取消过时的实时请求。需要相同元数据的搜索会共用一次索引构建。
- Search responds sooner after a pause and groups rapid keystrokes. Old results disappear while you type, so Enter and Tab cannot select them. The loading indicator is easier to read and flashes less often.
  停顿后搜索响应更快，连续输入时会合并查询。输入新内容时旧结果立即隐藏，避免按回车或 Tab 键误选。加载提示更清晰，闪烁更少。
- When another tab updates cached metadata, the next search uses the newer data. Results too large for the local cache remain searchable in memory.
  其他标签页更新元数据缓存后，下次搜索会使用新数据。超出本地缓存容量的结果仍可在内存中搜索。

## v0.6.2

Release Date: 2026-12-16 / 发布日期：2026-12-16

### Search reliability and speed / 搜索可靠性和速度

- Paste a profile name followed by a period to open its submenu on the first search. Grouped search settings now apply all selected types together.
  首次搜索时粘贴简档名称和句点即可打开子菜单。组合搜索选项现在会一次保存所有相关类型。
- Queue, group and user searches run alongside metadata searches. Queries containing periods keep the same 50-result limit per live search.
  队列、公共组和用户搜索与元数据搜索并行执行。包含句点的实时查询仍按每类最多 50 条结果处理。
- Searches reuse fresh in-memory indexes and share pending metadata requests. Cached metadata older than two hours refreshes in the background on use. If the refresh fails, existing results remain available until expiry.
  搜索复用有效的内存索引，合并进行中的同类元数据请求。缓存超过两小时后，下次使用时会在后台刷新。若刷新失败，已有结果在缓存到期前仍可用。

## v0.6.1

Release Date: 2026-11-19 / 发布日期：2026-11-19

### Reliability / 可靠性

- The search shortcut keeps working if you cancel a page-leave prompt or Chrome restores the page from its back/forward cache. If an extension update prevents search from resuming on a restored page, pressing the shortcut shows an **UltraForce was updated** notice with an option to refresh. ([#81](https://github.com/dormonbear/UltraForce/issues/81))
  取消离开页面的提示后，或 Chrome 从往返缓存恢复页面后，搜索快捷键仍可使用。如果扩展更新导致搜索无法在恢复的页面上继续运行，按下快捷键会显示 **UltraForce 已更新** 提示，并提供刷新选项。([#81](https://github.com/dormonbear/UltraForce/issues/81))
- Auto-loading stops when you leave a Setup Fields & Relationships list. If loading was interrupted, it retries when you return. Duplicate rows are still removed, including when you return to a list that already finished loading. ([#80](https://github.com/dormonbear/UltraForce/issues/80))
  离开设置页的“字段和关系”列表时，自动加载会停止。如果加载中断，返回该页面时会重试。列表仍会去除重复行，返回已完成加载的列表时也会去重。([#80](https://github.com/dormonbear/UltraForce/issues/80))

### Keyboard handling / 键盘处理

- Salesforce keyboard listeners follow the browser’s native registration and removal rules. Duplicate registrations no longer cause double firing, and listeners can be removed independently from different targets. Listeners registered as functions or as objects with `handleEvent` are both shielded while UltraForce search is open. Tabs that were already open before the update keep the previous keyboard shield until you reload them. ([#79](https://github.com/dormonbear/UltraForce/issues/79))
  Salesforce 键盘监听器遵循浏览器原生的注册和移除规则。重复注册不再导致重复触发，同一监听器可从不同目标独立移除。UltraForce 搜索打开时，函数监听器和带 `handleEvent` 的对象监听器都会被屏蔽。更新前已打开的标签页会继续使用旧版键盘屏蔽，直到重新加载。([#79](https://github.com/dormonbear/UltraForce/issues/79))

### Documentation / 文档

- The contributor guide now appears in English and Simplified Chinese, with corrected setup, lint, formatting, test, and logging guidance. ([#77](https://github.com/dormonbear/UltraForce/issues/77))
  贡献指南现提供英文和简体中文，修正了环境配置、代码检查、格式化、测试和日志说明。([#77](https://github.com/dormonbear/UltraForce/issues/77))
- The privacy policy is fully bilingual. The documentation clarifies that custom SOQL commands send queries to your own Salesforce org. UltraForce continues to operate without analytics, telemetry, or automatic error reports. ([#76](https://github.com/dormonbear/UltraForce/issues/76))
  隐私政策全文提供中英双语。文档明确说明，自定义 SOQL 命令会将查询发送到你自己的 Salesforce 组织。UltraForce 仍不收集分析数据或遥测数据，也不自动发送错误报告。([#76](https://github.com/dormonbear/UltraForce/issues/76))

### Privacy / 隐私

- This release adds no data collection. Extension permissions and host permissions are unchanged.
  此版本不新增数据收集。扩展权限和主机权限保持不变。

## v0.6.0

Release Date: 2026-11-19 / 发布日期：2026-11-19

### New search experience / 全新搜索体验

- The floating pill-shaped search bar has round History, Favorites, and Settings buttons. History and Favorites each show their own list, and the same Settings button opens and closes Settings.
  悬浮胶囊搜索栏提供圆形的历史记录、收藏和设置按钮。历史记录和收藏各自显示对应列表，同一个设置按钮可打开或关闭设置。
- Typing a query or applying a scope brings the search bar and grouped results into one card. Empty-result messages name the active scope.
  输入查询或应用搜索范围后，搜索栏与分组结果合并为一张卡片。无结果时，提示会显示当前搜索范围。
- Built-in and custom `:` commands appear as compact scope chips with full descriptions on hover. Command hints highlight the matching prefix, and applying a scope preserves the caret position. Press Tab with no search text to open a filterable scope picker with details for the highlighted scope.
  内置和自定义 `:` 命令会显示为紧凑的范围标签，悬停时可查看完整说明。命令提示会高亮匹配的前缀，应用范围时会保留光标位置。搜索文本为空时，按 Tab 可打开可筛选的范围选择器，并查看当前高亮范围的详情。
- Spring transitions follow the control that opened the panel and respect the system’s reduced-motion preference. The bilingual guides cover the new layout and keyboard navigation.
  弹簧过渡动效以打开面板的控件为起点，并遵循系统的减少动态效果偏好。双语指南介绍了新布局及键盘导航。

### Reliability / 可靠性

- Tabs opened by UltraForce no longer incorrectly show **Not Logged In** for an existing Salesforce session when Chrome omits the sender URL. The fallback requires a top-level frame with a matching origin.
  当 Chrome 省略发送方 URL 时，UltraForce 打开的标签页不再把已有 Salesforce 会话误判为**未登录**。仅当顶层框架的来源匹配时才会使用备用 URL。
- Search and the Setup enhancer can resume in open Salesforce tabs after an extension update without a page reload. If the handoff fails, UltraForce offers a dismissible prompt to refresh the page.
  扩展更新后，已打开的 Salesforce 标签页无需重新加载即可恢复搜索和设置页增强功能。如果接管失败，UltraForce 会显示可关闭的刷新提示。
- Search uses consistent shortcut matching whether the search bar is open or closed. When Escape is the configured shortcut, it first closes Settings or the scope picker and returns focus to search. Press Escape again to close search. Keyboard shielding is released if the page removes the search container.
  无论搜索栏打开还是关闭，搜索都使用一致的快捷键匹配规则。将 Escape 设为搜索快捷键后，按下它会先关闭设置或范围选择器，并将焦点还给搜索框。再次按下 Escape 可关闭搜索。如果页面移除搜索容器，键盘屏蔽会解除。

### Security and maintenance / 安全及维护

- Patch build and test dependency paths for SVGO, Vite, Immutable in Sass, Browserslist, Rollup, Sharp and its native libraries, Vue and Svelte server-side rendering, and Babel source maps. Remove the unused SVGR `deepmerge` and Parcel resolver `tsup` dependencies, and retire the redundant Rollup CI step. Low-severity audit details are visible, and [the remaining audit](https://github.com/dormonbear/UltraForce/issues/48) stays open.
  修复 SVGO、Vite、Sass 使用的 Immutable、Browserslist、Rollup、Sharp 及其原生库、Vue 与 Svelte 服务端渲染，以及 Babel 源码映射涉及的构建和测试依赖。移除 SVGR 未使用的 `deepmerge` 和 Parcel 解析器未使用的 `tsup`，并取消重复的 Rollup CI 步骤。审计会显示低危详情，[剩余审计](https://github.com/dormonbear/UltraForce/issues/48)继续开放。
- Build-tool HTTP caches honor mandatory response revalidation while retaining ordinary caching.
  构建工具的 HTTP 缓存遵守响应中的强制重新验证要求，同时保留常规缓存。
- Windows CI runs unit and selected dependency tests, synthetic browser tests, and a production build with bilingual smoke tests and packaging. CI and release use Node.js 22 and pnpm 9.15.9, retain the Chrome build target, and check that the production search bundle includes its JSX runtime.
  Windows CI 运行单元测试、选定的依赖测试及合成浏览器测试，并对正式构建执行中英文冒烟测试和打包。CI 和发布流程使用 Node.js 22 和 pnpm 9.15.9，保留 Chrome 构建目标，并检查正式搜索产物是否包含 JSX 运行时。
- Release tooling rejects placeholder notes. Chrome Web Store publishing validates the store response, requires a successful upload before publishing, and removes temporary credentials after the attempt. Package summaries are updated in both languages.
  发布工具会拒绝含占位文本的说明。Chrome 应用商店发布流程会校验商店响应，仅在上传成功后发布，并在流程结束后清理临时凭据。扩展包的中英文摘要均已更新。

### Privacy / 隐私

- This release adds no data collection. The manifest configuration now explicitly declares the `scripting` permission, which was already present in the packaged manifest. The packaged permissions stay the same.
  此版本不新增数据收集。清单配置现在显式声明 `scripting` 权限，该权限已存在于此前打包的清单中。打包后的权限保持不变。

## v0.5.1

Release Date: 2026-10-29 / 发布日期：2026-10-29

### Maintenance and reliability / 维护及可靠性

- Update React and React DOM together to 19.3.1, and Zustand to 5.0.16, with packaged search and settings verified in English and Simplified Chinese.
  React 与 React DOM 配套更新至 19.3.1，Zustand 更新至 5.0.16，并验证正式产物的中英文搜索及设置。
- Patch focused build-tool dependency paths for cache serialization, manifest policy, YAML configuration, archive/glob inputs and PostCSS source maps. Synthetic regressions cover the reproduced failures and normal compatibility cases.
  定向修复缓存序列化、清单策略、YAML 配置、归档／glob 输入及 PostCSS 源码映射的构建工具依赖路径；合成回归覆盖已复现失败及正常兼容用例。
- Continuous and release checks now exercise the actual production ZIP in both languages, including closed Shadow DOM isolation, alongside authentication, privacy and search-race regressions.
  持续及发布检查现会验证真实正式 ZIP 的两种语言及封闭 Shadow DOM 隔离，并运行认证、隐私及搜索竞态回归。
- Direct routine dependency updates to the development branch and retain existing security overrides and the CSP compatibility patch.
  将常规依赖更新指向开发分支，并保留既有安全覆盖及 CSP 兼容补丁。

### Privacy and verification scope / 隐私及验证范围

- Clarify the already-packaged scripting permission without expanding permissions. No new collection, application endpoints or persisted data are introduced.
  说明既有打包 scripting 权限，不扩大权限；不新增收集、应用端点或持久化数据。
- The matched full dependency audit still reports 38 advisory records / 40 instances, including 19 high, 16 moderate and five low. These maintenance changes do not establish browser-runtime exploitation or resolve every dependency advisory; [the remaining audit](https://github.com/dormonbear/UltraForce/issues/48) stays open.
  完整同窗口依赖审计仍报告 38 条公告／40 个实例，包括 19 项高危、16 项中危及五项低危。这些维护改动不证明浏览器运行时可利用，也未解决全部依赖公告；[剩余审计](https://github.com/dormonbear/UltraForce/issues/48)继续开放。

## v0.5.0

Release Date: 2026-10-21 / 发布日期：2026-10-21

### Interface languages / 界面语言

- Search, settings, recovery screens and accessibility messages now follow the browser's preferred supported language: English or Simplified Chinese, with English fallback.
  搜索、设置、错误恢复及无障碍消息现可跟随浏览器首选的受支持语言：英文或简体中文，不支持的语言回退为英文。
- Built-in commands can be found through either English or Chinese descriptions. Salesforce names, API identifiers and custom command descriptions keep their original text.
  内置命令可通过英文或中文描述查找。Salesforce 名称、API 标识符及自定义命令描述保留原文。
- Localization uses bundled dictionaries, stores no language preference and contacts no translation service.
  本地化使用随扩展打包的词典，不存储语言偏好，也不联系翻译服务。

### Reliability / 可靠性

- Added an accessible label to the settings back button and bilingual administrator-facing policy descriptions.
  为设置返回按钮补充无障碍标签，并为管理员策略说明提供中英双语。
- Continuous checks now run packaged browser regressions for both languages, authentication, privacy boundaries and search races against synthetic organizations.
  持续检查现可在合成组织上执行打包浏览器回归，覆盖两种语言、认证、隐私边界及搜索竞态。
- Manual release builds resolve and verify the requested existing tag, source commit and packaged version before publication.
  手动发布构建会在发布前解析并核验指定的已有标签、源码提交及打包版本。

## v0.4.1

Release Date: 2026-10-21

### Privacy

- Removed automatic render-error diagnostics and API usage statistics. Application and React error reporters discard private details in both production and development builds.
- Updates remove old diagnostic records while preserving functional settings, history, favorites and metadata caches. See the [privacy policy](https://github.com/dormonbear/UltraForce/blob/main/PRIVACY.md) for local storage and network behavior.
- Session requests are bound to the requesting Salesforce document and its organization. Supported Setup, Lightning, Visualforce, sandbox and China domain mappings remain available. Unverifiable legacy mappings stay on the current host; open the organization's MyDomain or Lightning page if an older Visualforce page cannot authenticate.

### Bug Fixes

- Switching between Setup shortcuts and metadata searches no longer lets a delayed response replace newer results or clear the current loading state.

### Improvements

- Updated the UI runtime and verified search, keyboard navigation, focus return and settings against the built extension.

## v0.4.0

Release Date: 2026-09-10

### New Features

- **Enterprise Managed Policy**: Administrators can force-install UltraForce and push settings through Chrome's managed storage (`managed_schema.json`). Policy-controlled settings (`navigationMode`, `hideManagedPackage`, `maxResultsPerType`) override user values, show as disabled with a "Managed by your organization" note in the settings panel, and apply live without a browser restart. Removing a policy restores the user's own values.
- **Screen-Reader Combobox**: The search input and result list now follow the WAI-ARIA combobox/listbox pattern, so assistive technology announces the highlighted result as you navigate.

### Improvements

- **No External Font Requests**: The Inter font is bundled with the extension instead of loaded from Google Fonts; no request leaves the Salesforce page for styling.
- **Privacy Audit**: A source-verified [PRIVACY.md](https://github.com/dormonbear/UltraForce/blob/main/PRIVACY.md) documents every network call and stored value.
- **Storage Warning**: If the browser rejects a favorites, history, or settings write (storage quota exceeded), the modal shows a warning instead of silently dropping the change.

### Bug Fixes

- **Focus Lost on Open**: Opening the modal right after navigating to a page (especially Setup pages) could leave the keyboard focus on the host page, requiring a click before typing. The modal now reclaims focus when the page steals it, and typing always lands in the search box. When the browser UI itself holds focus, the placeholder tells you to click first.
- **Metadata Cache Starving User Data**: The metadata cache could fill the entire `chrome.storage.local` budget on large orgs, so pins and recents were lost after reload. The cache is now capped at half the quota.
- **Metadata Types Hidden After Session Expiry**: A permission probe made while the session had expired marked Tooling API types as unsupported for 24 hours. Probes now abort on 401, and the session fingerprint is a digest of the full session token rather than the org-ID prefix.
- **Duplicate Recents/Favorites Buckets**: Reaching the same org through its Setup domain (`*.my.salesforce-setup.com`) and its My Domain produced separate recents and favorites lists. All host forms of one org now share one bucket; existing data under the My Domain key is untouched.

## v0.3.2

Release Date: 2026-06-17

### Bug Fixes

- **Field search broken for underscore-named objects**: Typing `ObjectName.` (e.g. `IC_Royalty_Center__c.` or `ASR_Hotel__c.`) returned no fields for any custom object whose API name contains underscores. The field lookup over-escaped underscores in an exact-match query, so it matched zero rows. Fields now load correctly for all objects.

## v0.3.1

Release Date: 2026-06-11

### Bug Fixes

- **CRITICAL -- Extension Broken in v0.3.0**: v0.3.0 shipped with a broken build -- the content script crashed on load (`Cannot find module 'react/jsx-runtime'`), so the keyboard shortcut could not open the search modal at all. Root cause: a newly added `engines` field in package.json made the bundler target Node and stop bundling dependencies. The field is removed and the build is verified working. Please update immediately if you are on v0.3.0.

### Technical

- Added a release smoke test that loads the packed extension in a real browser and verifies the shortcut opens the modal; the release pipeline now hard-fails if the built extension does not actually work.

## v0.3.0

Release Date: 2026-06-10

### New Features

- **Accessibility Overhaul**: The search modal is now fully screen-reader and keyboard friendly -- ARIA roles and labels on the dialog, result list, and all action buttons; live-region announcements for loading and error states; focus is restored to the host page element when the modal closes.

### Improvements

- **Keyboard Focus Rings**: All interactive elements inside the modal show a visible focus indicator when navigating with Tab, and hover-only row actions (pin, remove, edit) now also appear on keyboard focus.
- **Text Contrast**: Secondary text (descriptions, timestamps, namespaces, hints) is brighter to meet WCAG AA contrast on the dark panel.
- **Reduced Motion**: With `prefers-reduced-motion` enabled, the modal entrance animation and the production org-badge pulse are disabled.
- **Cleaner Icons**: Empty-state emoji icons replaced with crisp SVG icons matching the rest of the UI.
- **Faster Result Rendering**: Result rows are memoized, so long result lists no longer re-render on every keystroke.

### Bug Fixes

- **Recent List Ordering**: The Recent list on the home screen now sorts strictly by last opened time -- the item you just opened always appears at the top, regardless of how often other items were visited.
- **SOQL Wildcard Escaping**: Search text containing `%` or `_` is now escaped correctly in LIKE queries instead of acting as a wildcard.
- **Hardened Messaging**: Background message handlers now validate the sender origin, ignoring requests from non-Salesforce pages.

## v0.2.5

Release Date: 2026-05-22

### Improvements

- **Recent History Navigation**: Opening an existing Recent or Favorite item now refreshes its visit count and recency score.

### Bug Fixes

- **Command Result Recents**: Fixed `:u`, `:p`, and other command search results not always appearing in the Recent list after opening them.

## v0.2.4

Release Date: 2026-05-22

### Bug Fixes

- **Custom Setting Search Grouping**: Fixed custom settings appearing twice in search results by excluding `IsCustomSetting` entities from the Custom Objects index. Existing stale Custom Object metadata cache is refreshed automatically.

## v0.2.3

Release Date: 2026-05-14

### Bug Fixes

- **Cross-Org Recent / Favorites Leak**: Fixed a bug where opening two Salesforce org tabs (e.g. Sandbox + Production) caused the Recent list and Favorites to leak across orgs -- clicking an item from one org could navigate to the other. History and favorites are now isolated per host. Existing single-org data is automatically migrated on first launch.

## v0.2.2

Release Date: 2026-04-07

### Bug Fixes

- **Settings Panel Input**: Fixed custom command form inputs being unresponsive -- the keyboard interceptor was hijacking all keystrokes and routing them to the search input

## v0.2.1

Release Date: 2026-04-07

### Bug Fixes

- **Classic Object Navigation**: Fixed Custom Object search results opening the setup/definition page instead of the record list view in Classic mode

## v0.2.0

Release Date: 2026-04-06

### New Features

- **Recent History + Frecency**: Modal home screen shows recently visited records and setup pages, ranked by frequency and recency. Remove items or pin them to favorites.
- **Setup Page Favorites**: Pin frequently-used items to the top of the modal home screen. Star icon toggle available on search results and home screen. Persisted across sessions.
- **Smart ID Navigator**: Paste Salesforce record IDs (15/18-char) or URLs into the search input to see record previews with object type and name. Supports pasting multiple IDs at once.
- **Contextual Suggestions**: On record pages, quick actions for Clone and Object Setup. On setup pages, related setup pages in the same category are suggested.

### Improvements

- Modal empty state replaced with rich home screen showing favorites and recent history
- Record action buttons no longer highlight by default
- Favorite star icon consistent across all views (14x14, gold fill when pinned)

## v0.1.3

Release Date: 2026-04-05

### Bug Fixes

- **Search Modal Visual Effect**: Fixed missing frosted glass background effect on the search modal
- **Search Functionality**: Fixed issue where typing in the search input did not trigger search results

## v0.1.2

Release Date: 2026-04-05

### Improvements

- **Performance & Stability**: Internal architecture improvements for faster and more reliable search
- **Font Rendering**: Bundled Inter font locally for consistent UI appearance without external requests

## v0.1.1

Release Date: 2026-02-07

### Bug Fixes

- **Keyboard Input on Lightning Pages**: Fixed issue where Salesforce Lightning shortcuts (e.g. 'e' for edit, 'd' for details) would intercept keystrokes, preventing character input in the search modal

### Improvements

- **Code Quality**: Extracted shared utilities (domain-utils), unified code style, removed dead code, consolidated duplicate type definitions
- **Test Coverage**: Added 62 unit tests covering domain utilities and keyboard interceptor

### Technical

- Added Vitest test infrastructure with jsdom environment
- Extracted `keyboard-interceptor` module with full keyboard event handling (printable chars, Backspace/Delete, Ctrl/Cmd shortcuts, navigation keys, IME composition)
- Extracted `domain-utils` module (normalizeHost, isSalesforceDomain, escapeSoql)
- Cleaned ~280 lines of dead code from auth.ts, types/index.ts, salesforce-api.ts

## v0.1.0

Release Date: 2026-01-01

### New Features

- **Reports & Dashboards Search**: Added support for searching Reports and Dashboards with `:r` command. Results display folder name and last modified user
- **Record Context Actions**: When viewing a record, quickly navigate to Page Layout, Record Type, or Fields configuration
- **Queue & Public Group Search**: Added `:q` command to search Queues and Public Groups
- **Version Update Notification**: Users are now notified when a new version is installed
- **API Statistics**: Track and view API call statistics in Settings
- **Custom Command Import/Export**: Import and export custom commands as JSON files
- **Documentation Site**: Added comprehensive documentation at ultraforce.dormon.net

### Improvements

- **Fuzzy Search Enhancement**: Improved typo-tolerant matching with better scoring
- **Metadata Cache Warmup**: Background pre-fetching of common metadata types for faster initial search
- **User Navigation Mode Detection**: Automatically detect user's Lightning/Classic preference
- **Unsupported Types Handling**: Gracefully handle metadata types that user doesn't have permission to access
- **Keyboard Shortcut Compatibility**: Fixed conflict with Salesforce's `/` shortcut key
- **Cache Rebuild**: Added ability to rebuild metadata cache from Settings

### Technical

- Added E2E test suite with Playwright
- Added ESLint configuration
- Improved error handling and logging
