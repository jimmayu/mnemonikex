// Static checks for the current docs/ app. Run from the repo root:
//   node test/verify-code.js
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const mainJs = fs.readFileSync(path.join(root, "docs/main.js"), "utf8");
const indexHtml = fs.readFileSync(path.join(root, "docs/index.html"), "utf8");
const styles = fs.readFileSync(path.join(root, "docs/styles.css"), "utf8");
const mnemonicJs = fs.readFileSync(path.join(root, "docs/mnemonic.js"), "utf8");
const passwordJs = fs.readFileSync(path.join(root, "docs/password.js"), "utf8");
const curveJs = fs.readFileSync(path.join(root, "docs/noble-curves.js"), "utf8");
const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
const security = fs.readFileSync(path.join(root, "SECURITY.md"), "utf8");

const checks = [];
function check(name, ok) {
  checks.push({ name, ok: !!ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
}

function loadClassic(source, extras = {}) {
  const ctx = {
    globalThis: {},
    crypto: globalThis.crypto,
    Uint8Array,
    Uint32Array,
    ArrayBuffer,
    DataView,
    BigInt,
    TextEncoder,
    WeakMap,
    Error,
    Object,
    Array,
    Number,
    Math,
    String,
    Boolean,
    Map,
    Set,
    Promise,
    console,
    parseInt,
    Infinity,
    NaN,
    undefined,
    ...extras,
  };
  ctx.globalThis = ctx;
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(source, ctx);
  return ctx;
}

check("curve bundle is a classic script", !/\bexport\s*\{/.test(curveJs) && curveJs.includes("globalThis.x25519"));
check("page loads classic scripts", !indexHtml.includes('type="module"') && indexHtml.includes('src="noble-curves.js"') && indexHtml.includes('src="main.js"') && indexHtml.includes('src="password.js"'));
check("no runtime esm.sh import", !mainJs.includes("esm.sh") && !mainJs.includes("from './noble-curves.js'"));
const blockedStylesheetHosts = new Set(["fonts.googleapis.com"]);
const stylesheetHrefRegex = /<link\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>/gi;
let hasBlockedStylesheetHost = false;
let match;
while ((match = stylesheetHrefRegex.exec(indexHtml)) !== null) {
  const rawHref = match[1].trim();
  const normalizedHref = rawHref.startsWith("//") ? `https:${rawHref}` : rawHref;
  try {
    const parsed = new URL(normalizedHref);
    if (blockedStylesheetHosts.has(parsed.hostname)) {
      hasBlockedStylesheetHost = true;
      break;
    }
  } catch {
    // Ignore invalid/relative hrefs; this check targets explicit external hosts.
  }
}
check("no Google Fonts stylesheet", !hasBlockedStylesheetHost);
check("page font is a system stack", styles.includes("system-ui"));
check("copy uses the clipboard API", mainJs.includes("navigator.clipboard.writeText"));
check("clipboard failure can fall back", mainJs.includes("copyWithExecCommand"));
check("demo secret is 6 words / 8 bytes", /mode === "demo"\) return 6/.test(mainJs) && /mode === "demo"\) return 8/.test(mainJs));
check("low secret is 9 words / 12 bytes", /mode === "low"\) return 9/.test(mainJs) && /mode === "low"\) return 12/.test(mainJs));
check("weak-mode alert stack is gone", !mainJs.includes("LAST WARNING") && !mainJs.includes("You selected"));
check("weak mode still asks before switching", mainJs.includes("Switch to it?"));
check("private key can be shown and hidden", indexHtml.includes('id="togglePrivateKey"') && mainJs.includes("privateKeyHidden"));
check("secret length is written into the page copy", indexHtml.includes('data-count="secret"') && indexHtml.includes('data-count="public"'));
check("page title is MnemoNiKex", /<title>MnemoNiKex(?: - Manual Key Exchange)?<\/title>/.test(indexHtml));
check("CSP meta tag is present", indexHtml.includes('http-equiv="Content-Security-Policy"') && indexHtml.includes("default-src 'none'") && indexHtml.includes("script-src 'self'") && indexHtml.includes("style-src 'self'") && indexHtml.includes("connect-src 'none'") && indexHtml.includes("base-uri 'none'") && indexHtml.includes("form-action 'none'"));
const scriptTags = indexHtml.match(/<script\b[^>]*>/gi) || [];
const hasInlineScript = scriptTags.some((tag) => !/\bsrc\s*=/.test(tag));
check("page has no inline style or handler attributes", !/\sstyle\s*=/i.test(indexHtml) && !/\son[a-z]+\s*=/i.test(indexHtml) && !/<style[\s>]/i.test(indexHtml) && !hasInlineScript);
check("clipboard reminder is on the page", /clipboard/i.test(indexHtml));
check("key regeneration clears derived secrets", /function generateKeys\(\) \{[\s\S]*clearGeneratedSecrets\(\);/.test(mainJs));
check("password derivation does not call Web Crypto digest APIs", !/\bcrypto\.subtle\b/.test(passwordJs) && !/\bcrypto\.subtle\b/.test(mainJs) && passwordJs.includes("mnemoSha256"));
check("old biased password mapping is gone", !mainJs.includes("i % byteLength") && !passwordJs.includes("% 70") && !mainJs.includes("% 70"));
check("mnemonic.js does not dump the word list", !mnemonicJs.includes("console.log"));
check("main.js has no startup or key-gen console.log", !mainJs.includes("console.log"));
check("README documents file:// opening", /file:\/\//.test(readme) && /Chrome/.test(readme));
check("SECURITY.md documents unbiased password derivation", /rejection sampling/i.test(security) && /SHA-256/.test(security));
check("SECURITY.md documents the CSP meta tag", /Content-Security-Policy/.test(security));

const passwordCtx = loadClassic(passwordJs);
const nistVectors = [
  ["", "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"],
  ["abc", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"],
  ["abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq", "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"],
  ["abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu", "cf5b16a778af8380036ce59e7b0492370b249b11e8f07a51afac45037afee9d1"],
];
check("SHA-256 matches NIST test vectors", nistVectors.every(([msg, expected]) => passwordCtx.mnemoSha256Hex(msg) === expected));

const charset = passwordCtx.MNEMO_PASSWORD_CHARSET;
function passwordLooksValid(password, expectedLen) {
  return typeof password === "string"
    && password.length === expectedLen
    && [...password].every((ch) => charset.includes(ch));
}

const highSecret = Uint8Array.from({ length: 16 }, (_, i) => i * 7 + 3);
const highPassword = passwordCtx.generateSuggestedPassword(highSecret);
const highPasswordAgain = passwordCtx.generateSuggestedPassword(highSecret);
check("high-mode password is 20 chars, deterministic, and does not repeat its prefix", passwordLooksValid(highPassword, 20) && highPassword === highPasswordAgain && highPassword.slice(0, 4) !== highPassword.slice(-4));

const lowSecret = Uint8Array.from({ length: 12 }, (_, i) => 200 - i * 9);
const demoSecret = Uint8Array.from({ length: 8 }, (_, i) => 40 + i * 11);
const lowPassword = passwordCtx.generateSuggestedPassword(lowSecret);
const demoPassword = passwordCtx.generateSuggestedPassword(demoSecret);
check("low and demo passwords stay within secret entropy", passwordLooksValid(lowPassword, 15) && passwordLooksValid(demoPassword, 10) && lowPassword.slice(0, 4) !== lowPassword.slice(-4) && demoPassword.slice(0, 3) !== demoPassword.slice(-3));

const counts = Object.create(null);
for (let n = 0; n < 250; n++) {
  const secret = Uint8Array.from({ length: 16 }, (_, i) => (n * 17 + i * 13) & 255);
  const password = passwordCtx.generateSuggestedPassword(secret);
  for (const ch of password) counts[ch] = (counts[ch] || 0) + 1;
}
const frequencies = Object.values(counts);
const totalChars = frequencies.reduce((sum, n) => sum + n, 0);
const maxFreq = Math.max(...frequencies);
check("suggested passwords use a wide spread of the alphabet", Object.keys(counts).length >= 60 && maxFreq / totalChars < 0.05);

const curveCtx = loadClassic(curveJs);
check("local bundle exports x25519", typeof curveCtx.x25519?.getPublicKey === "function" && typeof curveCtx.x25519?.getSharedSecret === "function");

const failed = checks.filter((item) => !item.ok);
console.log(`\n${checks.length - failed.length} passed, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
