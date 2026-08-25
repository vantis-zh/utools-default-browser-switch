"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const service = require("../browser-service.js");

const { parseDesktopFile, parseRegValue, parseRegValues } = service._internal;

test("normalizeQuery 支持 dbs、llq、sdb 等价前缀和空输入", () => {
  assert.equal(service.normalizeQuery("dbs chrome"), "chrome");
  assert.equal(service.normalizeQuery("llq firefox"), "firefox");
  assert.equal(service.normalizeQuery("sdb edge"), "edge");
  assert.equal(service.normalizeQuery("DBS   火狐 "), "火狐");
  assert.equal(service.normalizeQuery("dbs "), "");
  assert.equal(service.normalizeQuery("llq"), "");
  assert.equal(service.normalizeQuery("sdb "), "");
});

test("resolveBrowser 支持常见中英文别名", () => {
  const browsers = [
    service._internal.buildBrowser({ id: "com.google.Chrome", name: "Google Chrome" }),
    service._internal.buildBrowser({ id: "org.mozilla.firefox", name: "Firefox" }),
  ];
  assert.equal(service.resolveBrowser(browsers, "chrome").family, "chrome");
  assert.equal(service.resolveBrowser(browsers, "谷歌浏览器").family, "chrome");
  assert.equal(service.resolveBrowser(browsers, "ff").family, "firefox");
  assert.equal(service.resolveBrowser(browsers, "fir"), null);
  assert.equal(service.resolveBrowser(browsers, "unknown"), null);
});

test("filterBrowsers 默认浏览器优先并支持模糊筛选", () => {
  const browsers = [
    service._internal.buildBrowser({ id: "firefox.desktop", name: "Firefox", isDefault: true }),
    service._internal.buildBrowser({ id: "google-chrome.desktop", name: "Google Chrome", isDefault: false }),
  ];
  assert.equal(service.filterBrowsers(browsers, "")[0].family, "firefox");
  assert.deepEqual(service.filterBrowsers(browsers, "谷歌").map((item) => item.family), ["chrome"]);
});

test("parseDesktopFile 仅接收同时注册 HTTP 与 HTTPS 的浏览器", () => {
  const valid = `[Desktop Entry]\nName=Google Chrome\nName[zh_CN]=谷歌浏览器\nType=Application\nExec=/usr/bin/google-chrome %U\nMimeType=text/html;x-scheme-handler/http;x-scheme-handler/https;\n`;
  const browser = parseDesktopFile("google-chrome.desktop", "/usr/share/applications/google-chrome.desktop", valid);
  assert.equal(browser.name, "谷歌浏览器");
  assert.equal(browser.family, "chrome");
  assert.equal(browser.supportsHtml, true);

  const spaced = `[Desktop Entry]\nName = Firefox\nType = Application\nExec = firefox %u\nMimeType = x-scheme-handler/http;x-scheme-handler/https;\n`;
  assert.equal(parseDesktopFile("firefox.desktop", "/tmp/firefox.desktop", spaced).family, "firefox");

  const invalid = `[Desktop Entry]\nName=Editor\nType=Application\nExec=editor %U\nMimeType=x-scheme-handler/http;\n`;
  assert.equal(parseDesktopFile("editor.desktop", "/tmp/editor.desktop", invalid), null);
});

test("Windows 注册表输出解析兼容默认值和命名值", () => {
  const output = `HKEY_CURRENT_USER\\Software\\Example\r\n    (Default)    REG_SZ    \"C:\\Browser\\browser.exe\" \"%1\"\r\n    ProgId    REG_SZ    ChromeHTML\r\n`;
  assert.equal(parseRegValue(output, "ProgId"), "ChromeHTML");
  assert.equal(parseRegValue(output, "(Default)"), `\"C:\\Browser\\browser.exe\" \"%1\"`);
  assert.equal(parseRegValues(output).length, 2);
});
