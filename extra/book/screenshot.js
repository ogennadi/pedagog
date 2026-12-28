// The manual's one screenshot of the web app:  bun extra/book/screenshot.js [WIDTHxHEIGHT [OUT.png [URL]]]
// Serves the app (extra/tools/serve.js) on a spare port, opens it in headless Edge or Chrome through the DevTools
// protocol, waits for it to settle, and writes a picture of its first screen, at twice the size, to web-app.png
// beside this file. The book uses the PNG as it is; run this again after the app changes.
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";

const here = import.meta.dir;
const root = resolve(here, "..", "..");
const PORT = 8093, DEBUG_PORT = 9333, SETTLE_MS = 3000;
const [WIDTH, HEIGHT] = (process.argv[2] ?? "1100x700").split("x").map(Number);
const out = resolve(process.argv[3] ?? resolve(here, "web-app.png"));
const url = process.argv[4] ?? `http://localhost:${PORT}/`;
const browserPath = [
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/usr/bin/google-chrome", "/usr/bin/chromium",
].find((path) => existsSync(path));
if (browserPath === undefined) throw new Error("no Edge or Chrome found");

// Polls `probe` until it returns a value, up to `tries` times.
const retry = async (probe, tries, what) => {
  try {
    return await probe();
  } catch (error) {
    if (tries === 0) throw new Error(`${what}: ${error.message}`);
    await Bun.sleep(250);
    return retry(probe, tries - 1, what);
  }
};

// One DevTools session: send(method, params) resolves with the result.
function devtools(url) {
  const socket = new WebSocket(url);
  const waiting = new Map();
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    const reply = waiting.get(message.id);
    if (reply === undefined) return;
    waiting.delete(message.id);
    if (message.error) reply.reject(new Error(message.error.message));
    else reply.resolve(message.result);
  };
  const open = new Promise((ok) => { socket.onopen = ok; });
  let next = 0;
  const send = async (method, params = {}) => {
    await open;
    const id = ++next;
    return new Promise((ok, fail) => {
      waiting.set(id, { resolve: ok, reject: fail });
      socket.send(JSON.stringify({ id, method, params }));
    });
  };
  return { send, close: () => socket.close() };
}

const profile = mkdtempSync(join(tmpdir(), "pedagog-shot-"));
const server = spawn(process.execPath, [resolve(root, "extra", "tools", "serve.js"), String(PORT)], { cwd: root });
const browser = spawn(browserPath, ["--headless=new", "--disable-gpu", "--hide-scrollbars", `--user-data-dir=${profile}`,
  `--remote-debugging-port=${DEBUG_PORT}`, `--window-size=${WIDTH},${HEIGHT}`, "about:blank"]);
try {
  await retry(async () => { if (!(await fetch(`http://localhost:${PORT}/`)).ok) throw new Error("not ok"); }, 40, "serve.js");
  const target = await retry(async () => {
    const pages = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
    const page = pages.find((p) => p.type === "page");
    if (page === undefined) throw new Error("no page yet");
    return page;
  }, 40, "the browser's DevTools port");
  const session = devtools(target.webSocketDebuggerUrl);
  await session.send("Emulation.setDeviceMetricsOverride", { width: WIDTH, height: HEIGHT, deviceScaleFactor: 2, mobile: false });
  // The app in its light theme: a dark page costs a printer far more ink.
  await session.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `localStorage.setItem("pedagog-prefs-v1", JSON.stringify({ theme: "light" }));`,
  });
  await session.send("Page.enable");
  await session.send("Page.navigate", { url });
  await Bun.sleep(SETTLE_MS);
  const { data } = await session.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(out, Buffer.from(data, "base64"));
  session.close();
  console.log(`wrote ${out}`);
} finally {
  browser.kill();
  server.kill();
  await Bun.sleep(500);
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
