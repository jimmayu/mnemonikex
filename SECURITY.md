# Security

This document describes the threat model and the cryptographic behavior of the current app code.

## What MnemoNiKex protects against

- **Passive eavesdropping on the exchange channel.** An observer who hears or records the public mnemonic words still cannot compute the shared secret without one party's private key. The default mode uses X448. Optional X25519 is also a standard elliptic-curve Diffie-Hellman function.
- **Mistyped or misheard public-key words.** Each public address ends with a 1-word checksum derived from the mode and the raw public-key bytes. A checksum mismatch is rejected before ECDH, with a message that one or more words appear mistyped or misheard.
- **Server-side compromise.** The app is static client-side code. It sends no keys, words, or secrets to a server, so there is no application backend to breach.
- **Unexpected script or network injection from the page itself.** `docs/index.html` includes a Content-Security-Policy meta tag that allows only same-origin scripts and styles, blocks connections, and forbids framing-related base and form targets.

## What MnemoNiKex does not protect against

- **Active man-in-the-middle attacks with voice impersonation or deepfakes.** Authentication is the live recognition of the other person's voice while they read their public words. A convincing real-time impersonation defeats that check.
- **A compromised browser, OS, or endpoint.** Malware, a malicious extension, or a compromised device can read keys and secrets from the page.
- **Clipboard snooping after copying secrets.** Copy writes the selected value to the OS clipboard. The secret stays there until something else overwrites it. Other apps and clipboard managers can read it.
- **A checksum collision.** The public-key checksum is one word from a 1,633-word list, about 10.7 bits. It catches ordinary transcription errors. It is not a cryptographic authenticator and does not replace the voice check.
- **Quantum attacks.** X448 and X25519 are classical elliptic-curve systems. They do not include a post-quantum hybrid.

## Current cryptographic details

**X448 (default)**

- RFC 7748 X448 key agreement, about 224-bit classical security.
- Private keys are 56 bytes from `crypto.getRandomValues`, then clamped for X448.
- Public keys are 56 bytes, encoded as 42 words from the 1,633-word mnemonic list, plus 1 checksum word (43 words total).
- All-zero and other small-order peer public keys are rejected.
- The 56-byte shared secret is passed through HKDF-SHA256. The displayed secret is 16 bytes derived with `info = "mnemonikex-v2-mnemonic|x448"`, encoded as 12 words.
- The suggested password is 24 characters, derived with HKDF-SHA256 `info = "mnemonikex-v2-password|x448"` and rejection sampling into a 70-character alphabet.

**X25519 (optional shorter mode)**

- RFC 7748 X25519 key agreement, about 128-bit classical security.
- Private and public keys are 32 bytes. Public keys are 24 payload words plus 1 checksum word (25 words total). Private keys are 24 words.
- The same checksum, small-order rejection, and HKDF-SHA256 construction apply, with mode string `x25519`.
- The suggested password is 20 characters.
- The app shows a notice that 256-bit elliptic curves are being replaced in favor of 384-bit and larger curves, and post-quantum hybrids where practical. X25519 is kept only as a shorter option.

**Public-key checksum**

- `SHA-256(utf8("mnemonikex-pk-v2|" + mode + "|") || publicKeyBytes)`.
- The first 4 bytes are interpreted as an unsigned 32-bit big-endian integer, reduced modulo 1,633, and mapped to that word in the mnemonic list.
- The checksum word is the last word of the public address. It is not part of the private key.

**HKDF-SHA256**

- HMAC-SHA256 and HKDF-SHA256 (`extract` then `expand`) are implemented in local JavaScript on top of the local SHA-256, so they work on `https://`, `http://`, and `file://` without `crypto.subtle`.
- Domain-separated `info` strings keep the mnemonic secret and the suggested password independent.

**Mnemonic encoding**

- Public keys, private keys, and shared secrets are encoded with the Tirosh/Brubeck mnemonic scheme and a 1,633-word list.
- Public keys add the 1-word checksum described above. Private keys and shared secrets do not use that checksum.

**Removed modes**

- The old Low and Demo finite-field Diffie-Hellman modes, including their weak parameters, warnings, and tests, have been removed.

**Curve library**

- `docs/noble-curves.js` is a local classic-script bundle of `@noble/curves` 2.5.2, exporting `x448` and `x25519` on `window.NobleCurves`.

**Local files**

- `docs/index.html` can be opened directly as a `file://` URL in Chrome. Scripts load as classic files, and hashing uses a local SHA-256 implementation so it does not depend on `crypto.subtle`.

## Reporting a vulnerability

Report sensitive issues through [GitHub private security advisories](https://github.com/jimmayu/mnemonikex/security/advisories/new) for this repository.

Open a [GitHub issue](https://github.com/jimmayu/mnemonikex/issues) for non-sensitive bugs.
