import { randomBytes } from "node:crypto";
import { Secret, TOTP } from "otpauth";
import QRCode from "qrcode";
import { db } from "@/db";
import { accounts, sessions, securityEvents } from "@/db/schema";
import { and, desc, eq, gt, ne } from "drizzle-orm";
import {
  audit,
  fail,
  hashPassword,
  passwordRule,
  rateLimit,
  safeSecret,
  startSession,
  str,
  verifyPassword,
  type Actor,
} from "./server-auth";
import { privateIndex } from "./private-crypto";
const otp = (secret: string, label = "TransPort") =>
  new TOTP({
    issuer: "TransPort",
    label,
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret,
  });
const recoveryKey = (id: string, code: string) =>
  privateIndex(`recovery:${id}`, code.replace(/[\s-]/g, "").toUpperCase());
export async function consumeSecondFactor(id: string, input: unknown) {
  const code = str(input, 40);
  await rateLimit(`otp:${id}`, 8, 10 * 60000);
  await db.transaction(async (tx) => {
    const [a] = await tx
      .select()
      .from(accounts)
      .where(eq(accounts.id, id))
      .for("update")
      .limit(1);
    if (!a?.mfaSecret) fail("Настройки входа изменились. Повторите вход.", 409);
    if (/^\d{6}$/.test(code)) {
      const now = Date.now(),
        auth = otp(a.mfaSecret),
        delta = auth.validate({ token: code, window: 1, timestamp: now });
      const step = auth.counter({ timestamp: now }) + (delta ?? 0);
      if (delta === null || step <= a.lastOtpStep)
        fail("Код недействителен или уже использован. Введите новый код.", 401);
      await tx
        .update(accounts)
        .set({ lastOtpStep: step })
        .where(eq(accounts.id, id));
    } else {
      const hash = recoveryKey(id, code);
      if (!a.recoveryHashes.some((v) => safeSecret(v, hash)))
        fail("Неверный код подтверждения.", 401);
      await tx
        .update(accounts)
        .set({ recoveryHashes: a.recoveryHashes.filter((v) => v !== hash) })
        .where(eq(accounts.id, id));
      await tx
        .insert(securityEvents)
        .values({ accountId: id, event: "recovery_used" });
    }
  });
}
export async function securityOverview(a: Actor) {
  const [devices, events] = await Promise.all([
    db
      .select({
        id: sessions.id,
        device: sessions.device,
        createdAt: sessions.createdAt,
        lastSeenAt: sessions.lastSeenAt,
        expiresAt: sessions.expiresAt,
      })
      .from(sessions)
      .where(
        and(
          eq(sessions.accountId, a.id),
          gt(sessions.expiresAt, new Date()),
          gt(
            sessions.lastSeenAt,
            new Date(Date.now() - (a.passwordHash ? 7 : 30) * 86400000),
          ),
        ),
      )
      .orderBy(desc(sessions.lastSeenAt))
      .limit(100),
    db
      .select({
        id: securityEvents.id,
        event: securityEvents.event,
        at: securityEvents.createdAt,
      })
      .from(securityEvents)
      .where(
        and(
          eq(securityEvents.accountId, a.id),
          gt(securityEvents.createdAt, new Date(Date.now() - 90 * 86400000)),
        ),
      )
      .orderBy(desc(securityEvents.id))
      .limit(20),
  ]);
  return {
    registered: !!a.passwordHash,
    mfaEnabled: !!a.mfaSecret,
    remainingCodes: a.recoveryHashes.length,
    devices: devices
      .map((d) => ({ ...d, current: d.id === a.sessionId }))
      .sort((x, y) => Number(y.current) - Number(x.current)),
    events,
  };
}
export async function securityAction(a: Actor, b: Record<string, unknown>) {
  const act = String(b.action);
  if (!a.passwordHash)
    fail("Для управления защитой войдите в зарегистрированный аккаунт.", 403);
  if (act === "revokeSessions") {
    const target = str(b.sessionId, 40);
    if (
      target !== "others" &&
      (!/^[0-9a-f-]{36}$/i.test(target) || target === a.sessionId)
    )
      fail("Выберите другой сеанс.");
    const changed = await db
      .delete(sessions)
      .where(
        and(
          eq(sessions.accountId, a.id),
          ne(sessions.id, a.sessionId),
          target === "others" ? undefined : eq(sessions.id, target),
        ),
      )
      .returning({ id: sessions.id });
    if (changed.length) await audit(a.id, "sessions_revoked");
    return { count: changed.length };
  }
  await rateLimit(`security:${a.id}`, 12, 10 * 60000);
  if (act === "mfaConfirm") {
    const recovery = Array.from({ length: 8 }, () =>
      randomBytes(8).toString("hex").toUpperCase().match(/.{4}/g)!.join("-"),
    );
    await db.transaction(async (tx) => {
      const [fresh] = await tx
        .select()
        .from(accounts)
        .where(eq(accounts.id, a.id))
        .for("update")
        .limit(1);
      if (
        !fresh.pendingMfa ||
        fresh.mfaSecret ||
        !fresh.pendingMfaUntil ||
        fresh.pendingMfaUntil.getTime() < Date.now()
      )
        fail("Подключение истекло. Начните настройку заново.");
      const pending = JSON.parse(fresh.pendingMfa) as {
        secret: string;
        sessionId: string;
      };
      if (pending.sessionId !== a.sessionId)
        fail("Завершите настройку в том же сеансе.", 403);
      const auth = otp(pending.secret),
        now = Date.now(),
        code = str(b.code, 10),
        delta = /^\d{6}$/.test(code)
          ? auth.validate({ token: code, timestamp: now, window: 1 })
          : null;
      if (delta === null) fail("Проверьте шестизначный код из приложения.");
      await tx
        .update(accounts)
        .set({
          mfaSecret: pending.secret,
          pendingMfa: null,
          pendingMfaUntil: null,
          recoveryHashes: recovery.map((c) => recoveryKey(a.id, c)),
          lastOtpStep: auth.counter({ timestamp: now }) + delta,
        })
        .where(eq(accounts.id, a.id));
      await tx.delete(sessions).where(eq(sessions.accountId, a.id));
      await tx
        .insert(securityEvents)
        .values({ accountId: a.id, event: "mfa_enabled" });
    });
    await startSession(a.id, {
      expectedMfa: true,
      expectedHash: a.passwordHash,
    });
    return { recovery };
  }
  if (!(await verifyPassword(String(b.currentPassword || ""), a.passwordHash)))
    fail("Неверный текущий пароль.", 401);
  if (act === "mfaBegin") {
    if (a.mfaSecret) fail("Двухэтапный вход уже подключён.");
    const secret = new Secret({ size: 20 }).base32;
    const auth = otp(secret, a.email || "Аккаунт");
    await db
      .update(accounts)
      .set({
        pendingMfa: JSON.stringify({ secret, sessionId: a.sessionId }),
        pendingMfaUntil: new Date(Date.now() + 10 * 60000),
      })
      .where(eq(accounts.id, a.id));
    return {
      secret,
      qr: await QRCode.toDataURL(auth.toString(), {
        width: 192,
        margin: 3,
        errorCorrectionLevel: "M",
        color: { dark: "#143f31", light: "#ffffff" },
      }),
    };
  }
  if (act === "changePassword" || act === "mfaDisable") {
    const newPassword =
      act === "changePassword" ? passwordRule(b.newPassword) : null;
    if (newPassword === b.currentPassword)
      fail("Новый пароль должен отличаться от предыдущего.");
    if (a.mfaSecret) await consumeSecondFactor(a.id, b.code);
    else if (act === "mfaDisable") fail("Двухэтапный вход не подключён.");
    const passwordHash = newPassword
      ? await hashPassword(newPassword)
      : a.passwordHash;
    await db.transaction(async (tx) => {
      const updated = await tx
        .update(accounts)
        .set({
          passwordHash,
          pendingMfa: null,
          pendingMfaUntil: null,
          ...(act === "mfaDisable"
            ? { mfaSecret: null, recoveryHashes: [], lastOtpStep: 0 }
            : {}),
        })
        .where(
          and(
            eq(accounts.id, a.id),
            eq(accounts.passwordHash, a.passwordHash!),
          ),
        )
        .returning({ id: accounts.id });
      if (!updated.length) fail("Аккаунт изменился. Войдите заново.", 409);
      await tx.delete(sessions).where(eq(sessions.accountId, a.id));
      await tx
        .insert(securityEvents)
        .values({
          accountId: a.id,
          event: act === "mfaDisable" ? "mfa_disabled" : "password_changed",
        });
    });
    await startSession(a.id, { expectedHash: passwordHash });
    return { ok: true };
  }
  fail("Неизвестная настройка.", 404);
}
