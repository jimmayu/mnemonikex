# Security

This document describes the threat model and the cryptographic behavior of the current app code. The in-app High mode label still says "256-bit"; the details below are what the code actually does.

## What MnemoNiKex protects against

- **Passive eavesdropping on the exchange channel.** An observer who hears or records the public mnemonic words still cannot compute the shared secret without one party's private key. High mode uses X25519.
- **Server-side compromise.** The app is static client-side code. It sends no keys, words, or secrets to a server, so there is no application backend to breach.
- **Unexpected script or network injection from the page itself.** `docs/index.html` includes a Content-Security-Policy meta tag that allows only same-origin scripts and styles, blocks connections, and forbids framing-related base and form targets.

## What MnemoNiKex does not protect against

- **Active man-in-the-middle attacks with voice impersonation or deepfakes.** Authentication is the live recognition of the other person's voice while they read their public words. A convincing real-time impersonation defeats that check.
- **A compromised browser, OS, or endpoint.** Malware, a malicious extension, or a compromised device can read keys and secrets from the page.
- **Clipboard snooping after copying secrets.** Copy writes the selected value to the OS clipboard. The secret stays there until something else overwrites it. Other apps and clipboard managers can read it.
- **Silent mnemonic transcription errors**, if the derived secret is not confirmed. The 1,633-word encoding has no checksum. A misheard or mistyped word that is still on the list usually decodes to a different key, and the app will still produce a secret. Both parties should confirm a few words of the resulting shared secret, or test-decrypt a message.
- **Low and Demo modes.** Those modes use finite-field Diffie-Hellman with non-safe primes (`2^192 - 2^64 - 1` and `2^128 - 159`, generator 2). They are for testing and education only. Never use them for real secrets.

## Current cryptographic details

**High mode (the only mode intended for real use)**

- X25519 key agreement. Curve25519 provides about 128-bit security. The 32-byte key size is not a 256-bit security level.
- Private keys are 32 bytes from `crypto.getRandomValues`, then clamped for X25519.
- Public keys are 32 bytes, encoded as 24 words from the 1,633-word mnemonic list.
- `x25519.getSharedSecret` returns a 32-byte shared secret. The app displays the **first 16 bytes (128 bits)** of that value, encoded as 12 mnemonic words.
- No KDF, including HKDF, is applied before the 12-word display. Changing that mnemonic derivation would be a separate protocol decision.
- The suggested 20-character password is a deterministic re-encoding of those same 16 bytes. It adds no entropy. Derivation hashes the secret with SHA-256 in counter mode and maps digest bytes onto a 70-character alphabet with rejection sampling, so the password is unbiased and does not repeat a prefix at the suffix. Twenty characters from that alphabet carry about 122 bits, which stays within the 128-bit truncated secret.

**Mnemonic encoding**

- Public keys, private keys, and shared secrets are encoded with the Tirosh/Brubeck mnemonic scheme and a 1,633-word list.
- The encoding has no checksum.

**Low and Demo modes**

- Low: 24-byte finite-field DH keys, 18 public words, first 12 bytes of the shared value shown as 9 words. The suggested password is 15 characters.
- Demo: 16-byte finite-field DH keys, 12 public words, first 8 bytes of the shared value shown as 6 words. The suggested password is 10 characters.

**Local files**

- `docs/index.html` can be opened directly as a `file://` URL in Chrome. Scripts load as classic files, and password derivation uses a local SHA-256 implementation so it does not depend on `crypto.subtle`.

## Reporting a vulnerability

Report sensitive issues through [GitHub private security advisories](https://github.com/jimmayu/mnemonikex/security/advisories/new) for this repository.

Open a [GitHub issue](https://github.com/jimmayu/mnemonikex/issues) for non-sensitive bugs.
