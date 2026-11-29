import { AsyncLocalStorage } from "node:async_hooks";
import { assertPrivateStore } from "./storage-guard";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { and, eq, gt, inArray, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  accounts,
  sessions,
  securityEvents,
  requestLimits,
} from "@/db/schema";
import { openPrivate, privateIndex, sealPrivate } from "./private-crypto";

const DAY = 86400000;
const COOKIE = "transpace_session",
  HOST_COOKIE = "__Host-transpace_session",
  OLD_COOKIE = "marshrut_session";

export const digest = (s: string) =>
  createHash("sha256").update(s).digest("hex");

export class AppError extends Error {
  constructor(
    message: string,
    public status = 400,
    public code?: string,
  ) {
    super(message);
  }
}

export function fail(message: string, status = 400, code?: string): never {
  throw new AppError(message, status, code);
}

export const str = (s: unknown, max = 300) =>
  typeof s === "string" ? s.trim().slice(0, max) : "";

export function emailField(v: unknown) {
  const e = str(v, 240).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) fail("Укажите корректный email.");
  return e;
}

export function phoneField(v: unknown) {
  const p = str(v, 35);
  if (
    !/^[+\d ()-]+$/.test(p) ||
    p.replace(/\D/g, "").length < 10 ||
    p.replace(/\D/g, "").length > 15
  ) {
    fail("Проверьте номер телефона: нужно от 10 до 15 цифр.");
  }
  return p;
}

export function required(v: unknown, label: string, max = 200) {
  const x = str(v, max);
  if (!x) fail(`Заполните поле «${label}».`);
  return x;
}

export function intField(
  v: unknown,
  min: number,
  max: number,
  label: string,
) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) {
    fail(`Проверьте поле «${label}»: значение от ${min} до ${max}.`);
  }
  return n;
}

function passwordKey(p: string, salt: string, modern = true) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(
      p,
      salt,
      64,
      {
        N: modern ? 32768 : 16384,
        r: 8,
        p: modern ? 3 : 1,
        maxmem: 64 * 1024 * 1024,
      },
      (e, key) => (e ? reject(e) : resolve(key)),
    ),
  );
}

export function passwordRule(value: unknown) {
  if (typeof value !== "string" || value.length < 12 || value.length > 200) {
    fail("Используйте пароль длиной от 12 до 200 символов.");
  }
  return value;
}

export async function hashPassword(p: string) {
  const salt = randomBytes(16).toString("hex");
  return `s2:${salt}:${(await passwordKey(p, salt)).toString("hex")}`;
}

export async function verifyPassword(p: string, stored: string | null) {
  const parts = (stored || `s2:${"0".repeat(32)}:${"0".repeat(128)}`).split(
    ":",
  );
  const modern = parts.length === 3;
  const [salt, key] = modern ? parts.slice(1) : parts;
  const hash = await passwordKey(p.slice(0, 200), salt, modern);
  const wanted = Buffer.from(key || "", "hex");
  return (
    !!stored &&
    p.length <= 200 &&
    wanted.length === hash.length &&
    timingSafeEqual(wanted, hash)
  );
}

export const safeSecret = (a: string, b: string) =>
  timingSafeEqual(Buffer.from(digest(a)), Buffer.from(digest(b)));

export type Actor = typeof accounts.$inferSelect & { sessionId: string };

export const publicAccount = (a: Actor) => ({
  id: a.id,
  name: a.name,
  email: a.email,
  role: a.role,
  hasPassword: !!a.passwordHash,
  mfaEnabled: !!a.mfaSecret,
});

export async function audit(accountId: string, event: string) {
  await db.insert(securityEvents).values({ accountId, event });
}

export function deviceName(ua: string) {
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Firefox|FxiOS/.test(ua)
      ? "Firefox"
      : /Chrome|CriOS/.test(ua)
        ? "Chrome"
        : /Safari/.test(ua)
          ? "Safari"
          : "Браузер";
  const os = /iPhone|iPad/.test(ua)
    ? "iOS"
    : /Android/.test(ua)
      ? "Android"
      : /Windows/.test(ua)
        ? "Windows"
        : /Macintosh/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "устройство";
  return `${browser} · ${os}`;
}

async function secureTransport() {
  if (process.env.APP_URL?.startsWith("https://")) return true;
  const h = await headers();
  const proto = h.get("x-forwarded-proto")?.split(",")[0].trim();
  if (proto === "https") return true;
  if (proto === "http") return false;
  const host = h.get("x-forwarded-host")?.split(",")[0].trim() || h.get("host") || "";
  return !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
}

// Track token issued during the current request lifecycle so response headers/JSON
// always emit the newly rotated session token instead of a stale incoming cookie.
type RequestAuthStore = {
  hintedEnvelope?: string | null;
  issuedRawToken?: string | null;
};

const authContext = new AsyncLocalStorage<RequestAuthStore>();

