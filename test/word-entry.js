// Browser checks for word entry, offline loading, private-key hiding,
// checksum rejection, and shared secrets in X448 and X25519 modes.
//   node test/word-entry.js
const { spawn } = require("child_process");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { pathToFileURL } = require("url");

const root = path.resolve(__dirname, "..");
const docs = path.join(root, "docs");
const chromeCandidates = [
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/local/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/snap/bin/chromium",
  "/usr/bin/chrome",
];

function findChrome() {
  const fromEnv = process.env.CHROME_PATH;
  if (fromEnv) {
    if (fs.existsSync(fromEnv)) return fromEnv;
    console.error(`FAIL  CHROME_PATH is set to ${fromEnv} but that file was not found`);
    process.exit(1);
  }
  return chromeCandidates.find((bin) => fs.existsSync(bin));
}

const chromeBin = findChrome();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function startServer() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    const rel = decodeURIComponent(url.pathname);
    const filePath = path.normalize(path.join(docs, rel === "/" ? "index.html" : rel));
    if (!filePath.startsWith(docs)) {
      res.writeHead(403);
      res.end();
      return;
    }
    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(404);
        res.end("not found");
        return;
      }
      const type = filePath.endsWith(".js") ? "text/javascript"
        : filePath.endsWith(".css") ? "text/css"
        : filePath.endsWith(".svg") ? "image/svg+xml"
        : "text/html";
      res.writeHead(200, { "content-type": type, "cache-control": "no-store" });
      res.end(data);
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

async function connectChrome(port) {
  let version;
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) {
        version = await res.json();
        break;
      }
    } catch (err) {
      // Chrome is still starting.
    }
    await sleep(200);
  }
  if (!version) throw new Error("Chrome did not open a debug port");
  const browser = new WebSocket(version.webSocketDebuggerUrl);
  let seq = 0;
  const pending = new Map();
  const listeners = [];
  browser.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
    listeners.forEach((listener) => listener(msg));
  });
  await new Promise((resolve) => browser.addEventListener("open", resolve, { once: true }));
  function send(method, params = {}, sessionId) {
    const id = ++seq;
    return new Promise((resolve, reject) => {
      pending.set(id, (msg) => msg.error ? reject(new Error(method + " " + JSON.stringify(msg.error))) : resolve(msg.result));
      const payload = { id, method, params };
      if (sessionId) payload.sessionId = sessionId;
      browser.send(JSON.stringify(payload));
    });
  }
  return { browser, send, listeners };
}

async function evalPage(send, sessionId, expression) {
  const result = await send("Runtime.evaluate", { expression, returnByValue: true }, sessionId);
  if (result.exceptionDetails) throw new Error(expression.slice(0, 80) + " -> " + JSON.stringify(result.exceptionDetails));
  return result.result.value;
}

function consoleText(msg) {
  if (msg.method === "Runtime.consoleAPICalled") {
    const args = (msg.params && msg.params.args) || [];
    return args.map((arg) => arg.value !== undefined ? String(arg.value) : (arg.description || "")).join(" ");
  }
  if (msg.method === "Log.entryAdded") {
    return (msg.params && msg.params.entry && msg.params.entry.text) || "";
  }
  if (msg.method === "Runtime.exceptionThrown") {
    const details = msg.params && msg.params.exceptionDetails;
    return (details && (details.text || (details.exception && details.exception.description))) || "exception";
  }
  return "";
}

