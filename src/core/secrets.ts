import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { CoreError } from "./errors";

// Encryption of an exchange key (spec, section 10). AES-256-GCM, a random IV of 12 bytes for each call,
// a tag of 16 bytes. The additional authenticated data binds the value to its user, connection, and field,
// so that a value copied to a different record does not decrypt.

export type KeyRing = { current: number; keys: Map<number, Buffer> };
export type Bind = { userId: string; connectionId: string; field: "key" | "secret" };

const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;

// The error messages hold no part of a value or of a key.
const cannotDecrypt = () => new CoreError("INTERNAL", "An encrypted value could not be decrypted.");

// "<version>:<base64 of 32 bytes>", with a comma between the keys. The current key is the highest version.
export function parseKeyRing(text: string): KeyRing {
  const keys = new Map<number, Buffer>();
  for (const part of text.split(",")) {
    const match = /^(\d+):(.+)$/.exec(part.trim());
    const key = match ? Buffer.from(match[2], "base64") : null;
    if (!match || !key || key.length !== KEY_BYTES || Number(match[1]) < 1 || keys.has(Number(match[1])))
      throw new CoreError("INTERNAL", "ENCRYPTION_KEYS is not valid.");
    keys.set(Number(match[1]), key);
  }
  return { current: Math.max(...keys.keys()), keys };
}

const aad = (bind: Bind) => Buffer.from(`${bind.userId}:${bind.connectionId}:${bind.field}`, "utf8");

// "v<version>.<iv>.<tag>.<ciphertext>", each part in base64url.
export function encryptSecret(ring: KeyRing, plain: string, bind: Bind): string {
  const key = ring.keys.get(ring.current);
  if (!key) throw new CoreError("INTERNAL", "The current encryption key is absent.");
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(aad(bind));
  const ciphertext = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [`v${ring.current}`, iv, cipher.getAuthTag(), ciphertext]
    .map((p) => (typeof p === "string" ? p : p.toString("base64url")))
    .join(".");
}

export function keyVersionOf(value: string): number {
  const match = /^v(\d+)\./.exec(value);
  if (!match) throw cannotDecrypt();
  return Number(match[1]);
}

export function decryptSecret(ring: KeyRing, value: string, bind: Bind): string {
  const parts = value.split(".");
  if (parts.length !== 4) throw cannotDecrypt();
  const key = ring.keys.get(keyVersionOf(value));
  const iv = Buffer.from(parts[1], "base64url");
  const tag = Buffer.from(parts[2], "base64url");
  if (!key || iv.length !== IV_BYTES || tag.length !== TAG_BYTES) throw cannotDecrypt();
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_BYTES });
    decipher.setAAD(aad(bind));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(Buffer.from(parts[3], "base64url")), decipher.final()]).toString("utf8");
  } catch {
    throw cannotDecrypt();
  }
}

// Replaces each secret with "[removed]". Use it on each text that goes to a log.
export function scrub(text: string, secrets: string[]): string {
  return secrets
    .filter((s) => s.length > 0)
    .sort((a, b) => b.length - a.length)
    .reduce((out, s) => out.split(s).join("[removed]"), text);
}
