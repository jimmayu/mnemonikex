# Philosophy

MnemoNiKex is a small, static page for two people who already recognize each other's voices and need a shared secret. The design choices below are the ones the current code actually follows.

## Zero server trust, zero third-party network requests

The app is static HTML, JavaScript, and CSS. Cryptography (`@noble/curves` X25519) and autocomplete (Awesomplete) are bundled in `docs/`. The page uses a system font stack. It makes no CDN, font, analytics, or other third-party requests, sets no cookies, and writes nothing to browser storage.

Keys, partner words, and the derived secret stay in the page. There is no backend to trust, compromise, or subpoena.

## Cryptographic randomness only

Private keys come from the browser and operating system cryptographic RNG, `crypto.getRandomValues`. The app does not use non-cryptographic generators such as `Math.random()` for key material.

## Human-verified key exchange

X25519 lets two people publish public keys and still keep the shared secret from an eavesdropper. It does not prove who sent a public key.

Security therefore depends on verifying each other's public mnemonic words over an authenticated out-of-band channel, such as a live voice call with someone you recognize. The app asks you to confirm that voice check before it shows the secret. After the exchange, both parties should also confirm a few words of the derived secret, because the mnemonic encoding has no checksum.

## Simplicity and auditability

The runtime is a handful of files under `docs/`, with two bundled libraries and no build step. You can read the key-generation and agreement path in `docs/main.js`, serve the folder locally, and check the current behavior with `npm test`.
