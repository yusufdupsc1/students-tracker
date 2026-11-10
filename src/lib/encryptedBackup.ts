/**
 * Encrypted backup/restore using WebCrypto API.
 * Format: AES-256-GCM with PBKDF2 key derivation.
 */

import { APP_VERSION } from "./factoryReset";

export interface EncryptedBackupMetadata {
  schoolName?: string | undefined;
  studentCount?: number | undefined;
  classCount?: number | undefined;
}

export interface PasswordStrength {
  score: number;
  max: number;
  feedback: string[];
}

export function validatePasswordStrength(password: string): PasswordStrength {
  const feedback: string[] = [];
  let score = 0;
  if (password.length >= 8) {
    score += 1;
  } else {
    feedback.push("পাসওয়ার্ড কমপক্ষে ৮ অক্ষর লাগবে");
  }
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) {
    score += 1;
  } else {
    feedback.push("বড় এবং ছোট অক্ষর উভয়ই ব্যবহার করুন");
  }
  if (/\d/.test(password)) {
    score += 1;
  } else {
    feedback.push("একটি সংখ্যা যোগ করুন");
  }
  if (/[^a-zA-Z0-9]/.test(password)) {
    score += 1;
  } else {
    feedback.push("একটি প্রতীক (!@#$&*) যোগ করুন");
  }
  return { score, max: 4, feedback };
}

export interface EncryptedBackup {
  formatVersion?: number | undefined;
  appVersion?: string | undefined;
  createdAt?: string | undefined;
  metadata?: EncryptedBackupMetadata | undefined;
  iv: string;
  salt: string;
  ciphertext: string;
}

async function deriveKey(
  password: string,
  salt: Uint8Array,
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt as unknown as BufferSource,
      iterations: 100000,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encryptBackup(
  json: string,
  password: string,
  metadata?: EncryptedBackupMetadata,
): Promise<EncryptedBackup> {
  if (!password || !password.trim()) {
    throw new Error("পাসওয়ার্ড আবশ্যক (Password is required)");
  }
  const enc = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    enc.encode(json),
  );
  return {
    formatVersion: 2,
    appVersion: APP_VERSION,
    createdAt: new Date().toISOString(),
    metadata,
    iv: bufferToBase64(iv),
    salt: bufferToBase64(salt),
    ciphertext: bufferToBase64(new Uint8Array(ciphertext)),
  };
}

export async function decryptBackup(
  data: EncryptedBackup,
  password: string,
): Promise<string> {
  if (
    !data ||
    typeof data !== "object" ||
    !data.iv ||
    !data.salt ||
    !data.ciphertext
  ) {
    throw new Error(
      "ব্যাকআপ ফাইলের গঠন সঠিক নয় (Invalid encrypted backup format)",
    );
  }
  if (!password) {
    throw new Error("পাসওয়ার্ড দিন (Password is required)");
  }

  try {
    const iv = base64ToBuffer(data.iv);
    const salt = base64ToBuffer(data.salt);
    const key = await deriveKey(password, salt);
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as unknown as BufferSource },
      key,
      base64ToBuffer(data.ciphertext) as unknown as BufferSource,
    );
    const decoded = new TextDecoder().decode(plaintext);
    // Quick validation that decoded string is parseable JSON
    JSON.parse(decoded);
    return decoded;
  } catch (err) {
    // Distinguish format errors from password/integrity failures
    if (err instanceof SyntaxError) {
      throw new Error(
        "ডিক্রিপ্ট করা ডেটা সঠিক JSON নয় (Corrupted decrypted payload)",
      );
    }
    throw new Error(
      "ভুল পাসওয়ার্ড অথবা ফাইলটি ক্ষতিগ্রস্ত (Incorrect password or corrupted file)",
    );
  }
}

function bufferToBase64(buf: Uint8Array): string {
  // Chunked conversion: spreading a large Uint8Array into fromCharCode
  // blows the call stack (RangeError) on real-world backup sizes.
  let binary = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < buf.length; i += CHUNK) {
    binary += String.fromCharCode(...buf.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

function base64ToBuffer(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
