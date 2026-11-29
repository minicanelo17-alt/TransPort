import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from "node:crypto";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

// Versioned envelopes, domain separation, independent encryption and lookup keys.
// A missing or invalid key in production (APP_URL set) never falls back to plaintext.
export const ENVELOPE = "tp:v1:";

type KeyName = "TRANSPACE_DATA_KEY" | "TRANSPACE_INDEX_KEY";
type LocalKeyring = {
  TRANSPACE_DATA_KEY: string;
  TRANSPACE_INDEX_KEY: string;
  PLATFORM_ADMIN_KEY: string;
};

let cachedKeyring: LocalKeyring | null = null;

function loadLocalKeyring(): LocalKeyring {
  if (cachedKeyring) return cachedKeyring;
  const file = path.join(process.cwd(), ".transpace-keyring.json");
  if (existsSync(file)) {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<LocalKeyring>;
    if (
      parsed.TRANSPACE_DATA_KEY &&
      /^[0-9a-f]{64}$/i.test(parsed.TRANSPACE_DATA_KEY) &&
      parsed.TRANSPACE_INDEX_KEY &&
      /^[0-9a-f]{64}$/i.test(parsed.TRANSPACE_INDEX_KEY) &&
      parsed.PLATFORM_ADMIN_KEY &&
      parsed.PLATFORM_ADMIN_KEY.length >= 32
    ) {
      cachedKeyring = parsed as LocalKeyring;
      return cachedKeyring;
    }
  }
  const created: LocalKeyring = {
    TRANSPACE_DATA_KEY: randomBytes(32).toString("hex"),
    TRANSPACE_INDEX_KEY: randomBytes(32).toString("hex"),
    PLATFORM_ADMIN_KEY: randomBytes(32).toString("hex"),
  };
  writeFileSync(file, JSON.stringify(created, null, 2) + "\n", { mode: 0o600 });
  try {
    chmodSync(file, 0o600);
  } catch {
    // Ignore chmod restrictions on virtual filesystems
  }
  cachedKeyring = created;
  return created;
}

function serverKey(name: KeyName): Buffer {
  const envValue = process.env[name];
  if (envValue) {
    if (!/^[0-9a-f]{64}$/i.test(envValue)) {
      throw new Error("Private storage key is malformed");
    }
    return Buffer.from(envValue, "hex");
  }
  if (process.env.APP_URL) {
    throw new Error("Private storage key is not configured");
  }
  return Buffer.from(loadLocalKeyring()[name], "hex");
}

export function ownerAdminSecret(): string | null {
  if (process.env.PLATFORM_ADMIN_KEY) {
    return process.env.PLATFORM_ADMIN_KEY.length >= 32
      ? process.env.PLATFORM_ADMIN_KEY
      : null;
  }
  if (process.env.APP_URL) return null;
  return loadLocalKeyring().PLATFORM_ADMIN_KEY;
}

export function sealPrivate(value: string, purpose: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(
    "aes-256-gcm",
    serverKey("TRANSPACE_DATA_KEY"),
    iv,
    { authTagLength: 16 },
  );
  cipher.setAAD(Buffer.from(`TransPace/v1/${purpose}`, "utf8"));
  const encrypted = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);
  return (
    ENVELOPE +
    [iv, cipher.getAuthTag(), encrypted]
      .map((v) => v.toString("base64url"))
      .join(".")
  );
}

export function openPrivate(value: string, purpose: string): string {
  if (!value.startsWith(ENVELOPE)) {
    throw new Error("Private storage migration required");
  }
  const parts = value.slice(ENVELOPE.length).split(".");
  if (parts.length !== 3) throw new Error("Invalid private record");
  const [iv, tag, content] = parts.map((x) => Buffer.from(x, "base64url"));
  if (iv.length !== 12 || tag.length !== 16) {
    throw new Error("Invalid private record");
  }
  const cipher = createDecipheriv(
    "aes-256-gcm",
    serverKey("TRANSPACE_DATA_KEY"),
    iv,
    { authTagLength: 16 },
  );
  cipher.setAAD(Buffer.from(`TransPace/v1/${purpose}`, "utf8"));
  cipher.setAuthTag(tag);
  return Buffer.concat([cipher.update(content), cipher.final()]).toString(
    "utf8",
  );
}

export function privateIndex(purpose: string, value: string): string {
  return createHmac("sha256", serverKey("TRANSPACE_INDEX_KEY"))
    .update(`${purpose}\0${value}`)
    .digest("hex");
}

export const emailIndex = (value: string) =>
  privateIndex("account-email", value.trim().toLowerCase());
