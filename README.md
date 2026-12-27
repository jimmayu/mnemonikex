# MnemoNiKex — Mnemonic Key Exchange

**[Live app](https://jimmayu.github.io/mnemonikex/)**

A browser-based tool that lets two people agree on a shared secret over an untrusted channel. Each person generates a keypair, reads the public key aloud as mnemonic words, and derives the same secret from the other person's words. The default mode is X448. Everything runs locally in the browser.

## What it does

1. Each person generates a keypair. In the default X448 mode the public key is 42 mnemonic words plus 1 checksum word (43 words total).
2. They read those words to each other on a live voice call and confirm they recognize the other person's voice.
3. Each person types the partner's words into the app. The last word is a checksum; a mistyped or misheard word is rejected before key agreement.
4. Both sides derive the same shared secret, shown as 12 words and a password.

There is no server, account, or install step. Use the [live GitHub Pages site](https://jimmayu.github.io/mnemonikex/), open `docs/index.html` directly as a `file://` URL, or serve `docs/` over local HTTP.

## How to use

1. Open [https://jimmayu.github.io/mnemonikex/](https://jimmayu.github.io/mnemonikex/), open `docs/index.html` directly in Chrome or another modern browser, or use a local HTTP server (see [Local development](#local-development)).
2. Leave the mode on **X448**, or switch to **X25519** if you need a shorter public address.
3. Click **Create My Codes**.
4. Read your **Public Address** to your partner on a voice call, including the last checksum word.
5. Type your partner's words into the numbered fields. Autocomplete suggests words from the 1,633-word list. The last box is labeled as the checksum.
6. Click **Create Secret Code** and confirm you recognized your partner's voice.
7. Confirm a few words of the resulting shared secret with your partner, or test-decrypt a message, so both sides know they derived the same secret.

## Modes

| Mode | Algorithm | Public words | Private words | Secret | Use |
|------|-----------|--------------|---------------|--------|-----|
| **X448** (default) | RFC 7748 X448 (~224-bit classical security) | 42 + 1 checksum = 43 | 42 | 12 words and a 24-character password | Real use |
| X25519 (optional) | RFC 7748 X25519 (~128-bit classical security) | 24 + 1 checksum = 25 | 24 | 12 words and a 20-character password | Shorter public address only |

X25519 remains available as a shorter option. 256-bit elliptic curves are being replaced in favor of 384-bit and larger curves, and post-quantum hybrids where practical. The app shows that notice when X25519 is selected.

The old Low and Demo finite-field Diffie-Hellman modes have been removed.

## Security model

X448 (default) generates a 56-byte keypair with the browser cryptographic RNG (`crypto.getRandomValues`). The 56-byte public key is encoded as 42 words, then a 1-word checksum is appended. X25519 uses 32-byte keys, 24 payload words, and the same 1-word checksum.

The checksum word is derived from the mode and the raw public-key bytes with local SHA-256: `SHA-256("mnemonikex-pk-v2|" + mode + "|" || publicKeyBytes)`. The first 4 bytes are read as a big-endian integer, reduced modulo 1,633, and mapped onto the mnemonic word list. When a partner public key is entered, the checksum is verified before ECDH. A mismatch is rejected with a message that one or more words appear mistyped or misheard.

After key agreement, the full ECDH shared secret (56 bytes for X448, 32 bytes for X25519) is passed through HKDF-SHA256. The 12-word secret is 16 bytes derived with `info = "mnemonikex-v2-mnemonic|" + mode`. The suggested password is derived with `info = "mnemonikex-v2-password|" + mode` and unbiased rejection sampling into a 70-character alphabet (24 characters for X448, 20 for X25519).

Sharing a public key does not reveal the shared secret. Cryptography alone cannot tell you who sent a public key. Recognizing the other person's voice on a live call is the authentication step. If an attacker can impersonate that voice in real time, the check fails.

Copied secrets remain on the OS clipboard until something else overwrites them.

The page ships a Content-Security-Policy meta tag that allows only same-origin scripts and styles. Curve operations use a local `@noble/curves` 2.5.2 bundle.

Details: [PHILOSOPHY.md](PHILOSOPHY.md) and [SECURITY.md](SECURITY.md).

## Local development

Open `docs/index.html` directly in Chrome as a `file://` URL, or serve `docs/` over HTTP:

```bash
cd docs
python3 -m http.server 8080
# then open http://localhost:8080
```

From the repo root:

```bash
npm test
```

`npm test` runs `test/verify-code.js` (static checks, RFC 7748, RFC 5869, and checksum coverage) and `test/word-entry.js` (headless Chrome checks for word entry, `file://` loading, CSP, and X448/X25519 exchanges). `test/word-entry.js` needs Chrome or Chromium. Set `CHROME_PATH` if the binary is not in a standard location.

## Project layout

```
docs/                  Static app served by GitHub Pages
  index.html
  main.js              Key generation, checksum verification, key agreement, UI
  password.js          SHA-256, HMAC-SHA256, HKDF-SHA256, checksum, password derivation
  mnemonic.js          Mnemonic encode/decode
  mn_words.js          1,633-word mnemonic list
  noble-curves.js      Local @noble/curves 2.5.2 X448 and X25519 bundle
  styles.css
  awesomplete.min.js   Autocomplete
  awesomplete.css
  favicon.svg
test/
  verify-code.js       Static checks and RFC / checksum tests
  word-entry.js        Browser checks
PHILOSOPHY.md
SECURITY.md
LICENSE
```

## Credits

- Mnemonic codec based on work by [Oren Tirosh](https://tothink.com/mnemonic/) (2000) and Matt Brubeck (2014)
- X448 and X25519 via [noble-curves](https://github.com/paulmillr/noble-curves) by Paul Miller
- Autocomplete via [Awesomplete](https://leaverou.github.io/awesomplete/) by Lea Verou

## License

MIT. See [LICENSE](LICENSE).
