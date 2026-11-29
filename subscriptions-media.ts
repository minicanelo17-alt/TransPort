import sharp from "sharp";
import { and, desc, eq, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { ensureDatabaseSchema } from "@/db/bootstrap";
import {
  carriers,
  carrierMedia,
  carrierSubscriptions,
  platformSettings,
} from "@/db/schema";
import {
  audit,
  fail,
  intField,
  rateLimit,
  required,
  str,
  type Actor,
} from "./server-auth";
import {
  DEFAULT_HERO_TAGLINE,
  SUBSCRIPTION_PRICE,
  money,
  type BillingRequisites,
  type CarrierSubscription,
} from "./types";

const SETTINGS_ID = "default";
const DAY_MS = 86400000;

export function subscriptionAmountForMonths(
  months: number,
  monthlyPrice = SUBSCRIPTION_PRICE,
) {
  if (months === 1) return monthlyPrice;
  if (months === 3) return monthlyPrice * 3;
  if (months === 12) return monthlyPrice * 11; // 1 месяц в подарок при годовой оплате
  fail("Выберите период подписки: 1, 3 или 12 месяцев.");
}

export async function getBillingSettings(): Promise<BillingRequisites> {
  await ensureDatabaseSchema();
  const [row] = await db
    .select()
    .from(platformSettings)
    .where(eq(platformSettings.id, SETTINGS_ID))
    .limit(1);

  const onlinePaymentReady = Boolean(
    process.env.YOOKASSA_SHOP_ID && process.env.YOOKASSA_SECRET_KEY,
  );

  if (!row) {
    return {
      recipientName: "ИП / ООО Владелец площадки TransPort",
      inn: "7800000000",
      kpp: "",
      bankName: "АО «ТБанк» / ПАО Сбербанк",
      bik: "044525974",
      settlementAccount: "40802810000000000000",
      correspondentAccount: "30101810145250000974",
      subscriptionPrice: SUBSCRIPTION_PRICE,
      heroTagline: DEFAULT_HERO_TAGLINE,
      onlinePaymentReady,
    };
  }

  return {
    recipientName: row.recipientName,
    inn: row.inn,
    kpp: row.kpp,
    bankName: row.bankName,
    bik: row.bik,
    settlementAccount: row.settlementAccount,
    correspondentAccount: row.correspondentAccount,
    subscriptionPrice: row.subscriptionPrice || SUBSCRIPTION_PRICE,
    heroTagline: row.heroTagline ?? DEFAULT_HERO_TAGLINE,
    onlinePaymentReady,
  };
}

export async function saveHeroTagline(
  a: Actor,
  b: Record<string, unknown>,
) {
  if (a.role !== "admin") fail("Требуется доступ владельца площадки.", 403);
  const heroTagline = str(b.heroTagline, 140);
  const current = await getBillingSettings();

  await db
    .insert(platformSettings)
    .values({
      id: SETTINGS_ID,
      recipientName: current.recipientName,
      inn: current.inn,
      kpp: current.kpp,
      bankName: current.bankName,
      bik: current.bik,
      settlementAccount: current.settlementAccount,
      correspondentAccount: current.correspondentAccount,
      subscriptionPrice: current.subscriptionPrice,
      heroTagline,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: platformSettings.id,
      set: {
        heroTagline,
        updatedAt: new Date(),
      },
    });

  await audit(a.id, "hero_tagline_updated");
  return { ok: true, heroTagline };
}

export async function saveBillingSettings(
  a: Actor,
  b: Record<string, unknown>,
) {
  if (a.role !== "admin") fail("Требуется доступ владельца площадки.", 403);
  const recipientName = required(
    b.recipientName,
    "Получатель платежа (ИП / ООО)",
    180,
  );
  const inn = required(b.inn, "ИНН получателя", 12);
  if (!/^\d{10}(\d{2})?$/.test(inn)) {
    fail("ИНН получателя должен содержать 10 или 12 цифр.");
  }
  const kpp = str(b.kpp, 9);
  if (kpp && !/^\d{9}$/.test(kpp)) {
    fail("КПП должен содержать 9 цифр (для ИП оставьте поле пустым).");
  }
  const bankName = required(b.bankName, "Наименование банка", 160);
  const bik = required(b.bik, "БИК банка", 9);
  if (!/^\d{9}$/.test(bik)) fail("БИК банка должен содержать 9 цифр.");
  const settlementAccount = required(
    b.settlementAccount,
    "Расчётный счёт",
    20,
  );
  if (!/^\d{20}$/.test(settlementAccount)) {
    fail("Расчётный счёт должен содержать ровно 20 цифр.");
  }
  const correspondentAccount = required(
    b.correspondentAccount,
    "Корреспондентский счёт",
    20,
  );
  if (!/^\d{20}$/.test(correspondentAccount)) {
    fail("Корреспондентский счёт должен содержать ровно 20 цифр.");
  }
  const subscriptionPrice = intField(
    b.subscriptionPrice ?? SUBSCRIPTION_PRICE,
    500,
    500000,
    "Тариф подписки в месяц",
  );

  await db
    .insert(platformSettings)
    .values({
      id: SETTINGS_ID,
      recipientName,
      inn,
      kpp,
      bankName,
      bik,
      settlementAccount,
      correspondentAccount,
      subscriptionPrice,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: platformSettings.id,
      set: {
        recipientName,
        inn,
        kpp,
        bankName,
        bik,
        settlementAccount,
        correspondentAccount,
        subscriptionPrice,
        updatedAt: new Date(),
      },
    });

  await audit(a.id, "billing_updated");
  return { ok: true };
}

export async function uploadCarrierImage(
  a: Actor,
  b: Record<string, unknown>,
) {
  await rateLimit(`upload-photo:${a.id}`, 24, 10 * 60000);
  const data = str(b.imageBase64, 3400000);
  if (!data) fail("Выберите файл изображения.");
  let inputBuffer: Buffer;
  try {
    inputBuffer = Buffer.from(data, "base64");
  } catch {
    fail("Некорректный формат изображения.");
  }
  if (inputBuffer.length < 128 || inputBuffer.length > 2.5 * 1024 * 1024) {
    fail("Размер фотографии должен быть не более 2,5 МБ.");
  }

  let processed: { data: Buffer; info: { width: number; height: number } };
  try {
    const image = sharp(inputBuffer, { limitInputPixels: 36000000 });
    const meta = await image.metadata();
    if (
      !meta.format ||
      !["jpeg", "png", "webp", "avif"].includes(meta.format) ||
      !meta.width ||
      !meta.height ||
      meta.width < 200 ||
      meta.height < 140
    ) {
      fail(
        "Загрузите качественную фотографию JPG, PNG или WebP (минимум 200×140 пикс.).",
      );
    }
    // Re-encode from raw pixels into clean WebP, stripping all EXIF/GPS/metadata
    processed = await sharp(inputBuffer, { limitInputPixels: 36000000 })
      .rotate()
      .resize(1120, 680, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 84 })
      .toBuffer({ resolveWithObject: true });
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("Загрузите")) throw e;
    fail("Файл повреждён или не является поддерживаемым изображением.");
  }

  const [{ total }] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(carrierMedia)
    .where(eq(carrierMedia.accountId, a.id));
  if (total >= 60) {
    fail("Достигнут лимит загруженных фотографий для одного аккаунта.");
  }

  const [saved] = await db
    .insert(carrierMedia)
    .values({
      accountId: a.id,
      mime: "image/webp",
      bytesBase64: processed.data.toString("base64"),
      width: processed.info.width,
      height: processed.info.height,
    })
    .returning({ id: carrierMedia.id });

  return { url: `/api/media/${saved.id}` };
}