async function openApp(send, url, expectedBoxes = 43) {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Page.enable", {}, sessionId);
  await send("Network.enable", {}, sessionId);
  await send("Runtime.enable", {}, sessionId);
  await send("Log.enable", {}, sessionId);
  await send("Page.navigate", { url }, sessionId);
  for (let i = 0; i < 50; i++) {
    const count = await evalPage(send, sessionId, "document.querySelectorAll('.word-input').length");
    if (count === expectedBoxes) break;
    await sleep(200);
  }
  await evalPage(send, sessionId, `
    window.__alerts = [];
    window.alert = (message) => { window.__alerts.push(String(message)); };
    window.confirm = () => true;
    window.__copied = [];
    const writeText = async (text) => { window.__copied.push(String(text)); };
    if (!navigator.clipboard) navigator.clipboard = {};
    try {
      navigator.clipboard.writeText = writeText;
    } catch (err) {
      Object.defineProperty(navigator.clipboard, "writeText", { configurable: true, value: writeText });
    }
  `);
  return { sessionId };
}

function wordsOf(text) {
  return String(text || "").trim().split(/\s+/).filter(Boolean);
}

function passwordRepeatsPrefix(password) {
  if (!password || password.length < 8) return false;
  return password.slice(0, 4) === password.slice(-4);
}

