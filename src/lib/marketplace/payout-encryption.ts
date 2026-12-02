import "server-only";

import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const KEY_LENGTH = 32;
const VERSION = 1;

export type EncryptedPayoutData = {
  version: number;
  iv: string;
  ciphertext: string;
  authTag: string;
};

function getEncryptionKey(): Buffer {
  const encodedKey = process.env.MARKETPLACE_PAYOUT_ENCRYPTION_KEY;

  if (!encodedKey) {
    throw new Error("Marketplace payout encryption is not configured.");
  }

  const key = Buffer.from(encodedKey, "base64");

  if (
    key.length !== KEY_LENGTH ||
    key.toString("base64") !== encodedKey
  ) {
    throw new Error("Marketplace payout encryption key is invalid.");
  }

  return key;
}

export function encryptPayoutData(
  payload: Record<string, unknown>,
): EncryptedPayoutData {
  if (
    !payload ||
    typeof payload !== "object" ||
    Array.isArray(payload)
  ) {
    throw new Error("Invalid payout data.");
  }

  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(
    ALGORITHM,
    getEncryptionKey(),
    iv,
    { authTagLength: AUTH_TAG_LENGTH },
  );

  const plaintext = Buffer.from(
    JSON.stringify(payload),
    "utf8",
  );

  const encrypted = Buffer.concat([
    cipher.update(plaintext),
    cipher.final(),
  ]);

  return {
    version: VERSION,
    iv: iv.toString("base64"),
    ciphertext: encrypted.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
  };
}

export function decryptPayoutData(
  encrypted: EncryptedPayoutData,
): Record<string, unknown> {
  if (
    !encrypted ||
    encrypted.version !== VERSION ||
    typeof encrypted.iv !== "string" ||
    typeof encrypted.ciphertext !== "string" ||
    typeof encrypted.authTag !== "string"
  ) {
    throw new Error("Invalid encrypted payout record.");
  }

  const iv = Buffer.from(encrypted.iv, "base64");
  const ciphertext = Buffer.from(encrypted.ciphertext, "base64");
  const authTag = Buffer.from(encrypted.authTag, "base64");

  if (
    iv.length !== IV_LENGTH ||
    authTag.length !== AUTH_TAG_LENGTH ||
    iv.toString("base64") !== encrypted.iv ||
    authTag.toString("base64") !== encrypted.authTag ||
    ciphertext.toString("base64") !== encrypted.ciphertext
  ) {
    throw new Error("Invalid encrypted payout record.");
  }

  const decipher = createDecipheriv(
    ALGORITHM,
    getEncryptionKey(),
    iv,
    { authTagLength: AUTH_TAG_LENGTH },
  );

  decipher.setAuthTag(authTag);

  const plaintext = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);

  const parsed: unknown = JSON.parse(plaintext.toString("utf8"));

  if (
    !parsed ||
    typeof parsed !== "object" ||
    Array.isArray(parsed)
  ) {
    throw new Error("Decrypted payout data is invalid.");
  }

  return parsed as Record<string, unknown>;
}