export function runWithAuthContext<T>(
  hintedEnvelope: string | null | undefined,
  fn: () => Promise<T>,
): Promise<T> {
  return authContext.run({ hintedEnvelope: hintedEnvelope || null }, fn);
}

export function consumeIssuedToken(): string | null {
  const store = authContext.getStore();
  if (store?.issuedRawToken) {
    const t = store.issuedRawToken;
    store.issuedRawToken = null;
    return t;
  }
  return null;
}

export function setRequestSessionHint(sealed: string | null | undefined) {
  const store = authContext.getStore();
  if (store) {
    store.hintedEnvelope = sealed && typeof sealed === "string" ? sealed : null;
  }
}

async function collectCandidateTokens(): Promise<
  { name: string; value: string }[]
> {
  const list: { name: string; value: string }[] = [];
  const h = await headers();

  // In preview/iframe mode, prefer the explicit encrypted preview session envelope first
  // (isolated per request via AsyncLocalStorage) so concurrent requests never collide.
  if (!process.env.APP_URL) {
    const hinted = authContext.getStore()?.hintedEnvelope || null;
    for (const sealed of [hinted, h.get("x-transpace-preview-session")]) {
      if (!sealed) continue;
      try {
        const opened = openPrivate(sealed, "preview-session");
        if (
          /^[\da-f]{64}$/.test(opened) &&
          !list.some((x) => x.value === opened)
        ) {
          list.push({ name: "preview", value: opened });
        }
      } catch {
        // Ignore malformed envelope
      }
    }
  }

  const jar = await cookies();
  const secure = await secureTransport();
  const cookieNames = process.env.APP_URL
    ? [secure ? HOST_COOKIE : COOKIE, OLD_COOKIE]
    : [HOST_COOKIE, COOKIE, OLD_COOKIE];

  for (const name of cookieNames) {
    const v = jar.get(name)?.value;
    if (v && /^[\da-f]{64}$/.test(v) && !list.some((x) => x.value === v)) {
      list.push({ name, value: v });
    }
  }
  return list;
}

async function sessionCookie(): Promise<{ name: string; value: string } | null> {
  const candidates = await collectCandidateTokens();
  if (!candidates.length) return null;
  if (candidates.length === 1) return candidates[0];

  // If multiple tokens exist (e.g. stale iframe cookie + fresh preview header), pick the live DB session
  for (const cand of candidates) {
    const [alive] = await db
      .select({ id: sessions.id })
      .from(sessions)
      .where(
        and(
          eq(sessions.token, digest(cand.value)),
          gt(sessions.expiresAt, new Date()),
        ),
      )
      .limit(1);
    if (alive) return cand;
  }
  return candidates[0];
}

export async function csrfToken(explicitRawToken?: string | null) {
  const raw = explicitRawToken || (await sessionCookie())?.value;
  return raw ? privateIndex("session-csrf", raw) : null;
}

export async function previewSessionEnvelope(explicitRawToken?: string | null) {
  if (process.env.APP_URL) return null;
  const raw = explicitRawToken || (await sessionCookie())?.value;
  return raw ? sealPrivate(raw, "preview-session") : null;
}

export async function validateCsrf(value: string | null) {
  if (!value || value.length !== 64) {
    fail(
      "Сеанс изменился. Обновите страницу и повторите действие.",
      403,
      "SESSION_CHANGED",
    );
  }
  const candidates = await collectCandidateTokens();
  const matched = candidates.some((c) =>
    safeSecret(value, privateIndex("session-csrf", c.value)),
  );
  if (!matched) {
    fail(
      "Сеанс изменился. Обновите страницу и повторите действие.",
      403,
      "SESSION_CHANGED",
    );
  }
}

export async function startSession(
  id: string,
  options: {
    owner?: boolean;
    invalidateOthers?: boolean;
    until?: Date;
    expectedHash?: string | null;
    expectedMfa?: boolean;
  } = {},
) {
  const jar = await cookies(),
    h = await headers(),
    secure = await secureTransport();
  const token = randomBytes(32).toString("hex"),
    expiresAt =
      options.until ||
      new Date(Date.now() + (options.owner ? 4 * 3600000 : 30 * DAY));
  const previous = [HOST_COOKIE, COOKIE, OLD_COOKIE]
    .map((n) => jar.get(n)?.value)
    .filter((s): s is string => !!s);
  if (!process.env.APP_URL) {
    const sealed = h.get("x-transpace-preview-session");
    if (sealed) {
      try {
        const opened = openPrivate(sealed, "preview-session");
        if (/^[\da-f]{64}$/.test(opened)) previous.push(opened);
      } catch {
        // Ignore invalid envelope
      }
    }
  }
  const previousHashes = [...new Set(previous.map(digest))];

  const s = await db.transaction(async (tx) => {
    const [current] = await tx
      .select({ hash: accounts.passwordHash, mfa: accounts.mfaSecret })
      .from(accounts)
      .where(eq(accounts.id, id))
      .for("update")
      .limit(1);
    if (
      !current ||
      (options.expectedHash !== undefined &&
        current.hash !== options.expectedHash) ||
      (options.expectedMfa !== undefined &&
        !!current.mfa !== options.expectedMfa)
    ) {
      fail("Параметры входа изменились. Войдите ещё раз.", 401);
    }
    if (options.invalidateOthers) {
      await tx.delete(sessions).where(eq(sessions.accountId, id));
    }
    if (previousHashes.length) {
      await tx.delete(sessions).where(inArray(sessions.token, previousHashes));
    }
    const [created] = await tx
      .insert(sessions)
      .values({
        token: digest(token),
        accountId: id,
        expiresAt,
        device: deviceName(h.get("user-agent") || ""),
        ownerAccess: !!options.owner,
      })
      .returning({ id: sessions.id });
    return created;
  });

  for (const n of [HOST_COOKIE, COOKIE, OLD_COOKIE]) {
    if (jar.has(n)) jar.delete(n);
  }

  const productionDomain = Boolean(process.env.APP_URL);
  const cookieName = productionDomain && secure ? HOST_COOKIE : COOKIE;
  jar.set(cookieName, token, {
    httpOnly: true,
    secure,
    sameSite: !productionDomain && secure ? "none" : "lax",
    ...(secure && !productionDomain ? { partitioned: true } : {}),
    path: "/",
    expires: expiresAt,
  });
  const store = authContext.getStore();
  if (store) store.issuedRawToken = token;
  return s.id;
}

