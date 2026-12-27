# Philosophy

MnemoNiKex is a small, static page for two people who already recognize each other's voices and need a shared secret. The design choices below are the ones the current code actually follows.

## Zero server trust, zero third-party network requests

The app is static HTML, JavaScript, and CSS. Cryptography (`@noble/curves` 2.5.2 X448 and X25519) and autocomplete (Awesomplete) are bundled in `docs/`. The page uses a system font stack. It makes no CDN, font, analytics, or other third-party requests, sets no cookies, and writes nothing to browser storage.

Keys, partner words, and the derived secret stay in the page. There is no backend to trust, compromise, or subpoena.

## Cryptographic randomness only

Private keys come from the browser and operating system cryptographic RNG, `crypto.getRandomValues`. The app does not use non-cryptographic generators such as `Math.random()` for key material.

## Human-verified key exchange

X448, and the optional shorter X25519 mode, let two people publish public keys and still keep the shared secret from an eavesdropper. They do not prove who sent a public key.

Security therefore depends on verifying each other's public mnemonic words over an authenticated out-of-band channel, such as a live voice call with someone you recognize. The app asks you to confirm that voice check before it shows the secret.

Public keys carry a 1-word checksum so a mistyped or misheard word is caught before key agreement. After the exchange, both parties should still confirm a few words of the derived secret.

## Prefer stronger curves, keep a shorter option

The default mode is X448, with about 224-bit classical security and a 43-word public address. X25519 remains available when a 25-word public address is worth the lower ~128-bit classical security. 256-bit elliptic curves are being replaced in favor of 384-bit and larger curves, and post-quantum hybrids where practical.

The old Low and Demo finite-field Diffie-Hellman modes are gone. They were not suitable for real secrets.

## Simplicity and auditability

The runtime is a handful of files under `docs/`, with two bundled libraries and no build step for running the app. You can read the key-generation, checksum, HKDF, and agreement path in `docs/main.js` and `docs/password.js`, serve the folder locally, and check the current behavior with `npm test`.
