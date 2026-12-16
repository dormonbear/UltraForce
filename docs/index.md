# Introduction

UltraForce is a Chrome extension designed to enhance Salesforce developers and administrators' productivity by providing fast metadata search and navigation capabilities.

[Install from Chrome Web Store](https://chromewebstore.google.com/detail/ultraforce-for-salesforce/maemkmihjmlfilhpfeeindecjnagelkh)

## New in v0.7.0 / v0.7.0 新功能

Search by initials, preview a result, or use **Actions** to copy a Salesforce link. Before updating, read the [account isolation notice](./guide/release-notes) and review [local data settings](./guide/settings#local-data).

现在可以用首字母搜索、预览结果，或通过「操作」复制 Salesforce 链接。更新前请阅读[账号隔离说明](./guide/release-notes)，并查看[本地数据设置](./guide/settings#local-data)。

## Demo

<video controls playsinline preload="none" poster="/media/ultraforce-poster.png" width="1280" height="720" style="width:100%;height:auto;border-radius:12px" aria-label="UltraForce demo / UltraForce 演示">
  <source src="/media/UltraForce.mp4" type="video/mp4">
  <a href="/media/UltraForce.mp4">Watch the demo / 观看演示</a>
</video>

Type `:g user`, select Permission Sets and press Space to preview it. Open Actions with Cmd+K or Ctrl+K to pin it.

输入 `:g user`，选中「权限集」后按空格预览。按 Cmd+K 或 Ctrl+K 打开「操作」即可收藏。


## What is UltraForce?

UltraForce provides a command-palette style interface that allows you to:

- **Search metadata** - Quickly find Apex classes, triggers, objects, fields, flows, reports, and more
- **Navigate to Setup** - Jump directly to Setup pages without manual navigation
- **Search fields** - Use dot notation to search object fields (e.g., `Account.Name`)
- **Recent & Favorites** - Reopen recently used items or pin favorites, isolated by org and account / 按组织和账号隔离
- **Direct record navigation** - Paste record IDs or URLs to preview and open records
- **Custom commands** - Create your own shortcuts for frequently used searches

## Key Features

### Fast Search

UltraForce uses intelligent caching and MiniSearch for fuzzy matching, providing near-instant search results even in large orgs.

### Command System

Use commands prefixed with `:` to filter your searches:

```
:o Account        # Search objects and fields
:c AccountHelper  # Search Apex code
:u john           # Search users
:f approval       # Search flows
```

### Keyboard-First

Open UltraForce with `Cmd+B` (Mac) or `Ctrl+B` (Windows), then navigate results with arrow keys and Enter.

## Browser Support

- Google Chrome

## Salesforce Support

UltraForce supports all Salesforce domains including:

- Standard domains (*.salesforce.com)
- Enhanced Domains (*.lightning.force.com)
- Sandboxes and Developer Editions
- Salesforce on Alibaba (*.sfcrmproducts.cn, *.sfcrmapps.cn)