export async function currentActor(create = true): Promise<Actor | null> {
  await assertPrivateStore();
  const cookie = await sessionCookie();
  if (cookie) {
    const [row] = await db
      .select({ a: accounts, s: sessions })
      .from(sessions)
      .innerJoin(accounts, eq(accounts.id, sessions.accountId))
      .where(
        and(
          eq(sessions.token, digest(cookie.value)),
          gt(sessions.expiresAt, new Date()),
        ),
      )
      .limit(1);
    if (row) {
      const idle = row.a.passwordHash ? 7 * DAY : 30 * DAY;
      if (row.s.lastSeenAt.getTime() + idle > Date.now()) {
        let sessionId = row.s.id;
        if (cookie.name === OLD_COOKIE) {
          sessionId = await startSession(row.a.id, { until: row.s.expiresAt });
        } else if (Date.now() - row.s.lastSeenAt.getTime() > 5 * 60000) {
          await db
            .update(sessions)
            .set({ lastSeenAt: new Date() })
            .where(eq(sessions.id, row.s.id));
        }
        return {
          ...row.a,
          role: row.s.ownerAccess
            ? "admin"
            : row.a.role === "admin"
              ? row.a.passwordHash
                ? "passenger"
                : "guest"
              : row.a.role,
          sessionId,
        };
      }
      await db.delete(sessions).where(eq(sessions.id, row.s.id));
    }
  }
  if (!create) return null;
  await rateLimit(`guest:${await networkScope()}`, 180, 600000);
  const [a] = await db
    .insert(accounts)
    .values({ name: "Пассажир", role: "guest" })
    .returning();
  return { ...a, sessionId: await startSession(a.id) };
}

export async function logout() {
  const jar = await cookies();
  const c = await sessionCookie();
  if (c) await db.delete(sessions).where(eq(sessions.token, digest(c.value)));
  for (const n of [HOST_COOKIE, COOKIE, OLD_COOKIE]) {
    if (jar.has(n)) jar.delete(n);
  }
}

export async function networkScope() {
  const h = await headers();
  return process.env.TRUST_PROXY === "true"
    ? (
        h.get("x-real-ip") ||
        h.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
        "gateway"
      ).slice(0, 70)
    : "gateway";
}

export async function rateLimit(
  scope: string,
  max = 100,
  windowMs = 60000,
) {
  const key = privateIndex("throttle", scope),
    now = new Date(),
    expiresAt = new Date(now.getTime() + windowMs);
  const [hit] = await db
    .insert(requestLimits)
    .values({ key, hits: 1, expiresAt })
    .onConflictDoUpdate({
      target: requestLimits.key,
      set: {
        hits: sql`case when ${requestLimits.expiresAt} <= ${now.toISOString()}::timestamp then 1 else ${requestLimits.hits} + 1 end`,
        expiresAt: sql`case when ${requestLimits.expiresAt} <= ${now.toISOString()}::timestamp then ${expiresAt.toISOString()}::timestamp else ${requestLimits.expiresAt} end`,
      },
    })
    .returning({ n: requestLimits.hits });
  if (hit.n > max) {
    fail(
      "Слишком много попыток. Подождите немного и попробуйте снова.",
      429,
      "RATE_LIMITED",
    );
  }
}

export async function pruneSecurityRecords() {
  await Promise.all([
    db.delete(requestLimits).where(lt(requestLimits.expiresAt, new Date())),
    db.delete(sessions).where(lt(sessions.expiresAt, new Date())),
    db
      .delete(securityEvents)
      .where(lt(securityEvents.createdAt, new Date(Date.now() - 90 * DAY))),
  ]);
}
