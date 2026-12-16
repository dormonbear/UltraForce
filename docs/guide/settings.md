# Settings / 设置

With the search box empty, click **Settings**. Select **Appearance**, **Search preferences**, **Commands** or **Local data** to jump to a section. Press `Esc` to return to search.

清空搜索框后点击「设置」。选择「外观」「搜索偏好」「命令」或「本地数据」即可跳到相应区域。按 `Esc` 返回搜索。

## Appearance and search / 外观与搜索

Choose **System** to follow the device theme, or select **Light** or **Dark**. In search preferences, choose which metadata types to search in this org, adjust the result limit per type, and decide whether the window closes after opening a result.

选择「跟随系统」让主题随设备切换，也可固定为「浅色」或「深色」。在搜索偏好中，可以选择当前组织要搜索的元数据类型、调整每类结果上限，并决定打开结果后是否关闭搜索窗口。

## Local data / 本地数据 {#local-data}

Recent items are the results you open. Search history is the text you used to find them. These have separate controls.

最近访问记录的是打开的结果，搜索词历史记录的是找到这些结果时输入的文字。两者可以分别设置。

| Control / 控件 | Default / 默认值 | Effect / 作用 |
| --- | --- | --- |
| Remember searches / 记住搜索词 | Off / 关闭 | Save up to 10 searches on this device when opening results. Turning it off clears them. / 打开结果时在本机保存最多 10 条搜索词。关闭即清除。 |
| Search retention in days / 搜索词保留天数 | 7 | Choose 1, 7 or 30 days. Expired entries are removed on access. / 可选 1、7 或 30 天。读取时清理过期记录。 |
| Keep recent items / 保留最近访问 | On / 开启 | Remember opened items for quick access. / 记录已打开的项目，方便再次访问。 |
| Filter personal data / 过滤个人信息 | On / 开启 | Skip likely email addresses and phone numbers in search history. Filtering can miss sensitive terms. / 跳过疑似含邮箱地址或电话号码的搜索词。过滤无法识别所有敏感信息。 |
| Clear recent data on logout / 退出时清理最近数据 | On / 开启 | Clear recent items, searches and cached metadata when the session cookie is removed. / 会话 Cookie 被移除时清理最近访问、搜索词和元数据缓存。 |
| Allow custom SOQL / 允许自定义 SOQL | On / 开启 | Enable searches using your [custom commands](./custom-commands). / 允许使用[自定义命令](./custom-commands)搜索。 |

Your administrator can lock these controls. Search terms stay in your browser profile. Selecting a saved search runs it again and may send a new query to Salesforce.

管理员可以锁定这些选项。搜索词历史保存在浏览器配置文件中。选择一条历史记录会重新执行搜索，可能向 Salesforce 发起新查询。

## Clear data / 清理数据

- **Clear searches** removes saved search terms. **Clear org cache** removes cached metadata. Use **Cache details** to inspect the cache first.
  「清除搜索词」删除保存的搜索文字。「清除当前组织缓存」删除元数据缓存。可先打开「缓存详情」查看。
- **Clear my data for this org** also removes your preferences, custom commands, favorites and history for the current account and org. Confirm the action, then refresh the page.
  「清除此组织中我的数据」还会删除当前组织和账号的偏好、自定义命令、收藏及历史。确认后请刷新页面。

## Upgrading to v0.7.0 / 升级到 v0.7.0

Local data is separated by org and user. If Salesforce cannot confirm your identity, data is isolated by session and may be unavailable after signing in again. Earlier data without a verified owner is left separate. The account clear button only affects data assigned to the current account.

本地数据按组织和用户隔离。若 Salesforce 无法确认身份，数据会按会话隔离，重新登录后可能无法访问。无法确认归属的旧数据会单独保留。账号清除按钮只影响分配给当前账号的数据。

See the [privacy policy](https://github.com/dormonbear/UltraForce/blob/main/PRIVACY.md) for details. UltraForce does not collect usage analytics or automatic error reports.

详见[隐私政策](https://github.com/dormonbear/UltraForce/blob/main/PRIVACY.md)。UltraForce 不收集使用统计或自动错误报告。

## Keyboard shortcut / 键盘快捷键

Open `chrome://extensions/shortcuts` and find UltraForce to change its shortcut.

在 `chrome://extensions/shortcuts` 中找到 UltraForce 即可更改快捷键。
