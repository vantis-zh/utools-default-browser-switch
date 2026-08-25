# 默认浏览器切换

用于发现并切换系统默认浏览器的 uTools 插件，支持 Windows、macOS 和常见 Linux 桌面（包括 Ubuntu）。

## 使用方式

- `dbs`、`llq`、`sdb` 三个指令完全等价。
- 输入 `dbs chrome`、`llq firefox`、`sdb edge` 等常见简称，直接切换。
- 输入 `dbs `、`llq ` 或 `sdb `，在 uTools 搜索结果中选择系统已安装的浏览器。
- 输入 `dbs`、`llq`、`sdb` 或 `默认浏览器` 进入插件页面，查看、筛选并点击浏览器。

常见别名包括 Chrome、Edge、Firefox、Safari、Brave、Chromium、Opera、Vivaldi、Arc、DuckDuckGo、Tor、Yandex、360 和 QQ 浏览器。

## 系统行为

- macOS：通过 Launch Services 同时设置 `http` 和 `https` 处理程序。
- Ubuntu/Linux：通过 `xdg-mime` 同时设置 `x-scheme-handler/http`、`x-scheme-handler/https`，浏览器声明支持时也会设置 `text/html`。
- Windows 10/11：系统安全策略禁止普通应用静默修改默认协议，插件会定位并打开对应浏览器的“默认应用”设置页，需要用户确认 HTTP 和 HTTPS。

Linux 若提示缺少 `xdg-mime`，可安装：

```bash
sudo apt install xdg-utils
```

## 开发与安装

```bash
npm install
npm test
```

在 uTools 的“开发者工具”中选择本目录的 `plugin.json`，然后接入开发。完成后可直接使用开发者工具打包为 `.upxs` 离线插件。

插件运行不依赖第三方 Node.js 包，`node_modules` 仅用于开发期的 uTools 配置类型提示。
