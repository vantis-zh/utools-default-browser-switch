"use strict";

const childProcess = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const util = require("node:util");

const execFile = util.promisify(childProcess.execFile);

const HTTP_HANDLER = "x-scheme-handler/http";
const HTTPS_HANDLER = "x-scheme-handler/https";
const HTML_HANDLER = "text/html";
const COMMAND_OPTIONS = {
  encoding: "utf8",
  maxBuffer: 4 * 1024 * 1024,
  timeout: 10_000,
  windowsHide: true,
};

const BROWSER_FAMILIES = [
  {
    family: "chrome",
    name: "Google Chrome",
    aliases: ["chrome", "google chrome", "谷歌", "谷歌浏览器", "gc"],
    patterns: [/google[ ._-]*chrome/i, /chromehtml/i],
  },
  {
    family: "edge",
    name: "Microsoft Edge",
    aliases: ["edge", "msedge", "microsoft edge", "微软edge", "微软浏览器"],
    patterns: [/microsoft[ ._-]*edge/i, /msedge/i],
  },
  {
    family: "firefox",
    name: "Mozilla Firefox",
    aliases: ["firefox", "ff", "mozilla", "火狐", "火狐浏览器"],
    patterns: [/firefox/i, /mozilla/i],
  },
  {
    family: "safari",
    name: "Safari",
    aliases: ["safari", "苹果浏览器"],
    patterns: [/safari/i],
  },
  {
    family: "brave",
    name: "Brave",
    aliases: ["brave", "brave browser"],
    patterns: [/brave/i],
  },
  {
    family: "chromium",
    name: "Chromium",
    aliases: ["chromium", "谷歌开源版"],
    patterns: [/chromium/i],
  },
  {
    family: "opera",
    name: "Opera",
    aliases: ["opera", "欧朋", "欧朋浏览器"],
    patterns: [/opera/i],
  },
  {
    family: "vivaldi",
    name: "Vivaldi",
    aliases: ["vivaldi"],
    patterns: [/vivaldi/i],
  },
  {
    family: "arc",
    name: "Arc",
    aliases: ["arc", "arc browser"],
    patterns: [/thebrowser/i, /\barc\b/i],
  },
  {
    family: "duckduckgo",
    name: "DuckDuckGo",
    aliases: ["duckduckgo", "duck", "ddg"],
    patterns: [/duckduckgo/i],
  },
  {
    family: "tor",
    name: "Tor Browser",
    aliases: ["tor", "tor browser", "洋葱浏览器"],
    patterns: [/torproject/i, /tor[ ._-]*browser/i],
  },
  {
    family: "yandex",
    name: "Yandex Browser",
    aliases: ["yandex", "yandex browser"],
    patterns: [/yandex/i],
  },
  {
    family: "zen",
    name: "Zen Browser",
    aliases: ["zen", "zen browser"],
    patterns: [/zen[ ._-]*browser/i, /app\.zen_browser/i],
  },
  {
    family: "librewolf",
    name: "LibreWolf",
    aliases: ["librewolf", "libre wolf", "lw"],
    patterns: [/librewolf/i],
  },
  {
    family: "waterfox",
    name: "Waterfox",
    aliases: ["waterfox", "wf"],
    patterns: [/waterfox/i],
  },
  {
    family: "orion",
    name: "Orion",
    aliases: ["orion", "orion browser"],
    patterns: [/orion/i],
  },
  {
    family: "360",
    name: "360 浏览器",
    aliases: ["360", "360浏览器", "360chrome", "360se", "360极速"],
    patterns: [/360chrome/i, /360se/i, /qihoo/i],
  },
  {
    family: "qqbrowser",
    name: "QQ 浏览器",
    aliases: ["qq", "qqbrowser", "qq浏览器"],
    patterns: [/qqbrowser/i],
  },
];

function cleanText(value) {
  return String(value == null ? "" : value).trim().toLowerCase();
}

function normalizeQuery(value) {
  return cleanText(value)
    .replace(/^(?:dbs|llq|sdb)(?:\s+|$)/i, "")
    .trim();
}

function familyFor(...values) {
  const haystack = values.filter(Boolean).join(" ");
  return BROWSER_FAMILIES.find((item) =>
    item.patterns.some((pattern) => pattern.test(haystack)),
  );
}