export function isAllowedCarrierImageUrl(u: string) {
  return (
    /^\/images\/[a-z0-9-]+\.(jpg|png|webp)$/i.test(u) ||
    /^\/api\/media\/[0-9a-f-]{36}$/i.test(u) ||
    /^https:\/\/[^\s"'<>]{4,1400}$/i.test(u)
  );
}

export async function activateSubscriptionForAccount(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  subId: number,
  finalStatus: "paid" | "demo_paid",
) {
  const [sub] = await tx
    .select()
    .from(carrierSubscriptions)
    .where(eq(carrierSubscriptions.id, subId))
    .for("update")
    .limit(1);
  if (!sub) fail("Подписка не найдена.", 404);
  if (sub.status === "paid" || sub.status === "demo_paid") {
    return sub;
  }

  const owned = await tx
    .select()
    .from(carriers)
    .where(eq(carriers.ownerId, sub.accountId));

  const now = new Date();
  const days = sub.months === 12 ? 365 : sub.months * 30;

  // Extend from current active expiry if still active
  let baseTime = now.getTime();
  for (const c of owned) {
    if (c.subscriptionUntil && c.subscriptionUntil.getTime() > baseTime) {
      baseTime = c.subscriptionUntil.getTime();
    }
  }
  const periodStart = new Date(baseTime);
  const periodEnd = new Date(baseTime + days * DAY_MS);
  const actNumber =
    sub.actNumber || `АКТ-${sub.invoiceNumber.replace(/^TP-/, "")}`;

  await tx
    .update(carrierSubscriptions)
    .set({
      status: finalStatus,
      paidAt: now,
      periodStart,
      periodEnd,
      actNumber,
      actIssuedAt: sub.actIssuedAt || now,
    })
    .where(eq(carrierSubscriptions.id, sub.id));

  if (owned.length) {
    await tx
      .update(carriers)
      .set({
        subscriptionStatus: "active",
        subscriptionUntil: periodEnd,
        // Publish non-rejected listings immediately upon active subscription
        status: sql`case when ${carriers.status} = 'rejected' then 'rejected' else 'active' end`,
      })
      .where(
        and(eq(carriers.ownerId, sub.accountId), ne(carriers.demo, true)),
      );
  }

  return { ...sub, status: finalStatus, periodStart, periodEnd, paidAt: now };
}

export async function syncSubscriptionPayment(paymentId: string) {
  if (!process.env.YOOKASSA_SHOP_ID || !process.env.YOOKASSA_SECRET_KEY) {
    return false;
  }
  const [sub] = await db
    .select()
    .from(carrierSubscriptions)
    .where(eq(carrierSubscriptions.paymentId, paymentId))
    .limit(1);
  if (!sub || sub.status === "paid") return sub?.status === "paid";

  const auth = Buffer.from(
    `${process.env.YOOKASSA_SHOP_ID}:${process.env.YOOKASSA_SECRET_KEY}`,
  ).toString("base64");
  const r = await fetch(
    `https://api.yookassa.ru/v3/payments/${encodeURIComponent(paymentId)}`,
    {
      headers: { Authorization: `Basic ${auth}` },
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    },
  );
  if (!r.ok) fail("Платёжный шлюз временно недоступен.", 502);
  const p = await r.json();
  if (
    p.id === paymentId &&
    p.status === "succeeded" &&
    p.paid === true &&
    p.amount?.currency === "RUB" &&
    Number(p.amount?.value) === sub.amount &&
    p.metadata?.kind === "subscription" &&
    String(p.metadata?.subscriptionId) === String(sub.id)
  ) {
    await db.transaction(async (tx) => {
      await activateSubscriptionForAccount(tx, sub.id, "paid");
    });
    await audit(sub.accountId, "subscription_paid");
    return true;
  }
  if (p.status === "canceled") {
    await db
      .update(carrierSubscriptions)
      .set({ status: "canceled" })
      .where(
        and(
          eq(carrierSubscriptions.id, sub.id),
          eq(carrierSubscriptions.paymentId, paymentId),
        ),
      );
  }
  return false;
}

const subscriptionSelect = {
  id: carrierSubscriptions.id,
  accountId: carrierSubscriptions.accountId,
  carrierId: carrierSubscriptions.carrierId,
  carrierName: carriers.name,
  months: carrierSubscriptions.months,
  amount: carrierSubscriptions.amount,
  method: carrierSubscriptions.method,
  status: carrierSubscriptions.status,
  serviceTitle: carrierSubscriptions.serviceTitle,
  invoiceNumber: carrierSubscriptions.invoiceNumber,
  actNumber: carrierSubscriptions.actNumber,
  actIssuedAt: carrierSubscriptions.actIssuedAt,
  paymentProofDocId: carrierSubscriptions.paymentProofDocId,
  customInvoiceDocId: carrierSubscriptions.customInvoiceDocId,
  closingActDocId: carrierSubscriptions.closingActDocId,
  payerName: carrierSubscriptions.payerName,
  payerInn: carrierSubscriptions.payerInn,
  periodStart: carrierSubscriptions.periodStart,
  periodEnd: carrierSubscriptions.periodEnd,
  paidAt: carrierSubscriptions.paidAt,
  createdAt: carrierSubscriptions.createdAt,
};

export async function listAccountSubscriptions(
  accountId: string,
): Promise<CarrierSubscription[]> {
  const rows = await db
    .select(subscriptionSelect)
    .from(carrierSubscriptions)
    .leftJoin(carriers, eq(carriers.id, carrierSubscriptions.carrierId))
    .where(eq(carrierSubscriptions.accountId, accountId))
    .orderBy(desc(carrierSubscriptions.createdAt))
    .limit(80);

  return rows.map((r) => ({
    ...r,
    carrierName: r.carrierName || r.payerName || "Автопарк компании",
  }));
}

export async function listAllSubscriptions(): Promise<CarrierSubscription[]> {
  const rows = await db
    .select(subscriptionSelect)
    .from(carrierSubscriptions)
    .leftJoin(carriers, eq(carriers.id, carrierSubscriptions.carrierId))
    .orderBy(desc(carrierSubscriptions.createdAt))
    .limit(200);

  return rows.map((r) => ({
    ...r,
    carrierName: r.carrierName || r.payerName,
  }));
}

export async function runSubscriptionAction(
  a: Actor,
  b: Record<string, unknown>,
  baseUrl: string,
) {
  const action = str(b.action);

  if (action === "uploadCarrierImage") {
    return uploadCarrierImage(a, b);
  }

  if (action === "saveBillingSettings") {
    return saveBillingSettings(a, b);
  }

  if (action === "saveHeroTagline") {
    return saveHeroTagline(a, b);
  }

  if (action === "subscribeCarrier") {
    await rateLimit(`subscribe:${a.id}`, 15, 10 * 60000);
    const owned = await db
      .select()
      .from(carriers)
      .where(eq(carriers.ownerId, a.id));
    if (!owned.length) {
      fail(
        "Сначала заполните карточку вашей компании и транспорта, затем активируйте подписку.",
      );
    }

    const settings = await getBillingSettings();
    const months = intField(b.months ?? 1, 1, 12, "Период подписки");
    const amount = subscriptionAmountForMonths(
      months,
      settings.subscriptionPrice,
    );
    const method = str(b.method || "online");
    if (!["online", "invoice", "demo"].includes(method)) {
      fail("Выберите способ оплаты подписки.");
    }

    const primary = owned[0];
    const payerName = str(b.payerName, 180) || primary.name;
    const payerInn = str(b.payerInn, 12) || primary.inn;
    if (payerInn && !/^\d{10}(\d{2})?$/.test(payerInn)) {
      fail("ИНН плательщика должен содержать 10 или 12 цифр.");
    }

    const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, "");
    const invoiceNumber = `TP-${stamp}-${Math.floor(1000 + Math.random() * 9000)}`;

    if (method === "invoice") {
      const [created] = await db
        .insert(carrierSubscriptions)
        .values({
          accountId: a.id,
          carrierId: primary.id,
          months,
          amount,
          method: "invoice",
          status: "invoice_sent",
          invoiceNumber,
          payerName,
          payerInn,
        })
        .returning({ id: carrierSubscriptions.id });

      await audit(a.id, "subscription_invoice_created");
      return {
        id: created.id,
        invoiceNumber,
        invoiceUrl: `/api/invoices/${created.id}`,
      };
    }

    if (method === "demo") {
      if (settings.onlinePaymentReady) {
        fail("На площадке включён боевой эквайринг. Используйте онлайн-оплату.");
      }
      const activated = await db.transaction(async (tx) => {
        const [created] = await tx
          .insert(carrierSubscriptions)
          .values({
            accountId: a.id,
            carrierId: primary.id,
            months,
            amount,
            method: "demo",
            status: "pending",
            invoiceNumber,
            payerName,
            payerInn,
          })
          .returning({ id: carrierSubscriptions.id });
        return activateSubscriptionForAccount(tx, created.id, "demo_paid");
      });
      await audit(a.id, "subscription_demo_activated");
      return {
        ok: true,
        demo: true,
        until: activated.periodEnd,
        amount: money(amount),
      };
    }

    // Online payment via YuKassa directly to platform owner's settlement account
    if (!process.env.YOOKASSA_SHOP_ID || !process.env.YOOKASSA_SECRET_KEY) {
      fail(
        "Онлайн-эквайринг ЮKassa ещё не подключён владельцем. Вы можете сформировать счёт на расчётный счёт или протестировать демо-оплату подписки.",
        503,
      );
    }
    if (!process.env.APP_URL?.startsWith("https://")) {
      fail(
        "Для боевого приёма платежей владелец должен указать HTTPS APP_URL.",
        503,
      );
    }

    const [created] = await db
      .insert(carrierSubscriptions)
      .values({
        accountId: a.id,
        carrierId: primary.id,
        months,
        amount,
        method: "online",
        status: "pending",
        invoiceNumber,
        payerName,
        payerInn,
      })
      .returning({ id: carrierSubscriptions.id });

    const auth = Buffer.from(
      `${process.env.YOOKASSA_SHOP_ID}:${process.env.YOOKASSA_SECRET_KEY}`,
    ).toString("base64");
    const r = await fetch("https://api.yookassa.ru/v3/payments", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Idempotence-Key": `tp-sub-${created.id}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: { value: amount.toFixed(2), currency: "RUB" },
        capture: true,
        confirmation: {
          type: "redirect",
          return_url: `${baseUrl}/?view=carrier&subPayment=${created.id}`,
        },
        description: `Подписка перевозчика TransPort (${months} мес.) · ${primary.name}`,
        metadata: {
          kind: "subscription",
          subscriptionId: String(created.id),
          accountId: a.id,
        },
      }),
      signal: AbortSignal.timeout(12000),
    });

    if (!r.ok) {
      fail("Не удалось создать платёж в ЮKassa. Попробуйте оплату по счёту.", 502);
    }
    const p = await r.json();
    if (!p.id || !p.confirmation?.confirmation_url) {
      fail("Платёжный шлюз не вернул ссылку на оплату.", 502);
    }

    await db
      .update(carrierSubscriptions)
      .set({
        paymentId: p.id,
        paymentUrl: p.confirmation.confirmation_url,
      })
      .where(eq(carrierSubscriptions.id, created.id));

    return { url: p.confirmation.confirmation_url };
  }

  if (action === "syncSubscription") {
    const id = intField(b.id, 1, 2147483647, "Подписка");
    const [sub] = await db
      .select()
      .from(carrierSubscriptions)
      .where(
        and(
          eq(carrierSubscriptions.id, id),
          eq(carrierSubscriptions.accountId, a.id),
        ),
      )
      .limit(1);
    if (sub?.paymentId) await syncSubscriptionPayment(sub.paymentId);
    return { ok: true };
  }

  if (action === "reportInvoicePaid") {
    const id = intField(b.id, 1, 2147483647, "Номер счёта");
    const updated = await db
      .update(carrierSubscriptions)
      .set({ status: "invoice_reported" })
      .where(
        and(
          eq(carrierSubscriptions.id, id),
          eq(carrierSubscriptions.accountId, a.id),
          eq(carrierSubscriptions.status, "invoice_sent"),
        ),
      )
      .returning({ id: carrierSubscriptions.id });
    if (!updated.length) fail("Счёт не найден или уже обработан.", 404);
    await audit(a.id, "invoice_payment_reported");
    return { ok: true };
  }

  if (action === "adminConfirmSubscription") {
    if (a.role !== "admin") fail("Недостаточно прав.", 403);
    const id = intField(b.id, 1, 2147483647, "Номер подписки");
    await db.transaction(async (tx) => {
      await activateSubscriptionForAccount(tx, id, "paid");
    });
    await audit(a.id, "admin_confirmed_subscription");
    return { ok: true };
  }

  if (action === "adminGrantDays") {
    if (a.role !== "admin") fail("Недостаточно прав.", 403);
    const carrierId = intField(b.carrierId, 1, 2147483647, "Перевозчик");
    const days = intField(b.days ?? 30, 0, 365, "Дни подписки");
    const [target] = await db
      .select()
      .from(carriers)
      .where(eq(carriers.id, carrierId))
      .limit(1);
    if (!target) fail("Перевозчик не найден.", 404);

    if (days === 0) {
      await db
        .update(carriers)
        .set({ subscriptionStatus: "expired", subscriptionUntil: new Date() })
        .where(eq(carriers.id, carrierId));
    } else {
      const base =
        target.subscriptionUntil &&
        target.subscriptionUntil.getTime() > Date.now()
          ? target.subscriptionUntil.getTime()
          : Date.now();
      const until = new Date(base + days * DAY_MS);
      await db
        .update(carriers)
        .set({
          subscriptionStatus: "active",
          subscriptionUntil: until,
          status: "active",
        })
        .where(eq(carriers.id, carrierId));
    }
    await audit(a.id, "admin_subscription_adjusted");
    return { ok: true };
  }

  fail("Неизвестное действие подписки.", 404);
}
