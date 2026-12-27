// Classic script: works over https://, http://, and file://.
(function () {
const NobleCurves = globalThis.NobleCurves;

const MODES = {
  x448: { keySizeBytes: 56, payloadWordCount: 42, publicWordCount: 43, privateWordCount: 42 },
  x25519: { keySizeBytes: 32, payloadWordCount: 24, publicWordCount: 25, privateWordCount: 24 }
};

function curveFor(modeName) {
  if (!NobleCurves) throw new Error("curve library not loaded");
  return modeName === "x25519" ? NobleCurves.x25519 : NobleCurves.x448;
}

function getMnemonicFormat(wordCount) {
  return Array.from({ length: wordCount }, () => "x").join(" ");
}

function sharedSecretWordCount() {
  return 12;
}

window.onerror = function(msg, url, line) {
    console.error("Global error:", msg, "at line", line);
    alert("Oops! Something went wrong. Try refreshing the page or starting over.");
};

function textForCopy(id) {
    if (id === "privateKeyMnemonic") return privateKeyText;
    const field = document.getElementById(id);
    return field ? field.value : "";
}

function copyWithExecCommand(text) {
    const helper = document.createElement("textarea");
    helper.value = text;
    helper.setAttribute("readonly", "");
    helper.className = "clipboard-helper";
    document.body.appendChild(helper);
    helper.select();
    let copied = false;
    try {
        copied = document.execCommand("copy");
    } catch (err) {
        copied = false;
    }
    helper.remove();
    return copied;
}

async function copyToClipboard(id) {
    const button = document.querySelector(`.copy-btn[data-target="${id}"]`);
    const text = textForCopy(id);
    const originalText = button ? button.textContent : "";
    if (!text) {
        if (button) {
            button.textContent = "Nothing to copy";
            setTimeout(() => { button.textContent = originalText; }, 2000);
        }
        return;
    }
    let copied = false;
    try {
        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(text);
            copied = true;
        }
    } catch (err) {
        copied = false;
    }
    if (!copied) copied = copyWithExecCommand(text);
    if (button) {
        button.textContent = copied ? "Copied!" : "Copy failed";
        setTimeout(() => { button.textContent = originalText; }, 2000);
    }
}

let awesompletes = [];
let validWords = new Set();

function partnerInputs() {
    return Array.from(document.querySelectorAll("#partnerKeyInputs .word-input"));
}

function isValidWord(value) {
    return validWords.has(value.trim().toLowerCase());
}

function updateWordCount() {
    const valid = partnerInputs().filter(input => isValidWord(input.value)).length;
    document.getElementById("wordCount").textContent = `${valid} valid / ${wordCount}`;
}

function markIfInvalid(input) {
    const value = input.value.trim();
    const invalid = value.length > 0 && !isValidWord(value);
    input.classList.toggle("word-invalid", invalid);
    input.setAttribute("aria-invalid", invalid ? "true" : "false");
}

function focusPartnerInput(input) {
    const inputs = partnerInputs();
    const next = inputs[inputs.indexOf(input) + 1];
    if (next) next.focus();
}

function placeWord(input, word) {
    if (word.length > input.maxLength) input.maxLength = word.length;
    input.value = word;
}

// Replace only the "(N words)" text so the tooltip and Copy button stay put.
function setHeadingWordCount(id, count) {
    const heading = document.getElementById(id);
    const node = heading && heading.firstChild;
    if (node && node.nodeType === Node.TEXT_NODE) {
        node.nodeValue = node.nodeValue.replace(/\(\d+ words\)/, `(${count} words)`);
    }
}

function updateInputFields() {
    awesompletes.forEach(widget => widget.destroy());
    awesompletes = [];

    const wordList = mn_words.slice(1);
    validWords = new Set(wordList);

    const inputContainer = document.getElementById("partnerKeyInputs");
    inputContainer.innerHTML = "";
    for (let i = 0; i < wordCount; i++) {
        const pair = document.createElement("div");
        pair.className = "word-pair";
        const isChecksum = i === wordCount - 1;
        if (isChecksum) pair.classList.add("word-pair-checksum");

        const label = document.createElement("label");
        label.textContent = isChecksum ? `${i + 1} ✓` : `${i + 1}:`;
        label.className = "word-num";
        label.htmlFor = `partner-word-${i + 1}`;
        if (isChecksum) label.title = "Checksum word";

        const input = document.createElement("input");
        input.type = "text";
        input.id = `partner-word-${i + 1}`;
        input.className = isChecksum ? "word-input word-checksum" : "word-input";
        input.maxLength = 7;
        input.setAttribute("aria-label", isChecksum ? `Word ${i + 1}, checksum` : `Word ${i + 1}`);
        input.setAttribute("spellcheck", "false");
        input.setAttribute("autocapitalize", "none");
        input.setAttribute("autocorrect", "off");
        input.setAttribute("autocomplete", "off");
        input.setAttribute("enterkeyhint", isChecksum ? "done" : "next");
        if (isChecksum) input.placeholder = "checksum";

        input.addEventListener("input", () => {
            input.classList.remove("word-invalid");
            input.setAttribute("aria-invalid", "false");
            updateWordCount();
        });
        input.addEventListener("blur", () => {
            markIfInvalid(input);
            updateWordCount();
        });
        input.addEventListener("keydown", (event) => {
            if (event.key !== "Enter" && event.key !== "Tab") return;
            if (event.key === "Tab" && event.shiftKey) return;
            const openMenu = input.parentElement.querySelector("ul:not([hidden])");
            const selected = openMenu && openMenu.querySelector('li[aria-selected="true"]');
            if (selected) {
                if (event.key === "Tab") {
                    event.preventDefault();
                    const widget = awesompletes.find(item => item.input === input);
                    if (widget) widget.select();
                }
                return;
            }
            if (event.key === "Enter" && isValidWord(input.value)) {
                event.preventDefault();
                focusPartnerInput(input);
            }
        });
        input.addEventListener("paste", (event) => {
            const text = event.clipboardData ? event.clipboardData.getData("text") : "";
            const parts = text.trim().split(/[^A-Za-z]+/).filter(Boolean).map(word => word.toLowerCase());
            if (parts.length === 0) return;
            event.preventDefault();
            if (parts.length === 1) {
                placeWord(input, parts[0]);
                input.dispatchEvent(new Event("input", { bubbles: true }));
                return;
            }
            const inputs = partnerInputs();
            const start = inputs.indexOf(input);
            parts.forEach((word, offset) => {
                const target = inputs[start + offset];
                if (!target) return;
                placeWord(target, word);
                markIfInvalid(target);
            });
            updateWordCount();
            const next = inputs[start + parts.length] || inputs[inputs.length - 1];
            next.focus();
        });
        input.addEventListener("awesomplete-selectcomplete", () => {
            input.classList.remove("word-invalid");
            input.setAttribute("aria-invalid", "false");
            updateWordCount();
            const current = input;
            requestAnimationFrame(() => focusPartnerInput(current));
        });

        pair.appendChild(label);
        pair.appendChild(input);
        inputContainer.appendChild(pair);

        awesompletes.push(new Awesomplete(input, {
            list: wordList,
            minChars: 1,
            maxItems: 10,
            autoFirst: false,
            filter: (text, typed) => String(text).toLowerCase().startsWith(String(typed).toLowerCase()),
            sort: (a, b) => String(a).localeCompare(String(b))
        }));
    }

    setHeadingWordCount("publicKeyHeader", wordCount);
    setHeadingWordCount("privateKeyHeader", privateWordCount);
    setHeadingWordCount("partnerKeyHeader", wordCount);
    setHeadingWordCount("sharedSecretHeader", sharedSecretWordCount());
    document.querySelectorAll("[data-count='public']").forEach((el) => {
        el.textContent = String(wordCount);
    });
    document.querySelectorAll("[data-count='private']").forEach((el) => {
        el.textContent = String(privateWordCount);
    });
    document.querySelectorAll("[data-count='secret']").forEach((el) => {
        el.textContent = String(sharedSecretWordCount());
    });
    const partnerTip = document.querySelector("#partnerKeyHeader .tooltiptext");
    if (partnerTip) {
        partnerTip.textContent = `Type the ${wordCount} words your buddy reads to you. The last word is a checksum.`;
    }
    updateWordCount();
}

let keySizeBytes = 56;
let payloadWordCount = 42;
let wordCount = 43;
let privateWordCount = 42;
let mode = "x448";
let privateKey;
let privateKeyText = "";
let privateKeyHidden = true;

function renderPrivateKey() {
    const field = document.getElementById("privateKeyMnemonic");
    const button = document.getElementById("togglePrivateKey");
    const hasKey = privateKeyText.length > 0;
    if (privateKeyHidden || !hasKey) {
        field.value = "";
        field.placeholder = hasKey ? "Hidden. Show reveals it on this screen." : "";
    } else {
        field.value = privateKeyText;
        field.placeholder = "";
    }
    button.disabled = !hasKey;
    button.textContent = privateKeyHidden ? "Show" : "Hide";
    button.setAttribute("aria-pressed", privateKeyHidden ? "false" : "true");
}

function setPrivateKeyText(text) {
    privateKeyText = text;
    if (!text) privateKeyHidden = true;
    renderPrivateKey();
}

function togglePrivateKeyVisibility() {
    if (!privateKeyText) return;
    privateKeyHidden = !privateKeyHidden;
    renderPrivateKey();
}

function wipePrivateKey() {
    if (privateKey && typeof privateKey.fill === "function") privateKey.fill(0);
    privateKey = undefined;
}

function clearDerivedOutputs() {
    document.getElementById("suggestedSharedPassword").value = "";
    document.getElementById("sharedSecretMnemonic").value = "";
}

function clearGeneratedSecrets() {
    document.getElementById("publicKeyMnemonic").value = "";
    setPrivateKeyText("");
    clearDerivedOutputs();
    wipePrivateKey();
}

function showModeNotice(val) {
    const notice = document.getElementById("x25519Notice");
    if (!notice) return;
    if (val === "x25519") {
        notice.hidden = false;
        notice.textContent = "X25519 is the shorter option (25 words). 256-bit elliptic curves are being replaced in favor of 384-bit and larger curves, and post-quantum hybrids where practical. Prefer X448 unless you need the shorter public address.";
    } else {
        notice.hidden = true;
        notice.textContent = "";
    }
}

function applySecurityMode(val) {
    const next = MODES[val] ? val : "x448";
    const spec = MODES[next];
    mode = next;
    keySizeBytes = spec.keySizeBytes;
    payloadWordCount = spec.payloadWordCount;
    wordCount = spec.publicWordCount;
    privateWordCount = spec.privateWordCount;
    updateInputFields();
    showModeNotice(next);
    clearGeneratedSecrets();
}

function toggleTheme() {
    document.body.classList.toggle("light-mode");
    const button = document.querySelector(".toggle-theme");
    button.textContent = document.body.classList.contains("light-mode")
        ? "Switch to Dark Mode"
        : "Switch to Light Mode";
}

function setBusy(button, busy) {
    if (!button) return;
    button.classList.toggle("is-busy", busy);
}

function clampPrivateKey(bytes, modeName) {
    if (modeName === "x25519") {
        bytes[0] &= 248;
        bytes[31] &= 127;
        bytes[31] |= 64;
    } else {
        bytes[0] &= 252;
        bytes[55] |= 128;
    }
    return bytes;
}

function isAllZero(bytes) {
    let acc = 0;
    for (let i = 0; i < bytes.length; i++) acc |= bytes[i];
    return acc === 0;
}

function encodePublicAddress(publicKey) {
    const payload = mnemonic.encode([...publicKey], getMnemonicFormat(payloadWordCount)).trim();
    const checksum = mnemoPublicKeyChecksumWord(mode, publicKey, mn_words);
    return payload + " " + checksum;
}

function generateKeys() {
    const button = document.querySelector(".generate-keys");
    setBusy(button, true);
    clearGeneratedSecrets();

    try {
        privateKey = clampPrivateKey(crypto.getRandomValues(new Uint8Array(keySizeBytes)), mode);
        const publicKey = curveFor(mode).getPublicKey(privateKey);
        document.getElementById("publicKeyMnemonic").value = encodePublicAddress(publicKey);
        setPrivateKeyText(mnemonic.encode([...privateKey], getMnemonicFormat(privateWordCount)));
        setBusy(button, false);
    } catch (err) {
        console.error("Key generation failed");
        alert("Failed to generate keys. Try again.");
        setBusy(button, false);
    }
}

function checksumError() {
    const error = new Error("checksum");
    error.code = "checksum";
    return error;
}

function deriveSharedSecret() {
    const confirmed = confirm("Have you confirmed your friend’s voice over a call? Press OK to continue.");
    if (!confirmed) return;

    const button = document.querySelector(".derive-secret");
    setBusy(button, true);
    clearDerivedOutputs();

    try {
        if (!privateKey) {
            alert("Create your codes first!");
            setBusy(button, false);
            return;
        }

        const inputs = document.querySelectorAll("#partnerKeyInputs .word-input");
        const words = Array.from(inputs)
            .map(i => i.value.trim())
            .filter(w => w.length > 0);

        if (words.length !== wordCount) {
            alert(`Please enter all ${wordCount} words.`);
            setBusy(button, false);
            return;
        }

        const allowedWords = new Set(mn_words.slice(1));
        const invalid = words.filter(w => !allowedWords.has(w.toLowerCase()));
        if (invalid.length > 0) {
            alert(`Invalid words: ${invalid.join(", ")}`);
            setBusy(button, false);
            return;
        }

        const payloadWords = words.slice(0, payloadWordCount);
        const givenChecksum = words[words.length - 1].toLowerCase();
        const partnerKeyBytes = Uint8Array.from(mnemonic.decode(payloadWords.join(" ")));
        if (partnerKeyBytes.length !== keySizeBytes) {
            throw new Error(`Partner key must be ${keySizeBytes} bytes`);
        }

        const expectedChecksum = mnemoPublicKeyChecksumWord(mode, partnerKeyBytes, mn_words);
        if (givenChecksum !== expectedChecksum) {
            throw checksumError();
        }

        const partnerKey = new Uint8Array(partnerKeyBytes);
        if (isAllZero(partnerKey)) {
            throw new Error("invalid public key");
        }

        const sharedBytes = curveFor(mode).getSharedSecret(privateKey, partnerKey);
        if (isAllZero(sharedBytes)) {
            throw new Error("invalid public key");
        }

        const sharedSecretShort = mnemoDeriveSharedMnemonicBytes(sharedBytes, mode);
        const sharedMnemonic = mnemonic.encode([...sharedSecretShort], getMnemonicFormat(sharedSecretWordCount()));
        const password = generateSuggestedPassword(sharedBytes, mode);

        document.getElementById("sharedSecretMnemonic").value = sharedMnemonic;
        document.getElementById("suggestedSharedPassword").value = password;

        setBusy(button, false);
    } catch (err) {
        if (err && err.code === "checksum") {
            alert("One or more words appear mistyped or misheard. Check your buddy’s public address, including the last checksum word, and try again.");
        } else {
            console.error("Shared-secret derivation failed");
            alert("Invalid public key. Check the words and try again.");
        }
        setBusy(button, false);
    }
}

function initializeApp() {
    try {
        if (typeof mnemonic === "undefined") throw new Error("mnemonic.js not loaded");
        if (typeof mn_words === "undefined") throw new Error("mn_words not defined");
        if (typeof Awesomplete === "undefined") throw new Error("Awesomplete not loaded");
        if (!NobleCurves || typeof NobleCurves.x448?.getPublicKey !== "function" || typeof NobleCurves.x25519?.getPublicKey !== "function") {
            throw new Error("curve library not loaded");
        }
        if (typeof generateSuggestedPassword !== "function") throw new Error("password.js not loaded");
        if (typeof mnemoHkdfSha256 !== "function") throw new Error("HKDF helper not loaded");
        if (typeof mnemoPublicKeyChecksumWord !== "function") throw new Error("checksum helper not loaded");

        applySecurityMode("x448");

        document.querySelector(".toggle-theme").addEventListener("click", toggleTheme);
        document.querySelector(".generate-keys").addEventListener("click", generateKeys);
        document.querySelector(".derive-secret").addEventListener("click", deriveSharedSecret);
        document.getElementById("togglePrivateKey").addEventListener("click", togglePrivateKeyVisibility);
        renderPrivateKey();

        document.querySelectorAll(".copy-btn").forEach(btn => {
            btn.addEventListener("click", () => {
                const targetId = btn.getAttribute("data-target");
                if (targetId) copyToClipboard(targetId);
            });
        });

        document.getElementById("securityLevel").addEventListener("change", (e) => {
            applySecurityMode(e.target.value);
        });
    } catch (error) {
        console.error("Setup error:", error);
        alert("App failed to start: " + error.message);
    }
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeApp);
} else {
    initializeApp();
}
})();