function buildBrowser(browser) {
  const family = familyFor(
    browser.name,
    browser.id,
    browser.path,
    browser.progId,
    browser.registeredName,
  );
  const name = cleanText(browser.name) === "undefined" ? "" : browser.name;
  return {
    ...browser,
    aliases: family ? family.aliases : [],
    family: family ? family.family : "other",
    name: name || (family && family.name) || browser.id,
  };
}

function searchText(browser) {
  return [
    browser.name,
    browser.family,
    browser.id,
    browser.path,
    browser.progId,
    browser.registeredName,
    ...(browser.aliases || []),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function scoreBrowser(browser, query) {
  const normalized = normalizeQuery(query);
  if (!normalized) return browser.isDefault ? 1000 : 1;

  const values = [browser.family, browser.name, ...(browser.aliases || [])]
    .filter(Boolean)
    .map(cleanText);
  if (values.includes(normalized)) return 1000;
  if (values.some((value) => value.startsWith(normalized))) return 500;
  return searchText(browser).includes(normalized) ? 100 : 0;
}

function filterBrowsers(browsers, query) {
  return browsers
    .map((browser) => ({ browser, score: scoreBrowser(browser, query) }))
    .filter((item) => item.score > 0)
    .sort((left, right) => {
      if (right.score !== left.score) return right.score - left.score;
      if (left.browser.isDefault !== right.browser.isDefault) {
        return left.browser.isDefault ? -1 : 1;
      }
      return left.browser.name.localeCompare(right.browser.name, "zh-CN");
    })
    .map((item) => item.browser);
}

function resolveBrowser(browsers, query) {
  const normalized = normalizeQuery(query);
  if (!normalized) return null;
  const ranked = browsers
    .map((browser) => ({ browser, score: scoreBrowser(browser, normalized) }))
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score);
  if (!ranked.length) return null;
  if (ranked[0].score < 1000) return null;
  if (ranked.length > 1 && ranked[0].score === ranked[1].score) return null;
  return ranked[0].browser;
}

async function run(file, args = [], options = {}) {
  return execFile(file, args, { ...COMMAND_OPTIONS, ...options });
}

function commandExists(command) {
  const searchPath = process.env.PATH || "";
  const extensions = process.platform === "win32"
    ? (process.env.PATHEXT || ".EXE;.CMD;.BAT").split(";")
    : [""];
  return searchPath.split(path.delimiter).some((directory) =>
    extensions.some((extension) => {
      const candidate = path.join(directory, command + extension);
      try {
        fs.accessSync(candidate, fs.constants.X_OK);
        return true;
      } catch {
        return false;
      }
    }),
  );
}

function unique(items) {
  return [...new Set(items.filter(Boolean))];
}

function decodeRegOutput(buffer) {
  if (Buffer.isBuffer(buffer)) {
    if (buffer.length >= 2 && buffer[1] === 0) return buffer.toString("utf16le");
    return buffer.toString("utf8");
  }
  return String(buffer || "");
}

function parseRegValues(output) {
  return decodeRegOutput(output)
    .split(/\r?\n/)
    .map((line) => line.match(/^\s{2,}(.+?)\s{2,}REG_\w+\s{2,}(.*)$/i))
    .filter(Boolean)
    .map((match) => ({ name: match[1].trim(), value: match[2].trim() }));
}

function parseRegValue(output, valueName) {
  const entry = parseRegValues(output).find((item) =>
    valueName === "(Default)"
      ? item.name === "(Default)" || item.name === "<NO NAME>"
      : item.name.toLowerCase() === valueName.toLowerCase(),
  );
  return entry && entry.value;
}

async function regQuery(key, args = []) {
  try {
    const result = await run("reg.exe", ["query", key, ...args], { encoding: "buffer" });
    return decodeRegOutput(result.stdout);
  } catch {
    return "";
  }
}

async function getWindowsCurrentProgId(scheme) {
  const key = `HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\${scheme}\\UserChoice`;
  return parseRegValue(await regQuery(key, ["/v", "ProgId"]), "ProgId") || "";
}

async function getWindowsExecutable(progId) {
  if (!progId) return "";
  const key = `HKCR\\${progId}\\shell\\open\\command`;
  let command = "";
  for (const view of ["/reg:64", "/reg:32"]) {
    const output = await regQuery(key, ["/ve", view]);
    command = parseRegValue(output, "(Default)") || parseRegValues(output)[0]?.value || "";
    if (command) break;
  }
  const quoted = command.match(/^\s*"([^"]+\.exe)"/i);
  if (quoted) return quoted[1];
  const unquoted = command.match(/^\s*([^\s]+\.exe)\b/i);
  return unquoted ? unquoted[1] : "";
}

