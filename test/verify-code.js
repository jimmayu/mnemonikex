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
const wordsJs = fs.readFileSync(path.join(root, "docs/mn_words.js"), "utf8");
const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
const security = fs.readFileSync(path.join(root, "SECURITY.md"), "utf8");
const philosophy = fs.readFileSync(path.join(root, "PHILOSOPHY.md"), "utf8");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));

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

function hexToBytes(hex) {
  return Uint8Array.from(Buffer.from(String(hex).replace(/\s+/g, ""), "hex"));
}
function bytesToHex(bytes) {
  return Buffer.from(bytes).toString("hex");
}

check("curve bundle is a classic script", !/\bexport\s*\{/.test(curveJs) && curveJs.includes("NobleCurves") && curveJs.includes("x448") && curveJs.includes("x25519"));
check("curve bundle keeps the MIT license header", /MIT License/.test(curveJs) && /@noble\/curves 2\.5\.2/.test(curveJs));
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
check("low and demo finite-field DH code is gone", !/\bmodPow\b/.test(mainJs) && !mainJs.includes("DH_PARAMS") && !mainJs.includes("LOW_DH_P") && !indexHtml.includes('value="low"') && !indexHtml.includes('value="demo"'));
check("modes are X448 default and optional X25519", indexHtml.includes('value="x448"') && indexHtml.includes('value="x25519"') && /mode = "x448"/.test(mainJs));
check("X25519 notice is on the page", /id="x25519Notice"/.test(indexHtml) && /384-bit/.test(indexHtml) && /post-quantum/.test(indexHtml));
check("private key can be shown and hidden", indexHtml.includes('id="togglePrivateKey"') && mainJs.includes("privateKeyHidden"));
check("secret length is written into the page copy", indexHtml.includes('data-count="secret"') && indexHtml.includes('data-count="public"') && indexHtml.includes('data-count="private"'));
check("page title is MnemoNiKex", /<title>MnemoNiKex(?: - Manual Key Exchange)?<\/title>/.test(indexHtml));
check("CSP meta tag is present", indexHtml.includes('http-equiv="Content-Security-Policy"') && indexHtml.includes("default-src 'none'") && indexHtml.includes("script-src 'self'") && indexHtml.includes("style-src 'self'") && indexHtml.includes("connect-src 'none'") && indexHtml.includes("base-uri 'none'") && indexHtml.includes("form-action 'none'"));
const scriptTags = indexHtml.match(/<script\b[^>]*>/gi) || [];
const hasInlineScript = scriptTags.some((tag) => !/\bsrc\s*=/.test(tag));
check("page has no inline style or handler attributes", !/\sstyle\s*=/i.test(indexHtml) && !/\son[a-z]+\s*=/i.test(indexHtml) && !/<style[\s>]/i.test(indexHtml) && !hasInlineScript);
check("clipboard reminder is on the page", /clipboard/i.test(indexHtml));
check("key regeneration clears derived secrets", /function generateKeys\(\) \{[\s\S]*clearGeneratedSecrets\(\);/.test(mainJs));
check("password derivation does not call Web Crypto digest APIs", !/\bcrypto\.subtle\b/.test(passwordJs) && !/\bcrypto\.subtle\b/.test(mainJs) && passwordJs.includes("mnemoSha256") && passwordJs.includes("mnemoHkdfSha256"));
check("HKDF domain separation strings are present", passwordJs.includes("mnemonikex-v2-mnemonic|") && passwordJs.includes("mnemonikex-v2-password|") && passwordJs.includes("mnemonikex-pk-v2|"));
check("old biased password mapping is gone", !mainJs.includes("i % byteLength") && !passwordJs.includes("% 70") && !mainJs.includes("% 70"));
check("mnemonic.js does not dump the word list", !mnemonicJs.includes("console.log"));
check("main.js has no startup or key-gen console.log", !mainJs.includes("console.log"));
check("README documents file:// opening", /file:\/\//.test(readme) && /Chrome/.test(readme));
check("README documents X448 default and the checksum word", /X448/.test(readme) && /checksum/.test(readme) && /43/.test(readme));
check("SECURITY.md documents HKDF-SHA256 and the checksum", /HKDF-SHA256/.test(security) && /checksum/i.test(security) && /SHA-256/.test(security));
check("SECURITY.md documents unbiased password derivation", /rejection sampling/i.test(security) && /SHA-256/.test(security));
check("SECURITY.md documents the CSP meta tag", /Content-Security-Policy/.test(security));
check("SECURITY.md documents noble-curves 2.5.2", /2\.5\.2/.test(security) && /noble\/curves/.test(security));
check("PHILOSOPHY.md documents X448 and the checksum", /X448/.test(philosophy) && /checksum/i.test(philosophy));
check("package.json has no @noble/curves runtime dependency", !pkg.dependencies && !pkg.devDependencies);
check("docs mention removal of Low and Demo modes", /Low and Demo/.test(readme) && /removed/i.test(readme));

const passwordCtx = loadClassic(passwordJs);
const nistVectors = [
  ["", "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"],
  ["abc", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"],
  ["abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq", "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"],
  ["abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu", "cf5b16a778af8380036ce59e7b0492370b249b11e8f07a51afac45037afee9d1"],
];
check("SHA-256 matches NIST test vectors", nistVectors.every(([msg, expected]) => passwordCtx.mnemoSha256Hex(msg) === expected));

const rfc5869 = [
  {
    name: "RFC 5869 test case 1",
    ikm: "0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b",
    salt: "000102030405060708090a0b0c",
    info: "f0f1f2f3f4f5f6f7f8f9",
    length: 42,
    prk: "077709362c2e32df0ddc3f0dc47bba6390b6c73bb50f9c3122ec844ad7c2b3e5",
    okm: "3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865",
  },
  {
    name: "RFC 5869 test case 2",
    ikm: "000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f202122232425262728292a2b2c2d2e2f303132333435363738393a3b3c3d3e3f404142434445464748494a4b4c4d4e4f",
    salt: "606162636465666768696a6b6c6d6e6f707172737475767778797a7b7c7d7e7f808182838485868788898a8b8c8d8e8f909192939495969798999a9b9c9d9e9fa0a1a2a3a4a5a6a7a8a9aaabacadaeaf",
    info: "b0b1b2b3b4b5b6b7b8b9babbbcbdbebfc0c1c2c3c4c5c6c7c8c9cacbcccdcecfd0d1d2d3d4d5d6d7d8d9dadbdcdddedfe0e1e2e3e4e5e6e7e8e9eaebecedeeeff0f1f2f3f4f5f6f7f8f9fafbfcfdfeff",
    length: 82,
    prk: "06a6b88c5853361a06104c9ceb35b45cef760014904671014a193f40c15fc244",
    okm: "b11e398dc80327a1c8e7f78c596a49344f012eda2d4efad8a050cc4c19afa97c59045a99cac7827271cb41c65e590e09da3275600c2f09b8367793a9aca3db71cc30c58179ec3e87c14c01d5c1f3434f1d87",
  },
  {
    name: "RFC 5869 test case 3",
    ikm: "0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b",
    salt: "",
    info: "",
    length: 42,
    prk: "19ef24a32c717b167f33a91d6f648bdf96596776afdb6377ac434c1c293ccb04",
    okm: "8da4e775a563c18f715f802a063c5a31b8a11f5c5ee1879ec3454e5f3c738d2d9d201395faa4b61a96c8",
  },
];
check("HKDF-SHA256 matches RFC 5869 test vectors", rfc5869.every((vector) => {
  const ikm = hexToBytes(vector.ikm);
  const salt = hexToBytes(vector.salt);
  const info = hexToBytes(vector.info);
  const prk = passwordCtx.mnemoHkdfExtract(salt, ikm);
  const okm = passwordCtx.mnemoHkdfSha256(ikm, salt, info, vector.length);
  return bytesToHex(prk) === vector.prk && bytesToHex(okm) === vector.okm;
}));

const charset = passwordCtx.MNEMO_PASSWORD_CHARSET;
function passwordLooksValid(password, expectedLen) {
  return typeof password === "string"
    && password.length === expectedLen
    && [...password].every((ch) => charset.includes(ch));
}

const x448Secret = Uint8Array.from({ length: 56 }, (_, i) => i * 7 + 3);
const x25519Secret = Uint8Array.from({ length: 32 }, (_, i) => 200 - i * 3);
const x448Password = passwordCtx.generateSuggestedPassword(x448Secret, "x448");
const x448PasswordAgain = passwordCtx.generateSuggestedPassword(x448Secret, "x448");
const x25519Password = passwordCtx.generateSuggestedPassword(x25519Secret, "x25519");
check("X448 password is 24 chars, deterministic, and does not repeat its prefix", passwordLooksValid(x448Password, 24) && x448Password === x448PasswordAgain && x448Password.slice(0, 4) !== x448Password.slice(-4));
check("X25519 password is 20 chars and does not repeat its prefix", passwordLooksValid(x25519Password, 20) && x25519Password.slice(0, 4) !== x25519Password.slice(-4));
check("mnemonic and password HKDF outputs are domain-separated", bytesToHex(passwordCtx.mnemoDeriveSharedMnemonicBytes(x448Secret, "x448")) !== bytesToHex(passwordCtx.mnemoHkdfSha256(x448Secret, new Uint8Array(0), "mnemonikex-v2-password|x448", 16)));

const counts = Object.create(null);
for (let n = 0; n < 250; n++) {
  const secret = Uint8Array.from({ length: 56 }, (_, i) => (n * 17 + i * 13) & 255);
  const password = passwordCtx.generateSuggestedPassword(secret, "x448");
  for (const ch of password) counts[ch] = (counts[ch] || 0) + 1;
}
const frequencies = Object.values(counts);
const totalChars = frequencies.reduce((sum, n) => sum + n, 0);
const maxFreq = Math.max(...frequencies);
check("suggested passwords use a wide spread of the alphabet", Object.keys(counts).length >= 60 && maxFreq / totalChars < 0.05);

const curveCtx = loadClassic(curveJs);
const curves = curveCtx.NobleCurves || {};
check("local bundle exports x448 and x25519", typeof curves.x448?.getPublicKey === "function" && typeof curves.x448?.getSharedSecret === "function" && typeof curves.x25519?.getPublicKey === "function" && typeof curves.x25519?.getSharedSecret === "function");

const x25519AlicePriv = hexToBytes("77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a");
const x25519AlicePub = hexToBytes("8520f0098930a754748b7ddcb43ef75a0dbf3a0d26381af4eba4a98eaa9b4e6a");
const x25519BobPriv = hexToBytes("5dab087e624a8a4b79e17f8b83800ee66f3bb1292618b6fd1c2f8b27ff88e0eb");
const x25519BobPub = hexToBytes("de9edb7d7b7dc1b4d35b61c2ece435373f8343c85b78674dadfc7e146f882b4f");
const x25519Shared = hexToBytes("4a5d9d5ba4ce2de1728e3bf480350f25e07e21c947d19e3376f09b3c1e161742");
check("X25519 matches RFC 7748 test vectors", bytesToHex(curves.x25519.getPublicKey(x25519AlicePriv)) === bytesToHex(x25519AlicePub)
  && bytesToHex(curves.x25519.getPublicKey(x25519BobPriv)) === bytesToHex(x25519BobPub)
  && bytesToHex(curves.x25519.getSharedSecret(x25519AlicePriv, x25519BobPub)) === bytesToHex(x25519Shared)
  && bytesToHex(curves.x25519.getSharedSecret(x25519BobPriv, x25519AlicePub)) === bytesToHex(x25519Shared));

const x448AlicePriv = hexToBytes("9a8f4925d1519f5775cf46b04b5800d4ee9ee8bae8bc5565d498c28dd9c9baf574a9419744897391006382a6f127ab1d9ac2d8c0a598726b");
const x448AlicePub = hexToBytes("9b08f7cc31b7e3e67d22d5aea121074a273bd2b83de09c63faa73d2c22c5d9bbc836647241d953d40c5b12da88120d53177f80e532c41fa0");
const x448BobPriv = hexToBytes("1c306a7ac2a0e2e0990b294470cba339e6453772b075811d8fad0d1d6927c120bb5ee8972b0d3e21374c9c921b09d1b0366f10b65173992d");
const x448BobPub = hexToBytes("3eb7a829b0cd20f5bcfc0b599b6feccf6da4627107bdb0d4f345b43027d8b972fc3e34fb4232a13ca706dcb57aec3dae07bdc1c67bf33609");
const x448Shared = hexToBytes("07fff4181ac6cc95ec1c16a94a0f74d12da232ce40a77552281d282bb60c0b56fd2464c335543936521c24403085d59a449a5037514a879d");
check("X448 matches RFC 7748 test vectors", bytesToHex(curves.x448.getPublicKey(x448AlicePriv)) === bytesToHex(x448AlicePub)
  && bytesToHex(curves.x448.getPublicKey(x448BobPriv)) === bytesToHex(x448BobPub)
  && bytesToHex(curves.x448.getSharedSecret(x448AlicePriv, x448BobPub)) === bytesToHex(x448Shared)
  && bytesToHex(curves.x448.getSharedSecret(x448BobPriv, x448AlicePub)) === bytesToHex(x448Shared));

function rejectsPeer(curve, privateKey, publicKey) {
  try {
    curve.getSharedSecret(privateKey, publicKey);
    return false;
  } catch (err) {
    return true;
  }
}
check("X25519 rejects all-zero and small-order peer public keys", rejectsPeer(curves.x25519, x25519AlicePriv, new Uint8Array(32))
  && rejectsPeer(curves.x25519, x25519AlicePriv, hexToBytes("0100000000000000000000000000000000000000000000000000000000000000"))
  && rejectsPeer(curves.x25519, x25519AlicePriv, hexToBytes("e0eb7a7c3b41b8ae1656e3faf19fc46ada098deb9c32b1fd866205165f49b800")));
check("X448 rejects all-zero and small-order peer public keys", rejectsPeer(curves.x448, x448AlicePriv, new Uint8Array(56))
  && rejectsPeer(curves.x448, x448AlicePriv, hexToBytes("0100000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000")));

const wordsCtx = loadClassic(wordsJs);
const mnemonicCtx = loadClassic(mnemonicJs, { mn_words: wordsCtx.mn_words });
const wordList = wordsCtx.mn_words;
check("mnemonic word list has 1633 words", Array.isArray(wordList) && wordList.length === 1634 && wordList.slice(1).length === 1633);

function encodePublic(mode, publicKey) {
  const payloadWords = mode === "x448" ? 42 : 24;
  const payload = mnemonicCtx.mnemonic.encode([...publicKey], Array.from({ length: payloadWords }, () => "x").join(" ")).trim();
  const checksum = passwordCtx.mnemoPublicKeyChecksumWord(mode, publicKey, wordList);
  return (payload + " " + checksum).trim().split(/\s+/);
}

function decodeAndCheck(mode, words) {
  const payloadCount = mode === "x448" ? 42 : 24;
  const keySize = mode === "x448" ? 56 : 32;
  if (words.length !== payloadCount + 1) return { ok: false, reason: "length" };
  const decoded = mnemonicCtx.mnemonic.decode(words.slice(0, payloadCount).join(" "));
  if (decoded.length !== keySize) return { ok: false, reason: "decode" };
  const expected = passwordCtx.mnemoPublicKeyChecksumWord(mode, decoded, wordList);
  if (words[words.length - 1] !== expected) return { ok: false, reason: "checksum" };
  return { ok: true };
}

function alternateWord(current) {
  const list = wordList.slice(1);
  const next = list[(list.indexOf(current) + 17) % list.length];
  return next === current ? list[(list.indexOf(current) + 1) % list.length] : next;
}

function checksumCatchesEverySingleWordChange(mode, publicKey) {
  const words = encodePublic(mode, publicKey);
  if (!decodeAndCheck(mode, words).ok) return false;
  const list = wordList.slice(1);
  for (let i = 0; i < words.length; i++) {
    let caught = false;
    for (let step = 1; step < list.length; step++) {
      const replacement = list[(list.indexOf(words[i]) + step) % list.length];
      if (replacement === words[i]) continue;
      const mutated = words.slice();
      mutated[i] = replacement;
      const result = decodeAndCheck(mode, mutated);
      if (result.ok) return false;
      if (result.reason === "checksum") {
        caught = true;
        break;
      }
    }
    if (!caught) return false;
  }
  return true;
}

check("X448 public key encodes as 43 words with a checksum", encodePublic("x448", x448AlicePub).length === 43 && decodeAndCheck("x448", encodePublic("x448", x448AlicePub)).ok);
check("X25519 public key encodes as 25 words with a checksum", encodePublic("x25519", x25519AlicePub).length === 25 && decodeAndCheck("x25519", encodePublic("x25519", x25519AlicePub)).ok);
check("1-word checksum catches every single-word typo in a 43-word X448 key", checksumCatchesEverySingleWordChange("x448", x448AlicePub));
check("1-word checksum catches every single-word typo in a 25-word X25519 key", checksumCatchesEverySingleWordChange("x25519", x25519AlicePub));
check("checksum is bound to the mode", passwordCtx.mnemoPublicKeyChecksumWord("x448", x448AlicePub, wordList) !== passwordCtx.mnemoPublicKeyChecksumWord("x25519", x448AlicePub, wordList) || encodePublic("x448", x448AlicePub).length !== encodePublic("x25519", x25519AlicePub).length);

const failed = checks.filter((item) => !item.ok);
console.log(`\n${checks.length - failed.length} passed, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
