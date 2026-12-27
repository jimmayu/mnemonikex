/* Pure-JS SHA-256, HMAC-SHA256, HKDF-SHA256, public-key checksum,
   and suggested-password derivation.
   Works on https://, http://localhost, and file:// with a local hash. */
(function (global) {
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);

  function rotr(x, n) {
    return (x >>> n) | (x << (32 - n));
  }

  function toBytes(message) {
    if (message == null) return new Uint8Array(0);
    if (typeof message === "string") {
      return new TextEncoder().encode(message);
    }
    if (ArrayBuffer.isView(message)) {
      return new Uint8Array(message.buffer, message.byteOffset, message.byteLength);
    }
    if (Array.isArray(message)) {
      return Uint8Array.from(message);
    }
    throw new Error("SHA-256 expects a string or byte array");
  }

  function concatBytes(parts) {
    let total = 0;
    for (const part of parts) total += part.length;
    const out = new Uint8Array(total);
    let offset = 0;
    for (const part of parts) {
      out.set(part, offset);
      offset += part.length;
    }
    return out;
  }

  function sha256Bytes(message) {
    const bytes = toBytes(message);
    const bitLen = bytes.length * 8;
    const withPad = bytes.length + 1 + 8;
    const total = withPad + ((64 - (withPad % 64)) % 64);
    const buf = new Uint8Array(total);
    buf.set(bytes);
    buf[bytes.length] = 0x80;
    const view = new DataView(buf.buffer);
    // SHA-256 length is 64-bit big-endian; inputs here fit in 32 bits.
    view.setUint32(total - 4, bitLen >>> 0, false);

    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const w = new Uint32Array(64);

    for (let offset = 0; offset < total; offset += 64) {
      for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }

      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + temp1) >>> 0;
        d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
      }

      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }

    const out = new Uint8Array(32);
    const outView = new DataView(out.buffer);
    outView.setUint32(0, h0, false);
    outView.setUint32(4, h1, false);
    outView.setUint32(8, h2, false);
    outView.setUint32(12, h3, false);
    outView.setUint32(16, h4, false);
    outView.setUint32(20, h5, false);
    outView.setUint32(24, h6, false);
    outView.setUint32(28, h7, false);
    return out;
  }

  function sha256Hex(message) {
    return Array.from(sha256Bytes(message), (b) => b.toString(16).padStart(2, "0")).join("");
  }

  function hmacSha256(key, message) {
    const blockSize = 64;
    let keyBytes = toBytes(key);
    if (keyBytes.length > blockSize) keyBytes = sha256Bytes(keyBytes);
    const padded = new Uint8Array(blockSize);
    padded.set(keyBytes);
    const ipad = new Uint8Array(blockSize);
    const opad = new Uint8Array(blockSize);
    for (let i = 0; i < blockSize; i++) {
      ipad[i] = padded[i] ^ 0x36;
      opad[i] = padded[i] ^ 0x5c;
    }
    const inner = sha256Bytes(concatBytes([ipad, toBytes(message)]));
    return sha256Bytes(concatBytes([opad, inner]));
  }

  function hkdfExtract(salt, ikm) {
    const saltBytes = toBytes(salt);
    const saltKey = saltBytes.length === 0 ? new Uint8Array(32) : saltBytes;
    return hmacSha256(saltKey, ikm);
  }

  function hkdfExpand(prk, info, length) {
    if (!Number.isInteger(length) || length < 0 || length > 255 * 32) {
      throw new Error("HKDF length is out of range");
    }
    const infoBytes = toBytes(info);
    const blocks = Math.ceil(length / 32) || 0;
    const out = new Uint8Array(length);
    let previous = new Uint8Array(0);
    let offset = 0;
    for (let i = 1; i <= blocks; i++) {
      previous = hmacSha256(prk, concatBytes([previous, infoBytes, Uint8Array.of(i)]));
      const take = Math.min(32, length - offset);
      out.set(previous.subarray(0, take), offset);
      offset += take;
    }
    return out;
  }

  function hkdfSha256(ikm, salt, info, length) {
    return hkdfExpand(hkdfExtract(salt, ikm), info, length);
  }

  const MNEMONIC_WORD_COUNT = 1633;

  function mnemonicWordList(words) {
    if (words && words.length === MNEMONIC_WORD_COUNT) return words;
    if (words && words.length === MNEMONIC_WORD_COUNT + 1 && words[0] == null) {
      return words.slice(1);
    }
    if (global.mn_words && global.mn_words.length === MNEMONIC_WORD_COUNT + 1) {
      return global.mn_words.slice(1);
    }
    throw new Error("mnemonic word list missing");
  }

  function publicKeyChecksumWord(mode, publicKeyBytes, words) {
    const prefix = new TextEncoder().encode("mnemonikex-pk-v2|" + mode + "|");
    const digest = sha256Bytes(concatBytes([prefix, toBytes(publicKeyBytes)]));
    const value = ((digest[0] * 0x1000000) + (digest[1] << 16) + (digest[2] << 8) + digest[3]) >>> 0;
    const list = mnemonicWordList(words);
    return list[value % list.length];
  }

  const CHARSET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*";
  const CHARSET_LEN = CHARSET.length;
  const REJECT_LIMIT = 256 - (256 % CHARSET_LEN);

  function suggestedPasswordLength(mode) {
    return mode === "x25519" ? 20 : 24;
  }

  function generateSuggestedPassword(sharedSecretBytes, mode) {
    const secret = toBytes(sharedSecretBytes);
    const curveMode = mode === "x25519" ? "x25519" : "x448";
    const length = suggestedPasswordLength(curveMode);
    const stream = hkdfSha256(secret, new Uint8Array(0), "mnemonikex-v2-password|" + curveMode, 256);
    let password = "";
    for (let i = 0; i < stream.length && password.length < length; i++) {
      const value = stream[i];
      if (value < REJECT_LIMIT) password += CHARSET[value % CHARSET_LEN];
    }
    if (password.length < length) throw new Error("password derivation exhausted");
    return password;
  }

  function deriveSharedMnemonicBytes(sharedSecretBytes, mode) {
    const curveMode = mode === "x25519" ? "x25519" : "x448";
    return hkdfSha256(toBytes(sharedSecretBytes), new Uint8Array(0), "mnemonikex-v2-mnemonic|" + curveMode, 16);
  }

  global.mnemoSha256 = sha256Bytes;
  global.mnemoSha256Hex = sha256Hex;
  global.mnemoHmacSha256 = hmacSha256;
  global.mnemoHkdfExtract = hkdfExtract;
  global.mnemoHkdfExpand = hkdfExpand;
  global.mnemoHkdfSha256 = hkdfSha256;
  global.mnemoPublicKeyChecksumWord = publicKeyChecksumWord;
  global.mnemoDeriveSharedMnemonicBytes = deriveSharedMnemonicBytes;
  global.generateSuggestedPassword = generateSuggestedPassword;
  global.suggestedPasswordLength = suggestedPasswordLength;
  global.MNEMO_PASSWORD_CHARSET = CHARSET;
  global.MNEMONIC_WORDS_LENGTH = MNEMONIC_WORD_COUNT;
})(typeof globalThis !== "undefined" ? globalThis : this);