async function listWindowsBrowsers() {
  const [currentHttpProgId, currentHttpsProgId] = await Promise.all([
    getWindowsCurrentProgId("http"),
    getWindowsCurrentProgId("https"),
  ]);
  const sources = [
    { hive: "HKCU", key: "HKCU\\Software\\RegisteredApplications", view: null },
    { hive: "HKLM", key: "HKLM\\Software\\RegisteredApplications", view: "/reg:64" },
    { hive: "HKLM", key: "HKLM\\Software\\RegisteredApplications", view: "/reg:32" },
  ];
  const browsers = [];

  for (const source of sources) {
    const args = source.view ? [source.view] : [];
    const registrations = parseRegValues(await regQuery(source.key, args));
    for (const registration of registrations) {
      let capabilityHive = source.hive;
      let capabilityPath = registration.value;
      if (/^HKEY_CURRENT_USER\\/i.test(capabilityPath)) capabilityHive = "HKCU";
      if (/^HKEY_LOCAL_MACHINE\\/i.test(capabilityPath)) capabilityHive = "HKLM";
      capabilityPath = capabilityPath.replace(/^HKEY_(?:CURRENT_USER|LOCAL_MACHINE)\\/i, "");
      const capabilityKey = `${capabilityHive}\\${capabilityPath}`;
      const associationKey = `${capabilityKey}\\URLAssociations`;
      const associationOutput = await regQuery(associationKey, args);
      const httpProgId = parseRegValue(associationOutput, "http");
      const httpsProgId = parseRegValue(associationOutput, "https");
      if (!httpProgId || !httpsProgId) continue;

      const capabilityOutput = await regQuery(capabilityKey, args);
      const family = familyFor(registration.name, httpProgId, httpsProgId, capabilityPath);
      const rawName =
        parseRegValue(capabilityOutput, "ApplicationName") ||
        parseRegValue(capabilityOutput, "ApplicationDescription") ||
        registration.name;
      const fileAssociations = await regQuery(`${capabilityKey}\\FileAssociations`, args);
      const isBrowserRegistration =
        Boolean(family) ||
        /\\Clients\\StartMenuInternet\\/i.test(capabilityPath) ||
        parseRegValues(fileAssociations).some((item) => /^\.s?html?$/i.test(item.name));
      if (!isBrowserRegistration) continue;
      const name = rawName.startsWith("@") ? (family ? family.name : registration.name) : rawName;
      const executable = await getWindowsExecutable(httpsProgId);
      browsers.push(
        buildBrowser({
          id: `${source.hive}:${registration.name}:${httpsProgId}`,
          isDefault:
            cleanText(currentHttpProgId) === cleanText(httpProgId) &&
            cleanText(currentHttpsProgId) === cleanText(httpsProgId),
          name,
          path: executable,
          platform: "win32",
          progId: httpsProgId,
          registeredName: registration.name,
          registryHive: source.hive,
        }),
      );
    }
  }

  const seen = new Set();
  return browsers.filter((browser) => {
    const key = `${cleanText(browser.registeredName)}:${cleanText(browser.progId)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function setWindowsBrowser(browser) {
  if (browser.isDefault) {
    return { ok: true, status: "unchanged", browser };
  }
  const parameter = browser.registryHive === "HKCU" ? "registeredAppUser" : "registeredAppMachine";
  const uri = `ms-settings:defaultapps?${parameter}=${encodeURIComponent(browser.registeredName)}`;
  try {
    const explorer = path.join(process.env.SystemRoot || "C:\\Windows", "explorer.exe");
    const child = childProcess.spawn(explorer, [uri], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    child.unref();
  } catch {
    await run("cmd.exe", ["/d", "/s", "/c", "start", "", "ms-settings:defaultapps"]);
  }
  return {
    ok: true,
    status: "pending-user-action",
    browser,
    message: `Windows 已打开“默认应用”，请在 ${browser.name} 页面确认 HTTP 和 HTTPS。`,
  };
}

const MAC_LIST_SCRIPT = String.raw`
ObjC.import("AppKit");
ObjC.import("CoreServices");

function refToString(ref) {
  return ref ? String(ObjC.unwrap(ObjC.castRefToObject(ref))) : "";
}

function handlers(scheme) {
  var array = ObjC.castRefToObject($.LSCopyAllHandlersForURLScheme($(scheme)));
  var result = [];
  for (var i = 0; i < array.count; i++) result.push(String(ObjC.unwrap(array.objectAtIndex(i))));
  return result;
}

function current(scheme) {
  return refToString($.LSCopyDefaultHandlerForURLScheme($(scheme)));
}

function stringValue(value) {
  if (!value) return "";
  var result = ObjC.unwrap(value);
  return typeof result === "string" && result !== "undefined" ? result : "";
}

function arrayValue(value) {
  if (!value) return [];
  var result = ObjC.deepUnwrap(value);
  return Array.isArray(result) ? result : [];
}

function hasBrowserDocument(info) {
  var documents = arrayValue(info.objectForKey($("CFBundleDocumentTypes")));
  for (var i = 0; i < documents.length; i++) {
    var document = documents[i] || {};
    var types = document.LSItemContentTypes || [];
    var mimes = document.CFBundleTypeMIMETypes || [];
    var extensions = document.CFBundleTypeExtensions || [];
    if (typeof types === "string") types = [types];
    if (typeof mimes === "string") mimes = [mimes];
    if (typeof extensions === "string") extensions = [extensions];
    if (types.indexOf("public.html") >= 0 || types.indexOf("public.xhtml") >= 0) return true;
    if (mimes.indexOf("text/html") >= 0 || mimes.indexOf("application/xhtml+xml") >= 0) return true;
    if (extensions.indexOf("html") >= 0 || extensions.indexOf("htm") >= 0) return true;
  }
  return false;
}

function hasBrowsingActivity(info) {
  return arrayValue(info.objectForKey($("NSUserActivityTypes"))).indexOf("NSUserActivityTypeBrowsingWeb") >= 0;
}

function run() {
  var http = handlers("http");
  var https = handlers("https");
  var httpsSet = {};
  for (var i = 0; i < https.length; i++) httpsSet[https[i].toLowerCase()] = true;
  var workspace = $.NSWorkspace.sharedWorkspace;
  var result = [];
  for (var j = 0; j < http.length; j++) {
    var bundleId = http[j];
    if (!httpsSet[bundleId.toLowerCase()]) continue;
    var url = workspace.URLForApplicationWithBundleIdentifier($(bundleId));
    if (!url) continue;
    var bundle = $.NSBundle.bundleWithURL(url);
    var info = bundle.infoDictionary;
    var display = stringValue(info.objectForKey($("CFBundleDisplayName")));
    var name = stringValue(info.objectForKey($("CFBundleName")));
    result.push({
      id: bundleId,
      isBrowser: hasBrowsingActivity(info) && hasBrowserDocument(info),
      name: display || name || bundleId,
      path: stringValue(url.path)
    });
  }
  return JSON.stringify({ currentHttp: current("http"), currentHttps: current("https"), browsers: result });
}
`;

const MAC_SET_SCRIPT = String.raw`
ObjC.import("CoreServices");
function run(argv) {
  var bundleId = $(String(argv[0] || ""));
  var httpStatus = $.LSSetDefaultHandlerForURLScheme($("http"), bundleId);
  var httpsStatus = $.LSSetDefaultHandlerForURLScheme($("https"), bundleId);
  return JSON.stringify({ httpStatus: Number(httpStatus), httpsStatus: Number(httpsStatus) });
}
`;

async function runJxa(script, args = []) {
  const result = await run("/usr/bin/osascript", ["-l", "JavaScript", "-e", script, "--", ...args]);
  return result.stdout.trim();
}

async function listMacBrowsers() {
  const data = JSON.parse(await runJxa(MAC_LIST_SCRIPT));
  const currentHttp = cleanText(data.currentHttp);
  const currentHttps = cleanText(data.currentHttps);
  return data.browsers
    .map((browser) => buildBrowser({
      ...browser,
      isDefault:
        cleanText(browser.id) === currentHttp && cleanText(browser.id) === currentHttps,
      platform: "darwin",
    }))
    .filter((browser) => browser.family !== "other" || browser.isBrowser);
}

async function setMacBrowser(browser) {
  if (browser.isDefault) return { ok: true, status: "unchanged", browser };
  const status = JSON.parse(await runJxa(MAC_SET_SCRIPT, [browser.id]));
  if (status.httpStatus !== 0 || status.httpsStatus !== 0) {
    throw new Error(`Launch Services 返回错误：HTTP ${status.httpStatus}，HTTPS ${status.httpsStatus}`);
  }
  const browsers = await listMacBrowsers();
  const updated = browsers.find((item) => cleanText(item.id) === cleanText(browser.id));
  if (!updated || !updated.isDefault) {
    return {
      ok: true,
      status: "pending-user-action",
      browser,
      message: `请在 macOS 系统提示中确认将 ${browser.name} 设为默认浏览器。`,
    };
  }
  return { ok: true, status: "changed", browser: updated };
}

function xdgBaseDataDirectories() {
  const dataHome = process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share");
  return unique([
    dataHome,
    ...(process.env.XDG_DATA_DIRS || "/usr/local/share:/usr/share").split(":"),
    path.join(process.env.FLATPAK_USER_DIR || path.join(dataHome, "flatpak"), "exports", "share"),
    "/var/lib/flatpak/exports/share",
    "/var/lib/snapd/desktop",
  ]);
}

function xdgDataDirectories() {
  return xdgBaseDataDirectories().map((directory) => path.join(directory, "applications"));
}

function xdgCommandOptions() {
  const dataHome = process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share");
  const dataDirectories = xdgBaseDataDirectories().filter((directory) => directory !== dataHome);
  return {
    env: {
      ...process.env,
      XDG_DATA_HOME: dataHome,
      XDG_DATA_DIRS: dataDirectories.join(":"),
    },
  };
}

function desktopValue(text, key) {
  const keyPattern = new RegExp(`^(?:${key})$`, "i");
  let inDesktopEntry = false;
  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (/^\[.*\]$/.test(line)) {
      if (inDesktopEntry) break;
      inDesktopEntry = line.toLowerCase() === "[desktop entry]";
      continue;
    }
    if (!inDesktopEntry || !line || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator < 1) continue;
    if (keyPattern.test(line.slice(0, separator).trim())) return line.slice(separator + 1).trim();
  }
  return "";
}

function desktopName(text) {
  const locale = (process.env.LC_MESSAGES || process.env.LANG || "")
    .split(".")[0]
    .replace("-", "_");
  const candidates = unique([
    locale,
    locale.split("_")[0],
    "zh_CN",
    "zh",
  ]);
  for (const candidate of candidates) {
    if (!candidate) continue;
    const value = desktopValue(text, `Name\\[${candidate.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\]`);
    if (value) return value;
  }
  return desktopValue(text, "Name");
}

function hasDesktopMime(text, mime) {
  return desktopValue(text, "MimeType")
    .split(";")
    .map((value) => value.trim())
    .includes(mime);
}

function parseDesktopFile(id, filePath, text) {
  if (cleanText(desktopValue(text, "Type")) !== "application") return null;
  if (cleanText(desktopValue(text, "Hidden")) === "true") return null;
  if (!desktopValue(text, "Exec")) return null;
  if (!hasDesktopMime(text, HTTP_HANDLER) || !hasDesktopMime(text, HTTPS_HANDLER)) return null;
  const browser = buildBrowser({
    id,
    isDefault: false,
    legacyIds: desktopValue(text, "X-Flatpak-RenamedFrom")
      .split(";")
      .map((value) => value.trim())
      .filter(Boolean),
    name: desktopName(text) || id.replace(/\.desktop$/i, ""),
    path: filePath,
    platform: "linux",
    supportsHtml: hasDesktopMime(text, HTML_HANDLER),
  });
  const categories = desktopValue(text, "Categories").split(";").map(cleanText);
  const isBrowser =
    browser.family !== "other" ||
    categories.includes("webbrowser") ||
    hasDesktopMime(text, "text/html") ||
    hasDesktopMime(text, "application/xhtml+xml");
  return isBrowser ? browser : null;
}

async function queryLinuxDefault(mime, strict = false) {
  if (!commandExists("xdg-mime")) return "";
  try {
    const result = await run("xdg-mime", ["query", "default", mime], xdgCommandOptions());
    return result.stdout.trim();
  } catch (error) {
    if (strict) throw error;
    return "";
  }
}

function desktopEntryAvailable(text) {
  const tryExec = desktopValue(text, "TryExec");
  if (!tryExec) return true;
  if (path.isAbsolute(tryExec)) {
    try {
      fs.accessSync(tryExec, fs.constants.X_OK);
      return true;
    } catch {
      return false;
    }
  }
  return commandExists(tryExec);
}

async function listLinuxBrowsers() {
  if (process.env.WSL_INTEROP || /microsoft/i.test(os.release())) {
    throw new Error("当前运行在 WSL 中，请在 Windows 版 uTools 使用此插件");
  }
  const [httpDefault, httpsDefault] = await Promise.all([
    queryLinuxDefault(HTTP_HANDLER),
    queryLinuxDefault(HTTPS_HANDLER),
  ]);
  const browsers = [];
  const seen = new Set();
  for (const directory of xdgDataDirectories()) {
    let entries;
    try {
      entries = await fs.promises.readdir(directory, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (
        (!entry.isFile() && !entry.isSymbolicLink()) ||
        !entry.name.endsWith(".desktop") ||
        seen.has(entry.name)
      ) continue;
      const filePath = path.join(directory, entry.name);
      try {
        const text = await fs.promises.readFile(filePath, "utf8");
        if (cleanText(desktopValue(text, "Hidden")) === "true") {
          seen.add(entry.name);
          continue;
        }
        if (!desktopEntryAvailable(text)) continue;
        const browser = parseDesktopFile(entry.name, filePath, text);
        if (browser) {
          seen.add(entry.name);
          browsers.push(browser);
        }
      } catch {
        // 忽略损坏的桌面入口。
      }
    }
  }
  return browsers.map((browser) => ({
    ...browser,
    isDefault:
      [browser.id, ...(browser.legacyIds || [])].includes(httpDefault) &&
      [browser.id, ...(browser.legacyIds || [])].includes(httpsDefault),
  }));
}

async function restoreLinuxDefaults(previousDefaults) {
  for (const [mime, desktopId] of Object.entries(previousDefaults)) {
    if (!desktopId) continue;
    try {
      await run("xdg-mime", ["default", desktopId, mime], xdgCommandOptions());
    } catch {
      // 保留原始切换错误。
    }
  }
}

async function setLinuxBrowser(browser) {
  if (browser.isDefault) return { ok: true, status: "unchanged", browser };
  if (!commandExists("xdg-mime")) {
    throw new Error("系统缺少 xdg-utils，请先安装：sudo apt install xdg-utils");
  }
  const mimeTypes = [HTTP_HANDLER, HTTPS_HANDLER];
  if (browser.supportsHtml) mimeTypes.push(HTML_HANDLER);
  const previousDefaults = {};
  for (const mime of mimeTypes) previousDefaults[mime] = await queryLinuxDefault(mime, true);

  try {
    await run("xdg-mime", ["default", browser.id, ...mimeTypes], xdgCommandOptions());
    for (const mime of mimeTypes) {
      if (await queryLinuxDefault(mime, true) !== browser.id) {
        throw new Error(`桌面环境未接受 ${mime} 的新默认处理程序`);
      }
    }
  } catch (error) {
    await restoreLinuxDefaults(previousDefaults);
    throw error;
  }
  return { ok: true, status: "changed", browser: { ...browser, isDefault: true } };
}

async function listBrowsers(platform = process.platform) {
  let browsers;
  if (platform === "darwin") browsers = await listMacBrowsers();
  else if (platform === "win32") browsers = await listWindowsBrowsers();
  else if (platform === "linux") browsers = await listLinuxBrowsers();
  else throw new Error(`暂不支持 ${platform} 系统`);
  return browsers.sort((left, right) => {
    if (left.isDefault !== right.isDefault) return left.isDefault ? -1 : 1;
    return left.name.localeCompare(right.name, "zh-CN");
  });
}

async function setDefaultBrowser(browser, platform = process.platform) {
  if (!browser || browser.platform !== platform) throw new Error("浏览器参数无效");
  if (platform === "darwin") return setMacBrowser(browser);
  if (platform === "win32") return setWindowsBrowser(browser);
  if (platform === "linux") return setLinuxBrowser(browser);
  throw new Error(`暂不支持 ${platform} 系统`);
}

module.exports = {
  BROWSER_FAMILIES,
  HTML_HANDLER,
  HTTP_HANDLER,
  HTTPS_HANDLER,
  _internal: {
    buildBrowser,
    desktopName,
    desktopValue,
    familyFor,
    parseDesktopFile,
    parseRegValue,
    parseRegValues,
    scoreBrowser,
  },
  filterBrowsers,
  listBrowsers,
  normalizeQuery,
  resolveBrowser,
  setDefaultBrowser,
};
