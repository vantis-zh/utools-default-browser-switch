"use strict";

const listElement = document.querySelector("#browser-list");
const statusElement = document.querySelector("#status");
const searchElement = document.querySelector("#search");
const refreshElement = document.querySelector("#refresh");
const countElement = document.querySelector("#browser-count");

let browsers = [];
let switching = false;

function syncTheme() {
  let isDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  try {
    isDark = window.defaultBrowser.isDark();
  } catch {
    // 在 uTools 外运行时使用系统主题。
  }
  document.documentElement.dataset.theme = isDark ? "dark" : "light";
}

function setStatus(message, isError = false) {
  statusElement.textContent = message;
  statusElement.classList.toggle("error", isError);
}

function render() {
  const filtered = window.defaultBrowser.filter(browsers, searchElement.value);
  listElement.replaceChildren();

  if (!filtered.length) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = browsers.length ? "没有匹配的浏览器" : "系统内未发现已注册的浏览器";
    listElement.append(empty);
    return;
  }

  for (const browser of filtered) {
    const button = document.createElement("button");
    button.className = "browser";
    button.type = "button";
    button.disabled = switching;
    button.dataset.default = String(Boolean(browser.isDefault));

    const icon = document.createElement("img");
    icon.className = "browser-icon";
    icon.alt = "";
    icon.src = browser.icon || "logo.png";

    const content = document.createElement("span");
    const name = document.createElement("span");
    name.className = "browser-name";
    name.textContent = browser.name;
    const meta = document.createElement("span");
    meta.className = "browser-meta";
    meta.textContent = browser.aliases && browser.aliases.length
      ? `简称：${browser.aliases.slice(0, 5).join(" / ")}`
      : browser.id;
    content.append(name, meta);

    const badge = document.createElement("span");
    badge.className = "badge";
    badge.textContent = browser.isDefault ? "当前默认" : "切换";

    button.append(icon, content, badge);
    button.addEventListener("click", () => switchTo(browser));
    listElement.append(button);
  }
}

async function switchTo(browser) {
  if (switching) return;
  switching = true;
  render();
  setStatus(`正在切换到 ${browser.name}...`);
  try {
    const result = await window.defaultBrowser.switch(browser);
    if (result.status === "pending-user-action") {
      setStatus(result.message);
    } else {
      browsers = await window.defaultBrowser.list(true);
      setStatus(result.status === "unchanged" ? `${browser.name} 已经是默认浏览器` : "切换成功");
    }
  } catch (error) {
    setStatus(`切换失败：${error.message || error}`, true);
  } finally {
    switching = false;
    render();
  }
}

async function load(force = false) {
  setStatus("正在读取系统浏览器...");
  refreshElement.disabled = true;
  try {
    browsers = await window.defaultBrowser.list(force);
    countElement.textContent = `${browsers.length} 个`;
    const current = browsers.find((browser) => browser.isDefault);
    setStatus(current ? `当前默认：${current.name}` : "未能识别当前默认浏览器");
    render();
  } catch (error) {
    setStatus(`读取失败：${error.message || error}`, true);
    browsers = [];
    countElement.textContent = "";
    render();
  } finally {
    refreshElement.disabled = false;
  }
}

searchElement.addEventListener("input", render);
refreshElement.addEventListener("click", () => load(true));
window.addEventListener("focus", syncTheme);
window.addEventListener("utools-theme-sync", syncTheme);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) syncTheme();
});
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", syncTheme);
syncTheme();
load();
