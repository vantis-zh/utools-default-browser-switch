"use strict";

const browserService = require("./browser-service.js");

let cachedBrowsers = [];
let cachePromise = null;
let lastAction = null;

function serializeError(error) {
  return error instanceof Error ? error.message : String(error);
}

function browserIcon(browser) {
  if (!browser || !browser.path || !window.utools || !window.utools.getFileIcon) return "logo.png";
  try {
    return window.utools.getFileIcon(browser.path) || "logo.png";
  } catch {
    return "logo.png";
  }
}

async function loadBrowsers(force = false) {
  if (!force && cachedBrowsers.length) return cachedBrowsers;
  if (!force && cachePromise) return cachePromise;
  cachePromise = browserService
    .listBrowsers()
    .then((browsers) => {
      cachedBrowsers = browsers.map((browser) => ({
        ...browser,
        icon: browserIcon(browser),
      }));
      return cachedBrowsers;
    })
    .finally(() => {
      cachePromise = null;
    });
  return cachePromise;
}

async function switchBrowser(browser) {
  if (!browser) throw new Error("未找到要切换的浏览器");
  const result = await browserService.setDefaultBrowser(browser);
  lastAction = { result, timestamp: Date.now() };
  if (result.status === "changed") {
    cachedBrowsers = cachedBrowsers.map((item) => ({
      ...item,
      isDefault: item.id === browser.id,
    }));
    window.utools.showNotification(`默认浏览器已切换为 ${browser.name}`);
  } else if (result.status === "unchanged") {
    window.utools.showNotification(`${browser.name} 已经是默认浏览器`);
  } else if (result.message) {
    window.utools.showNotification(result.message, "default-browser-switch");
  }
  return result;
}

function optionFor(browser) {
  return {
    browserId: browser.id,
    icon: browser.icon || "logo.png",
    text: `${browser.isDefault ? "当前默认 · " : "切换到 · "}${browser.name}`,
    title: browser.aliases && browser.aliases.length
      ? `简称：${browser.aliases.slice(0, 4).join(" / ")}`
      : browser.id,
  };
}

function hideUtoolsAfterSwitch() {
  window.utools.hideMainWindow(process.platform !== "win32");
}

window.defaultBrowser = {
  filter: browserService.filterBrowsers,
  isDark: () => window.utools.isDarkColors(),
  getLastAction: () => lastAction,
  list: loadBrowsers,
  normalizeQuery: browserService.normalizeQuery,
  resolve: browserService.resolveBrowser,
  switch: switchBrowser,
};

window.utools.onMainPush(
  async ({ code, payload }) => {
    if (code !== "default-browser-switch") return [];
    try {
      const browsers = await loadBrowsers();
      return browserService.filterBrowsers(browsers, payload).map(optionFor);
    } catch (error) {
      return [{ text: `无法读取浏览器：${serializeError(error)}`, disabled: true }];
    }
  },
  ({ option }) => {
    if (!option || !option.browserId) return false;
    const browser = cachedBrowsers.find((item) => item.id === option.browserId);
    switchBrowser(browser)
      .then(hideUtoolsAfterSwitch)
      .catch((error) => {
        window.utools.showNotification(`切换失败：${serializeError(error)}`, "default-browser-switch");
      });
    return false;
  },
);

window.utools.onPluginEnter(async ({ code, payload, option }) => {
  if (code !== "default-browser-switch") return;
  window.dispatchEvent(new Event("utools-theme-sync"));
  try {
    const browsers = await loadBrowsers(true);
    const query = browserService.normalizeQuery(payload);
    const selectedId = option && option.browserId;
    const target = selectedId
      ? browsers.find((browser) => browser.id === selectedId)
      : browserService.resolveBrowser(browsers, query);

    if (target) {
      await switchBrowser(target);
      hideUtoolsAfterSwitch();
    }
  } catch (error) {
    lastAction = { error: serializeError(error), timestamp: Date.now() };
    window.utools.showNotification(`切换失败：${serializeError(error)}`, "default-browser-switch");
  }
});
