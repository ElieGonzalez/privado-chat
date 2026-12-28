"use client";

export const E2EE_PREFIX = "e2ee:v1:";
const IDB_NAME = "privado-e2ee-v1";
const IDB_STORE = "identity_keys";

export interface StoredIdentityRecord {
  userId: string;
  publicJwk: JsonWebKey;
  privateJwk: JsonWebKey;
}

export interface EncryptedKeyBackup {
  version: 1;
  salt: string;
  iv: string;
  ciphertext: string;
}

export function isEncryptedContent(content: string): boolean {
  return content.startsWith(E2EE_PREFIX);
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = window.atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function openKeyDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: "userId" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadLocalIdentity(
  userId: string,
): Promise<StoredIdentityRecord | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) return null;
  const db = await openKeyDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readonly");
    const store = tx.objectStore(IDB_STORE);
    const req = store.get(userId);
    req.onsuccess = () =>
      resolve((req.result as StoredIdentityRecord | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function saveLocalIdentity(
  record: StoredIdentityRecord,
): Promise<void> {
  if (typeof window === "undefined" || !("indexedDB" in window)) return;
  const db = await openKeyDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function generateIdentityKeyPair(
  userId: string,
): Promise<StoredIdentityRecord> {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveKey"],
  );
  const [publicJwk, privateJwk] = await Promise.all([
    crypto.subtle.exportKey("jwk", pair.publicKey),
    crypto.subtle.exportKey("jwk", pair.privateKey),
  ]);
  const record: StoredIdentityRecord = { userId, publicJwk, privateJwk };
  await saveLocalIdentity(record);
  return record;
}

export async function importPrivateEcdhKey(
  jwk: JsonWebKey,
): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    ["deriveKey"],
  );
}

export async function importPublicEcdhKey(jwk: JsonWebKey): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
}

export function generateRawConversationKeyBytes(): Uint8Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(32);
  const bytes = new Uint8Array(buffer);
  crypto.getRandomValues(bytes);
  return bytes;
}

export async function importConversationAesKey(
  rawBytes: Uint8Array<ArrayBuffer>,
): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    rawBytes,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function wrapConversationKeyForMember(params: {
  rawKeyBytes: Uint8Array<ArrayBuffer>;
  senderPrivateJwk: JsonWebKey;
  senderPublicJwk: JsonWebKey;
  recipientPublicKeyStr: string;
}): Promise<{
  encrypted_key: string;
  sender_public_key: string;
  iv: string;
}> {
  const recipientJwk = JSON.parse(params.recipientPublicKeyStr) as JsonWebKey;
  const [myPrivateKey, recipientPublicKey] = await Promise.all([
    importPrivateEcdhKey(params.senderPrivateJwk),
    importPublicEcdhKey(recipientJwk),
  ]);

  const sharedWrappingKey = await crypto.subtle.deriveKey(
    { name: "ECDH", public: recipientPublicKey },
    myPrivateKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"],
  );

  const ivBuffer = new ArrayBuffer(12);
  const iv = new Uint8Array(ivBuffer);
  crypto.getRandomValues(iv);

  const encryptedBuffer = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    sharedWrappingKey,
    params.rawKeyBytes,
  );

  return {
    encrypted_key: bytesToBase64(new Uint8Array(encryptedBuffer)),
    sender_public_key: JSON.stringify(params.senderPublicJwk),
    iv: bytesToBase64(iv),
  };
}

export async function unwrapConversationKey(params: {
  encrypted_key: string;
  sender_public_key: string;
  iv: string;
  myPrivateJwk: JsonWebKey;
}): Promise<CryptoKey> {
  const senderJwk = JSON.parse(params.sender_public_key) as JsonWebKey;
  const [myPrivateKey, senderPublicKey] = await Promise.all([
    importPrivateEcdhKey(params.myPrivateJwk),
    importPublicEcdhKey(senderJwk),
  ]);

  const sharedUnwrappingKey = await crypto.subtle.deriveKey(
    { name: "ECDH", public: senderPublicKey },
    myPrivateKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"],
  );

  const rawBuffer = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64ToBytes(params.iv) },
    sharedUnwrappingKey,
    base64ToBytes(params.encrypted_key),
  );

  const rawCopy = new Uint8Array(new ArrayBuffer(rawBuffer.byteLength));
  rawCopy.set(new Uint8Array(rawBuffer));
  return importConversationAesKey(rawCopy);
}

export async function encryptMessageText(
  aesKey: CryptoKey,
  plaintext: string,
): Promise<string> {
  const iv = new Uint8Array(new ArrayBuffer(12));
  crypto.getRandomValues(iv);
  const encoded = new TextEncoder().encode(plaintext);

  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    aesKey,
    encoded,
  );

  return `${E2EE_PREFIX}${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(ciphertext))}`;
}

export async function decryptMessageText(
  aesKey: CryptoKey,
  content: string,
): Promise<string> {
  if (!isEncryptedContent(content)) {
    return content;
  }

  const body = content.slice(E2EE_PREFIX.length);
  const sep = body.indexOf(":");
  if (sep === -1) return "Mensaje cifrado no legible";

  const ivB64 = body.slice(0, sep);
  const cipherB64 = body.slice(sep + 1);

  try {
    const plainBuffer = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64ToBytes(ivB64) },
      aesKey,
      base64ToBytes(cipherB64),
    );
    return new TextDecoder().decode(plainBuffer);
  } catch {
    return "No se pudo descifrar este mensaje en este dispositivo";
  }
}

async function deriveBackupKey(
  pin: string,
  salt: Uint8Array<ArrayBuffer>,
): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(pin),
    "PBKDF2",
    false,
    ["deriveKey"],
  );

  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations: 250000,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function createEncryptedIdentityBackup(
  record: StoredIdentityRecord,
  pin: string,
): Promise<EncryptedKeyBackup> {
  const salt = new Uint8Array(new ArrayBuffer(16));
  const iv = new Uint8Array(new ArrayBuffer(12));
  crypto.getRandomValues(salt);
  crypto.getRandomValues(iv);

  const wrappingKey = await deriveBackupKey(pin, salt);
  const payload = new TextEncoder().encode(
    JSON.stringify({
      publicJwk: record.publicJwk,
      privateJwk: record.privateJwk,
    }),
  );

  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    wrappingKey,
    payload,
  );

  return {
    version: 1,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
  };
}

export async function restoreEncryptedIdentityBackup(
  userId: string,
  backup: EncryptedKeyBackup,
  pin: string,
): Promise<StoredIdentityRecord> {
  const wrappingKey = await deriveBackupKey(pin, base64ToBytes(backup.salt));
  const plainBuffer = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64ToBytes(backup.iv) },
    wrappingKey,
    base64ToBytes(backup.ciphertext),
  );

  const parsed = JSON.parse(new TextDecoder().decode(plainBuffer)) as {
    publicJwk: JsonWebKey;
    privateJwk: JsonWebKey;
  };

  const record: StoredIdentityRecord = {
    userId,
    publicJwk: parsed.publicJwk,
    privateJwk: parsed.privateJwk,
  };
  await saveLocalIdentity(record);
  return record;
}
