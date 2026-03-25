import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

type CanonicalValue =
  | null
  | boolean
  | number
  | string
  | CanonicalValue[]
  | { [key: string]: CanonicalValue };

function normalizeValue(value: unknown): CanonicalValue {
  if (value === null) return null;
  if (typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Cannot canonicalize non-finite numbers.");
    return value;
  }
  if (Array.isArray(value)) return value.map((entry) => normalizeValue(entry));
  if (typeof value === "object") {
    return Object.entries(value).reduce<Record<string, CanonicalValue>>((acc, [key, entry]) => {
      if (entry !== undefined) acc[key] = normalizeValue(entry);
      return acc;
    }, {});
  }
  throw new Error("Unsupported value type during canonicalization.");
}

function sortValue(value: CanonicalValue): CanonicalValue {
  if (Array.isArray(value)) return value.map((entry) => sortValue(entry));
  if (value && typeof value === "object") {
    return Object.keys(value)
      .sort()
      .reduce<Record<string, CanonicalValue>>((acc, key) => {
        const nextValue = value[key];
        if (nextValue !== undefined) {
          acc[key] = sortValue(nextValue);
        }
        return acc;
      }, {});
  }
  return value;
}

export function canonicalizeJson(value: unknown): string {
  return JSON.stringify(sortValue(normalizeValue(value)));
}

export function sha256(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

export function createPlanHash(plan: unknown): string {
  return `sha256:${sha256(canonicalizeJson(plan))}`;
}

function resolveKey(masterKey: string): Buffer {
  const decoded = Buffer.from(masterKey, "base64");
  if (decoded.length !== 32) {
    throw new Error("ENCRYPTION_MASTER_KEY must decode to 32 bytes.");
  }
  return decoded;
}

export interface EncryptedValue {
  keyVersion: string;
  iv: string;
  authTag: string;
  ciphertext: string;
}

export function encryptString(value: string, masterKey: string, keyVersion = "v1"): EncryptedValue {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", resolveKey(masterKey), iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return {
    keyVersion,
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
    ciphertext: ciphertext.toString("base64"),
  };
}

export function decryptString(value: EncryptedValue, masterKey: string): string {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    resolveKey(masterKey),
    Buffer.from(value.iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(value.authTag, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(value.ciphertext, "base64")),
    decipher.final(),
  ]);
  return plaintext.toString("utf8");
}

export function encryptJson(
  value: Record<string, unknown>,
  masterKey: string,
  keyVersion = "v1",
): EncryptedValue {
  return encryptString(JSON.stringify(value), masterKey, keyVersion);
}

export function decryptJson(value: EncryptedValue, masterKey: string): Record<string, unknown> {
  return JSON.parse(decryptString(value, masterKey)) as Record<string, unknown>;
}
