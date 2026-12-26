(function () {
  "use strict";

  var STORAGE_KEY = "rayDocEncrypted_v1";
  var MAGIC = "REY-ENCRYPTED-DOC-V1";
  var ITERATIONS = 150000;
  var DOC_SECRET = "fly-thru-air::ray-rays-stuffs::doc-v1";

  var editor = document.getElementById("doc-editor");
  var statusEl = document.getElementById("doc-status");
  var saveBtn = document.getElementById("save-btn");
  var downloadBtn = document.getElementById("download-btn");
  var importBtn = document.getElementById("import-btn");
  var importInput = document.getElementById("import-input");

  var encoder = new TextEncoder();
  var decoder = new TextDecoder();
  var busy = false;

  function setStatus(text, kind) {
    statusEl.textContent = text;
    statusEl.className = "doc-status" + (kind ? " " + kind : "");
  }

  function timeString() {
    return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
  }

  function requireCrypto() {
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error("Encryption is not available in this browser.");
    }
  }

  function randomBytes(length) {
    var bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    return bytes;
  }

  function bytesToB64(bytes) {
    var chunk = 0x8000;
    var parts = [];
    for (var i = 0; i < bytes.length; i += chunk) {
      parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + chunk)));
    }
    return btoa(parts.join(""));
  }

  function b64ToBytes(text) {
    var bin = atob(text);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  async function deriveKey(salt, iterations) {
    requireCrypto();
    var baseKey = await crypto.subtle.importKey(
      "raw",
      encoder.encode(DOC_SECRET),
      "PBKDF2",
      false,
      ["deriveKey"]
    );
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: salt, iterations: iterations, hash: "SHA-256" },
      baseKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  }

  async function encryptDocument(plainText) {
    var salt = randomBytes(16);
    var iv = randomBytes(12);
    var key = await deriveKey(salt, ITERATIONS);
    var cipherBuf = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: iv },
      key,
      encoder.encode(plainText)
    );

    return [
      MAGIC,
      "kdf: PBKDF2-SHA256",
      "cipher: AES-256-GCM",
      "iterations: " + ITERATIONS,
      "salt: " + bytesToB64(salt),
      "iv: " + bytesToB64(iv),
      "ciphertext: " + bytesToB64(new Uint8Array(cipherBuf))
    ].join("\n") + "\n";
  }

  function parseEncrypted(text) {
    var lines = String(text).trim().split(/\r?\n/);
    if (lines[0] !== MAGIC) {
      throw new Error("Not an encrypted document from this site.");
    }

    var fields = {};
    for (var i = 1; i < lines.length; i++) {
      var idx = lines[i].indexOf(":");
      if (idx > 0) {
        fields[lines[i].slice(0, idx).trim()] = lines[i].slice(idx + 1).trim();
      }
    }

    if (!fields.salt || !fields.iv || !fields.ciphertext) {
      throw new Error("Encrypted document is missing fields.");
    }

    var iterations = parseInt(fields.iterations, 10);
    if (!isFinite(iterations) || iterations < 10000) iterations = ITERATIONS;
    iterations = Math.min(iterations, 1000000);

    return {
      iterations: iterations,
      salt: b64ToBytes(fields.salt),
      iv: b64ToBytes(fields.iv),
      ciphertext: b64ToBytes(fields.ciphertext)
    };
  }

  async function decryptDocument(text) {
    var data = parseEncrypted(text);
    var key = await deriveKey(data.salt, data.iterations);
    var plainBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: data.iv },
      key,
      data.ciphertext
    );
    return decoder.decode(plainBuf);
  }

  async function saveDocument() {
    if (busy) return null;
    busy = true;
    saveBtn.disabled = true;

    try {
      var encrypted = await encryptDocument(editor.value);
      try {
        localStorage.setItem(STORAGE_KEY, encrypted);
      } catch (e) {
        throw new Error("Could not store the document in this browser.");
      }
      setStatus("Saved — encrypted and stored in this browser at " + timeString() + ".", "ok");
      return encrypted;
    } catch (err) {
      setStatus((err && err.message) ? err.message : "Could not save the document.", "err");
      return null;
    } finally {
      busy = false;
      saveBtn.disabled = false;
    }
  }

  async function downloadEncrypted() {
    if (busy) return;
    var encrypted = await saveDocument();
    if (!encrypted) return;

    var blob = new Blob([encrypted], { type: "text/plain;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = "document.encrypted.txt";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
    setStatus("Encrypted backup downloaded as document.encrypted.txt.", "ok");
  }

  async function loadStoredDocument() {
    var stored = null;
    try {
      stored = localStorage.getItem(STORAGE_KEY);
    } catch (e) {}

    if (!stored) {
      setStatus("No saved document yet — start typing.");
      return;
    }

    try {
      var plain = await decryptDocument(stored);
      editor.value = plain;
      setStatus("Encrypted document loaded.", "ok");
    } catch (err) {
      setStatus("Could not decrypt the stored document. You can type and save to replace it.", "err");
    }
  }

  saveBtn.addEventListener("click", function () {
    saveDocument();
  });

  downloadBtn.addEventListener("click", function () {
    downloadEncrypted();
  });

  importBtn.addEventListener("click", function () {
    importInput.click();
  });

  editor.addEventListener("input", function () {
    setStatus("Unsaved changes.");
  });

  editor.addEventListener("keydown", function (event) {
    if ((event.ctrlKey || event.metaKey) && (event.key === "s" || event.key === "S")) {
      event.preventDefault();
      saveDocument();
    }
  });

  document.addEventListener("keydown", function (event) {
    if ((event.ctrlKey || event.metaKey) && (event.key === "s" || event.key === "S")) {
      event.preventDefault();
      saveDocument();
    }
  });

  importInput.addEventListener("change", async function () {
    var file = importInput.files && importInput.files[0];
    if (!file) return;

    setStatus("Decrypting " + file.name + "…");

    try {
      var text = await file.text();
      var plain = await decryptDocument(text);
      editor.value = plain;
      try {
        localStorage.setItem(STORAGE_KEY, text);
      } catch (e) {
        throw new Error("Decrypted, but could not store it in this browser.");
      }
      setStatus("Encrypted document imported from " + file.name + ".", "ok");
    } catch (err) {
      var message = (err && err.name === "OperationError")
        ? "Could not decrypt that file — it may be corrupted or not a document from this site."
        : ((err && err.message) ? err.message : "Could not import that file.");
      setStatus(message, "err");
    } finally {
      importInput.value = "";
    }
  });

  loadStoredDocument();
})();
