# MnemoNiKex — Mnemonic Key Exchange

**[Live app](https://jimmayu.github.io/mnemonikex/)**

A browser-based tool that lets two people agree on a shared secret over an untrusted channel. Each person generates a keypair, reads the public key aloud as mnemonic words, and derives the same secret from the other person's words. High mode uses X25519. Everything runs locally in the browser.

## What it does

1. Each person generates a keypair. In High mode the public key is 24 mnemonic words.
2. They read those words to each other on a live voice call and confirm they recognize the other person's voice.
3. Each person types the partner's words into the app.
4. Both sides derive the same shared secret. In High mode that secret is shown as 12 words and a 20-character password.

There is no server, account, or install step. Use the [live GitHub Pages site](https://jimmayu.github.io/mnemonikex/), open `docs/index.html` directly as a `file://` URL, or serve `docs/` over local HTTP.

## How to use

1. Open [https://jimmayu.github.io/mnemonikex/](https://jimmayu.github.io/mnemonikex/), open `docs/index.html` directly in Chrome or another modern browser, or use a local HTTP server (see [Local development](#local-development)).
2. Click **Create My Codes**.
3. Read your **Public Address** to your partner on a voice call.
4. Type your partner's words into the numbered fields. Autocomplete suggests words from the 1,633-word list.
5. Click **Create Secret Code** and confirm you recognized your partner's voice.
6. Confirm a few words of the resulting shared secret with your partner, or test-decrypt a message, so both sides know they derived the same secret.

The 1,633-word mnemonic encoding has **no checksum**. A misheard or mistyped word that is still on the list usually decodes silently to a different key.

## Modes

| Mode | Algorithm | Public / secret words | Use |
|------|-----------|------------------------|-----|
| **High** (default) | X25519 (~128-bit security) | 24 / 12 | Real use |
| Low | Finite-field Diffie-Hellman, non-safe 192-bit prime | 18 / 9 | Testing only |
| Demo | Finite-field Diffie-Hellman, non-safe 128-bit prime | 12 / 6 | Education only |

Low and Demo modes use finite-field Diffie-Hellman with non-safe primes. They exist for testing and education. Never use them for real secrets. The app warns and asks for confirmation before switching into either mode.

## Security model

High mode generates an X25519 keypair with the browser cryptographic RNG (`crypto.getRandomValues`). The 32-byte public key is encoded as 24 words. After key agreement, the app takes the **first 16 bytes (128 bits)** of the 32-byte X25519 shared secret and encodes those 16 bytes as 12 words. It does **not** apply a KDF such as HKDF before display.

The suggested password is a deterministic, unbiased re-encoding of those same truncated secret bytes. It adds no extra entropy. Derivation uses SHA-256 in counter mode with rejection sampling into a 70-character alphabet, so the password does not repeat a prefix at the suffix and does not suffer modulo bias. High mode uses 20 characters (~122 bits from the 128-bit truncated secret). Low and Demo modes use shorter passwords that stay within their smaller secrets.

Sharing a public key does not reveal the shared secret. Cryptography alone cannot tell you who sent a public key. Recognizing the other person's voice on a live call is the authentication step. If an attacker can impersonate that voice in real time, the check fails.

Copied secrets remain on the OS clipboard until something else overwrites them.

The page ships a Content-Security-Policy meta tag that allows only same-origin scripts and styles.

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

`npm test` runs `test/verify-code.js` (static checks) and `test/word-entry.js` (headless Chrome checks for word entry, `file://` loading, CSP, and High/Low/Demo exchanges). `test/word-entry.js` needs Chrome or Chromium. Set `CHROME_PATH` if the binary is not in a standard location.

## Project layout

```
docs/                  Static app served by GitHub Pages
  index.html
  main.js              Key generation, key agreement, UI
  password.js          SHA-256 and suggested-password derivation
  mnemonic.js          Mnemonic encode/decode
  mn_words.js          1,633-word mnemonic list
  noble-curves.js      Local @noble/curves X25519 bundle
  styles.css
  awesomplete.min.js   Autocomplete
  awesomplete.css
  favicon.svg
test/
  verify-code.js       Static checks
  word-entry.js        Browser checks
PHILOSOPHY.md
SECURITY.md
LICENSE
```

## Credits

- Mnemonic codec based on work by [Oren Tirosh](https://tothink.com/mnemonic/) (2000) and Matt Brubeck (2014)
- X25519 via [noble-curves](https://github.com/paulmillr/noble-curves) by Paul Miller
- Autocomplete via [Awesomplete](https://leaverou.github.io/awesomplete/) by Lea Verou

## License

MIT. See [LICENSE](LICENSE).