async function main() {
  if (!chromeBin) {
    console.error("FAIL  Chrome/Chromium was not found.");
    console.error("Set CHROME_PATH to a Chrome or Chromium binary, or install one of: " + chromeCandidates.join(", "));
    process.exit(1);
  }
  const server = await startServer();
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}/`;
  const fileUrl = pathToFileURL(path.join(docs, "index.html")).href;
  const debugPort = 9340 + Math.floor(Math.random() * 200);
  const chrome = spawn(chromeBin, [
    "--headless=new", "--disable-gpu", "--no-sandbox", "--disable-dev-shm-usage",
    `--remote-debugging-port=${debugPort}`, "--window-size=1100,900",
    `--user-data-dir=/tmp/chrome-mnk-word-${debugPort}`, "about:blank",
  ], { stdio: "ignore" });
  const external = [];
  const consoleErrors = [];
  const consoleMessages = [];
  const checks = [];
  function redactSecrets(value) {
    if (value == null || typeof value !== "object") return value;
    const clone = JSON.parse(JSON.stringify(value));
    const walk = (node) => {
      if (!node || typeof node !== "object") return;
      for (const key of Object.keys(node)) {
        if (/password|secret|private|copied/i.test(key) && typeof node[key] === "string") {
          node[key] = node[key] ? `[redacted ${node[key].length} chars]` : "";
        } else {
          walk(node[key]);
        }
      }
    };
    walk(clone);
    return clone;
  }
  function check(name, ok, extra) {
    checks.push({ name, ok: !!ok });
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  " + JSON.stringify(redactSecrets(extra))}`);
  }

  try {
    const { browser, send, listeners } = await connectChrome(debugPort);
    listeners.push((msg) => {
      const requestUrl = msg.method === "Network.requestWillBeSent" && msg.params && msg.params.request && msg.params.request.url;
      if (requestUrl && !requestUrl.startsWith("data:") && !requestUrl.startsWith("about:") && !requestUrl.startsWith("file:")) {
        const host = new URL(requestUrl).host;
        if (host !== `127.0.0.1:${port}`) external.push(requestUrl);
      }
      const text = consoleText(msg);
      if (!text) return;
      consoleMessages.push(text);
      const level = (msg.params && (msg.params.type || (msg.params.entry && msg.params.entry.level))) || "";
      const isError = msg.method === "Runtime.exceptionThrown"
        || level === "error"
        || /content security policy|csp/i.test(text);
      if (isError) consoleErrors.push(text);
    });

    const page = await openApp(send, base, 43);
    const sessionId = page.sessionId;
    await sleep(300);
    check("page makes no third-party requests", external.length === 0, external.slice(0, 5));
    check("startup does not dump the mnemonic word list", !consoleMessages.some((text) => /academy/.test(text) && /acrobat/.test(text) && /active/.test(text)), consoleMessages.slice(0, 8));

    const defaults = await evalPage(send, sessionId, `({
      boxes: document.querySelectorAll(".word-input").length,
      checksumPlaceholder: document.getElementById("partner-word-43") && document.getElementById("partner-word-43").placeholder,
      mode: document.getElementById("securityLevel").value,
      noticeHidden: document.getElementById("x25519Notice").hidden
    })`);
    check("default X448 mode shows 43 boxes and a checksum placeholder", defaults.boxes === 43 && defaults.checksumPlaceholder === "checksum" && defaults.mode === "x448" && defaults.noticeHidden === true, defaults);

    const tab = await evalPage(send, sessionId, `(() => {
      const input = document.getElementById("partner-word-1");
      input.focus();
      input.value = "ac";
      input.dispatchEvent(new InputEvent("input", { bubbles: true }));
      const down = () => input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", keyCode: 40, which: 40, bubbles: true, cancelable: true }));
      down();
      down();
      const highlighted = input.parentElement.querySelector('li[aria-selected="true"]').textContent;
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", keyCode: 9, which: 9, bubbles: true, cancelable: true }));
      return highlighted;
    })()`);
    await sleep(50);
    const afterTab = await evalPage(send, sessionId, `({
      value: document.getElementById("partner-word-1").value,
      active: document.activeElement.id
    })`);
    check("tab inserts the highlighted word and moves on", afterTab.value === tab && afterTab.active === "partner-word-2", { tab, afterTab });

    const pasted = await evalPage(send, sessionId, `(() => {
      const input = document.getElementById("partner-word-3");
      input.focus();
      const data = new DataTransfer();
      data.setData("text/plain", "berlin bermuda notaword");
      input.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: data }));
      input.blur();
      const inputs = [...document.querySelectorAll(".word-input")];
      return {
        values: inputs.slice(2, 6).map((field) => field.value),
        invalid: inputs[4].classList.contains("word-invalid"),
        active: document.activeElement.id
      };
    })()`);
    check("paste fills the following boxes", JSON.stringify(pasted.values) === JSON.stringify(["berlin", "bermuda", "notaword", ""]), pasted);
    check("a pasted unknown word is marked invalid", pasted.invalid === true);

    await evalPage(send, sessionId, `document.querySelector(".generate-keys").click()`);
    await sleep(80);
    const hidden = await evalPage(send, sessionId, `({
      shown: document.getElementById("privateKeyMnemonic").value,
      placeholder: document.getElementById("privateKeyMnemonic").placeholder,
      alerts: window.__alerts
    })`);
    check("a new private key stays hidden", hidden.shown === "" && /Hidden/.test(hidden.placeholder), hidden);
    check("creating keys does not raise an alert", hidden.alerts.length === 0, hidden.alerts);
    await evalPage(send, sessionId, `document.getElementById("togglePrivateKey").click()`);
    const revealed = await evalPage(send, sessionId, `document.getElementById("privateKeyMnemonic").value.trim().split(/\\s+/).length`);
    check("show reveals a 42-word X448 private key", revealed === 42, revealed);
    const copied = await evalPage(send, sessionId, `(() => {
      document.getElementById("togglePrivateKey").click();
      document.querySelector('.copy-btn[data-target="privateKeyMnemonic"]').click();
      return { field: document.getElementById("privateKeyMnemonic").value, copied: window.__copied[0] || "" };
    })()`);
    await sleep(20);
    const copiedAfter = await evalPage(send, sessionId, `({
      field: document.getElementById("privateKeyMnemonic").value,
      copied: (window.__copied[0] || "").trim().split(/\\s+/).filter(Boolean).length
    })`);
    check("hide clears the field and copy still copies the key", copiedAfter.field === "" && copiedAfter.copied === 42, { copied, copiedAfter });

    async function exchange(level, url = base) {
      const expectedBoxes = level === "x25519" ? 25 : 43;
      async function party() {
        const opened = await openApp(send, url, 43);
        if (level !== "x448") {
          await evalPage(send, opened.sessionId, `(() => {
            const select = document.getElementById("securityLevel");
            select.value = ${JSON.stringify(level)};
            select.dispatchEvent(new Event("change", { bubbles: true }));
          })()`);
          for (let i = 0; i < 20; i++) {
            const count = await evalPage(send, opened.sessionId, "document.querySelectorAll('.word-input').length");
            if (count === expectedBoxes) break;
            await sleep(50);
          }
        }
        await evalPage(send, opened.sessionId, `document.querySelector(".generate-keys").click()`);
        await sleep(80);
        const pub = await evalPage(send, opened.sessionId, `document.getElementById("publicKeyMnemonic").value`);
        const counts = await evalPage(send, opened.sessionId, `({
          inputs: document.querySelectorAll(".word-input").length,
          secretLabel: document.getElementById("sharedSecretHeader").textContent,
          noticeHidden: document.getElementById("x25519Notice").hidden,
          noticeText: document.getElementById("x25519Notice").textContent,
          checksumPlaceholder: document.getElementById("partner-word-" + document.querySelectorAll(".word-input").length).placeholder
        })`);
        return { sessionId: opened.sessionId, pub, counts };
      }
      const a = await party();
      const b = await party();
      async function accept(id, phrase) {
        await evalPage(send, id, `(() => {
          const words = ${JSON.stringify(phrase)}.trim().split(/\\s+/);
          const inputs = [...document.querySelectorAll(".word-input")];
          words.forEach((word, index) => {
            inputs[index].value = word;
            inputs[index].dispatchEvent(new Event("input", { bubbles: true }));
          });
          document.querySelector(".derive-secret").click();
        })()`);
        await sleep(80);
        return evalPage(send, id, `({
          secret: document.getElementById("sharedSecretMnemonic").value,
          password: document.getElementById("suggestedSharedPassword").value,
          alerts: window.__alerts
        })`);
      }
      return { a, b, aResult: await accept(a.sessionId, b.pub), bResult: await accept(b.sessionId, a.pub) };
    }

    const x448 = await exchange("x448");
    check("X448 public keys are 43 words", wordsOf(x448.a.pub).length === 43 && wordsOf(x448.b.pub).length === 43, { a: wordsOf(x448.a.pub).length, b: wordsOf(x448.b.pub).length });
    check("X448 mode agrees on a 12-word secret", wordsOf(x448.aResult.secret).length === 12 && x448.aResult.secret === x448.bResult.secret && x448.aResult.password === x448.bResult.password && x448.aResult.password.length === 24, x448.aResult);
    check("X448 password does not repeat its prefix at the suffix", !passwordRepeatsPrefix(x448.aResult.password) && x448.aResult.password === x448.bResult.password, { length: x448.aResult.password.length, matches: x448.aResult.password === x448.bResult.password, repeatsPrefix: passwordRepeatsPrefix(x448.aResult.password) });

    await evalPage(send, x448.a.sessionId, `document.querySelector(".generate-keys").click()`);
    await sleep(80);
    const regenerated = await evalPage(send, x448.a.sessionId, `({
      secret: document.getElementById("sharedSecretMnemonic").value,
      password: document.getElementById("suggestedSharedPassword").value,
      publicKey: document.getElementById("publicKeyMnemonic").value
    })`);
    check("regenerating keys clears the previous shared secret and password", regenerated.secret === "" && regenerated.password === "" && wordsOf(regenerated.publicKey).length === 43, regenerated);

    const typoPage = await openApp(send, base, 43);
    await evalPage(send, typoPage.sessionId, `document.querySelector(".generate-keys").click()`);
    await sleep(80);
    const typoPub = wordsOf(x448.b.pub);
    const replacement = typoPub[0] === "academy" ? "acrobat" : "academy";
    typoPub[0] = replacement;
    await evalPage(send, typoPage.sessionId, `(() => {
      const words = ${JSON.stringify(typoPub.join(" "))}.trim().split(/\\s+/);
      const inputs = [...document.querySelectorAll(".word-input")];
      words.forEach((word, index) => {
        inputs[index].value = word;
        inputs[index].dispatchEvent(new Event("input", { bubbles: true }));
      });
      document.querySelector(".derive-secret").click();
    })()`);
    await sleep(80);
    const typoResult = await evalPage(send, typoPage.sessionId, `({
      secret: document.getElementById("sharedSecretMnemonic").value,
      password: document.getElementById("suggestedSharedPassword").value,
      alerts: window.__alerts
    })`);
    check("a mistyped X448 public word is rejected with a checksum error", typoResult.secret === "" && typoResult.password === "" && typoResult.alerts.some((text) => /mistyped or misheard/i.test(text)), typoResult);

    const stalePage = await openApp(send, base, 43);
    await evalPage(send, stalePage.sessionId, `document.querySelector(".generate-keys").click()`);
    await sleep(80);
    await evalPage(send, stalePage.sessionId, `(() => {
      const words = ${JSON.stringify(x448.b.pub)}.trim().split(/\\s+/);
      const inputs = [...document.querySelectorAll(".word-input")];
      words.forEach((word, index) => {
        inputs[index].value = word;
        inputs[index].dispatchEvent(new Event("input", { bubbles: true }));
      });
      document.querySelector(".derive-secret").click();
    })()`);
    await sleep(80);
    const beforeTypo = await evalPage(send, stalePage.sessionId, `({
      secret: document.getElementById("sharedSecretMnemonic").value,
      password: document.getElementById("suggestedSharedPassword").value
    })`);
    await evalPage(send, stalePage.sessionId, `(() => {
      const input = document.getElementById("partner-word-1");
      input.value = input.value === "academy" ? "acrobat" : "academy";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      window.__alerts = [];
      document.querySelector(".derive-secret").click();
    })()`);
    await sleep(80);
    const afterTypo = await evalPage(send, stalePage.sessionId, `({
      secret: document.getElementById("sharedSecretMnemonic").value,
      password: document.getElementById("suggestedSharedPassword").value,
      alerts: window.__alerts
    })`);
    check("a failed checksum retry clears the previous secret and password", wordsOf(beforeTypo.secret).length === 12 && afterTypo.secret === "" && afterTypo.password === "" && afterTypo.alerts.some((text) => /mistyped or misheard/i.test(text)), { beforeSecretWords: wordsOf(beforeTypo.secret).length, afterTypo });

    const x25519 = await exchange("x25519");
    check("X25519 mode shows 25 boxes, the checksum placeholder, and the deprecation notice", x25519.a.counts.inputs === 25 && x25519.a.counts.checksumPlaceholder === "checksum" && x25519.a.counts.noticeHidden === false && /384-bit/.test(x25519.a.counts.noticeText) && /shorter option/.test(x25519.a.counts.noticeText), x25519.a.counts);
    check("X25519 public keys are 25 words", wordsOf(x25519.a.pub).length === 25 && wordsOf(x25519.b.pub).length === 25, { a: wordsOf(x25519.a.pub).length, b: wordsOf(x25519.b.pub).length });
    check("X25519 mode agrees on a 12-word secret", wordsOf(x25519.aResult.secret).length === 12 && x25519.aResult.secret === x25519.bResult.secret && x25519.aResult.password === x25519.bResult.password && x25519.aResult.password.length === 20, x25519.aResult);

    const x25519Typo = await openApp(send, base, 43);
    await evalPage(send, x25519Typo.sessionId, `(() => {
      const select = document.getElementById("securityLevel");
      select.value = "x25519";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    })()`);
    await evalPage(send, x25519Typo.sessionId, `document.querySelector(".generate-keys").click()`);
    await sleep(50);
    const x25519Words = wordsOf(x25519.a.pub);
    x25519Words[x25519Words.length - 1] = x25519Words[x25519Words.length - 1] === "academy" ? "acrobat" : "academy";
    await evalPage(send, x25519Typo.sessionId, `(() => {
      const words = ${JSON.stringify(x25519Words.join(" "))}.trim().split(/\\s+/);
      const inputs = [...document.querySelectorAll(".word-input")];
      words.forEach((word, index) => {
        inputs[index].value = word;
        inputs[index].dispatchEvent(new Event("input", { bubbles: true }));
      });
      document.querySelector(".derive-secret").click();
    })()`);
    await sleep(50);
    const x25519TypoResult = await evalPage(send, x25519Typo.sessionId, `({
      secret: document.getElementById("sharedSecretMnemonic").value,
      alerts: window.__alerts
    })`);
    check("a mistyped X25519 checksum word is rejected", x25519TypoResult.secret === "" && x25519TypoResult.alerts.some((text) => /mistyped or misheard/i.test(text)), x25519TypoResult);

    const distribution = await evalPage(send, sessionId, `(() => {
      const charset = MNEMO_PASSWORD_CHARSET;
      const secret = Uint8Array.from({length:56}, (_, i) => i + 3);
      const first = generateSuggestedPassword(secret, "x448");
      const second = generateSuggestedPassword(secret, "x448");
      const counts = {};
      for (let n = 0; n < 80; n++) {
        const sample = Uint8Array.from({length:56}, (_, i) => (n * 19 + i * 7) & 255);
        for (const ch of generateSuggestedPassword(sample, "x448")) counts[ch] = (counts[ch] || 0) + 1;
      }
      const used = Object.keys(counts).length;
      const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
      const max = Math.max(...Object.values(counts));
      return {
        deterministic: first === second,
        length: first.length,
        prefixRepeat: first.slice(0, 4) === first.slice(-4),
        used,
        maxShare: max / total,
        charsetSize: charset.length
      };
    })()`);
    check("suggested password is deterministic with a broad character distribution", distribution.deterministic && distribution.length === 24 && !distribution.prefixRepeat && distribution.used >= 50 && distribution.maxShare < 0.08, distribution);

    const filePage = await openApp(send, fileUrl, 43);
    const fileReady = await evalPage(send, filePage.sessionId, `({
      inputs: document.querySelectorAll(".word-input").length,
      title: document.title,
      csp: document.querySelector('meta[http-equiv="Content-Security-Policy"]') ? document.querySelector('meta[http-equiv="Content-Security-Policy"]').content : ""
    })`);
    check("opening docs/index.html over file:// renders 43 partner word inputs", fileReady.inputs === 43 && /MnemoNiKex/.test(fileReady.title) && /script-src 'self'/.test(fileReady.csp), fileReady);

    const fileX448 = await exchange("x448", fileUrl);
    check("file:// X448 mode completes a full key exchange", wordsOf(fileX448.aResult.secret).length === 12 && fileX448.aResult.secret === fileX448.bResult.secret && fileX448.aResult.password === fileX448.bResult.password && fileX448.aResult.alerts.length === 0, fileX448.aResult);

    const fileX25519 = await exchange("x25519", fileUrl);
    check("file:// X25519 mode completes a full key exchange", fileX25519.a.counts.inputs === 25 && wordsOf(fileX25519.aResult.secret).length === 12 && fileX25519.aResult.secret === fileX25519.bResult.secret && fileX25519.aResult.password === fileX25519.bResult.password && fileX25519.aResult.password.length === 20 && fileX25519.aResult.alerts.length === 0, fileX25519.aResult);

    check("browser run has zero console errors and zero CSP violations", consoleErrors.length === 0, consoleErrors.slice(0, 8));
    check("page makes no third-party requests over HTTP", external.length === 0, external.slice(0, 5));

    browser.close();
    const failed = checks.filter((item) => !item.ok);
    console.log(`\n${checks.length - failed.length} passed, ${failed.length} failed`);
    chrome.kill();
    server.close();
    process.exit(failed.length ? 1 : 0);
  } catch (err) {
    console.error(err);
    chrome.kill();
    server.close();
    process.exit(1);
  }
}

main();
