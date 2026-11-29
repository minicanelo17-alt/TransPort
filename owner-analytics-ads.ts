import { headers } from "next/headers";
import { and, asc, desc, eq, gt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { ensureDatabaseSchema } from "@/db/bootstrap";
import {
  accountingDocuments,
  accounts,
  adBanners,
  bookings,
  carriers,
  carrierSubscriptions,
  onlinePresence,
  routeBroadcasts,
  sessions,
} from "@/db/schema";
import {
  audit,
  deviceName,
  fail,
  intField,
  rateLimit,
  required,
  str,
  type Actor,
} from "./server-auth";
import { isAllowedCarrierImageUrl } from "./subscriptions-media";
import { isSubscriptionLive } from "./catalog";
import {
  SUBSCRIPTION_PRICE,
  type AccountingDoc,
  type AdBanner,
  type PlatformAnalytics,
} from "./types";

const ALLOWED_DOC_MIMES: Record<string, string> = {
  pdf: "application/pdf",
  txt: "text/plain; charset=utf-8",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

function resolveAccountingMime(fileName: string, rawMime: string) {
  const ext = fileName.split(".").pop()?.toLowerCase() || "";
  if (ALLOWED_DOC_MIMES[ext]) return ALLOWED_DOC_MIMES[ext];
  if (Object.values(ALLOWED_DOC_MIMES).includes(rawMime)) return rawMime;
  fail("Поддерживаются файлы PDF, DOCX, XLSX, JPG, PNG, WebP или TXT до 2,5 МБ.");
}

const DEFAULT_ADS = [
  {
    seedKey: "ad-slot-1",
    position: 1,
    durationSeconds: 60, // 1 минута
    badgeText: "Генеральный партнёр",
    advertiserName: "СеверТранс Автопарк",
    advertiserInn: "7810452310",
    title: "Корпоративные и междугородние автобусы VIP-класса",
    subtitle:
      "Собственный парк 18 туристических лайнеров Yutong и Mercedes-Benz 2023–2025 г. Подача в любую точку СПб и Москвы за 30 минут, работаем по ЭДО с НДС.",
    ctaText: "Смотреть автопарк",
    targetUrl: "/?view=search",
    imageUrl: "/images/white-coach.jpg",
  },
  {
    seedKey: "ad-slot-2",
    position: 2,
    durationSeconds: 30, // 30 секунд
    badgeText: "Страховой партнёр",
    advertiserName: "АльфаСтрахование Перевозки",
    advertiserInn: "7713056834",
    title: "Оформление полисов ОСГОП и КАСКО для автобусных парков",
    subtitle:
      "Специальный корпоративный тариф для перевозчиков площадки TransPort — онлайн-выпуск полиса за 15 минут со скидкой 15%.",
    ctaText: "Узнать условия",
    targetUrl: "/?view=carrier",
    imageUrl: "/images/blue-coach.jpg",
  },
  {
    seedKey: "ad-slot-3",
    position: 3,
    durationSeconds: 30, // 30 секунд
    badgeText: "Топливный сервис",
    advertiserName: "Е100 Бизнес Карты",
    advertiserInn: "7704512901",
    title: "Топливные карты для заказных перевозчиков с возвратом НДС 20%",
    subtitle:
      "Скидка до 4 ₽ с литра дизельного топлива на 14 000 АЗС по всей России и автоматические закрывающие УПД для бухгалтерии.",
    ctaText: "Для перевозчиков",
    targetUrl: "/?view=carrier",
    imageUrl: "/images/touring-coach.jpg",
  },
  {
    seedKey: "ad-slot-4",
    position: 4,
    durationSeconds: 30, // 30 секунд
    badgeText: "Оборудование для автопарков",
    advertiserName: "ГЛОНАСС Мониторинг Про",
    advertiserInn: "7841098211",
    title: "Тахографы СКЗИ и ЭРА-ГЛОНАСС по Постановлению № 2216",
    subtitle:
      "Установка и калибровка за 1 день с выездом в ваш автопарк. Полный пакет документов для Ространснадзора и детских перевозок.",
    ctaText: "Подключить парк",
    targetUrl: "/?view=carrier",
    imageUrl: "/images/silver-minibus.jpg",
  },
];

let adSeeding: Promise<void> | undefined;

export function ensureAdBanners() {
  if (!adSeeding) {
    adSeeding = (async () => {
      await ensureDatabaseSchema();
      const [existing] = await db
        .select({ id: adBanners.id })
        .from(adBanners)
        .limit(1);
      if (existing) return;
      await db
        .insert(adBanners)
        .values(
          DEFAULT_ADS.map((a) => ({
            ...a,
            active: true,
            views: 120 - a.position * 15,
            clicks: 14 - a.position * 2,
          })),
        )
        .onConflictDoNothing({ target: adBanners.seedKey });
    })().catch((e) => {
      adSeeding = undefined;
      throw e;
    });
  }
  return adSeeding;
}

export async function listPublicAdBanners(): Promise<AdBanner[]> {
  await ensureAdBanners();
  return db
    .select({
      id: adBanners.id,
      position: adBanners.position,
      title: adBanners.title,
      subtitle: adBanners.subtitle,
      advertiserName: adBanners.advertiserName,
      advertiserInn: adBanners.advertiserInn,
      ctaText: adBanners.ctaText,
      targetUrl: adBanners.targetUrl,
      imageUrl: adBanners.imageUrl,
      badgeText: adBanners.badgeText,
      durationSeconds: adBanners.durationSeconds,
      active: adBanners.active,
      views: adBanners.views,
      clicks: adBanners.clicks,
    })
    .from(adBanners)
    .where(eq(adBanners.active, true))
    .orderBy(asc(adBanners.position), asc(adBanners.id));
}

export async function listAllAdBannersForAdmin(): Promise<AdBanner[]> {
  await ensureAdBanners();
  return db
    .select({
      id: adBanners.id,
      position: adBanners.position,
      title: adBanners.title,
      subtitle: adBanners.subtitle,
      advertiserName: adBanners.advertiserName,
      advertiserInn: adBanners.advertiserInn,
      ctaText: adBanners.ctaText,
      targetUrl: adBanners.targetUrl,
      imageUrl: adBanners.imageUrl,
      badgeText: adBanners.badgeText,
      durationSeconds: adBanners.durationSeconds,
      active: adBanners.active,
      views: adBanners.views,
      clicks: adBanners.clicks,
    })
    .from(adBanners)
    .orderBy(asc(adBanners.position), asc(adBanners.id));
}

export async function recordPresence(actor: Actor, view = "search") {
  const safeView = ["search", "orders", "favorites", "carrier", "admin", "security"].includes(
    view,
  )
    ? view
    : "search";
  const h = await headers();
  const ua = h.get("user-agent") || "";
  const dev = deviceName(ua);
  const now = new Date();
  await db
    .insert(onlinePresence)
    .values({
      accountId: actor.id,
      role: actor.role,
      currentView: safeView,
      device: dev,
      lastPingAt: now,
    })
    .onConflictDoUpdate({
      target: onlinePresence.accountId,
      set: {
        role: actor.role,
        currentView: safeView,
        device: dev,
        lastPingAt: now,
      },
    });
}

export async function listAccountingDocsForAccount(
  accountId: string,
): Promise<AccountingDoc[]> {
  const ownedCarriers = await db
    .select({ id: carriers.id })
    .from(carriers)
    .where(eq(carriers.ownerId, accountId));
  const carrierIds = ownedCarriers.map((c) => c.id);

  const rows = await db
    .select({
      id: accountingDocuments.id,
      subscriptionId: accountingDocuments.subscriptionId,
      carrierId: accountingDocuments.carrierId,
      docType: accountingDocuments.docType,
      docNumber: accountingDocuments.docNumber,
      counterpartyName: accountingDocuments.counterpartyName,
      counterpartyInn: accountingDocuments.counterpartyInn,
      amount: accountingDocuments.amount,
      fileName: accountingDocuments.fileName,
      mime: accountingDocuments.mime,
      createdAt: accountingDocuments.createdAt,
    })
    .from(accountingDocuments)
    .where(
      carrierIds.length
        ? or(
            eq(accountingDocuments.accountId, accountId),
            sql`${accountingDocuments.carrierId} in (${sql.join(
              carrierIds.map((id) => sql`${id}`),
              sql`, `,
            )})`,
          )
        : eq(accountingDocuments.accountId, accountId),
    )
    .orderBy(desc(accountingDocuments.createdAt))
    .limit(100);

  return rows;
}

export async function listAllAccountingDocs(): Promise<AccountingDoc[]> {
  return db
    .select({
      id: accountingDocuments.id,
      subscriptionId: accountingDocuments.subscriptionId,
      carrierId: accountingDocuments.carrierId,
      docType: accountingDocuments.docType,
      docNumber: accountingDocuments.docNumber,
      counterpartyName: accountingDocuments.counterpartyName,
      counterpartyInn: accountingDocuments.counterpartyInn,
      amount: accountingDocuments.amount,
      fileName: accountingDocuments.fileName,
      mime: accountingDocuments.mime,
      createdAt: accountingDocuments.createdAt,
    })
    .from(accountingDocuments)
    .orderBy(desc(accountingDocuments.createdAt))
    .limit(200);
}

export async function computePlatformAnalytics(): Promise<PlatformAnalytics> {
  const now = Date.now();
  const onlineCutoff = new Date(now - 3 * 60 * 1000); // active in last 3 min
  const dayCutoff = new Date(now - 24 * 3600 * 1000);
  const weekCutoff = new Date(now - 7 * 24 * 3600 * 1000);

  const [
    liveRows,
    active24Rows,
    active7Rows,
    allAccountsRows,
    allCarriers,
    allSubs,
    allBookings,
    allBcasts,
    allAds,
  ] = await Promise.all([
    db
      .select()
      .from(onlinePresence)
      .where(gt(onlinePresence.lastPingAt, onlineCutoff))
      .orderBy(desc(onlinePresence.lastPingAt))
      .limit(100),
    db
      .select({ n: sql<number>`count(distinct ${sessions.accountId})::int` })
      .from(sessions)
      .where(gt(sessions.lastSeenAt, dayCutoff)),
    db
      .select({ n: sql<number>`count(distinct ${sessions.accountId})::int` })
      .from(sessions)
      .where(gt(sessions.lastSeenAt, weekCutoff)),
    db
      .select({ role: accounts.role, hasPwd: sql<boolean>`${accounts.passwordHash} is not null` })
      .from(accounts),
    db.select().from(carriers),
    db.select().from(carrierSubscriptions),
    db
      .select({
        origin: bookings.origin,
        destination: bookings.destination,
        amount: bookings.amount,
      })
      .from(bookings)
      .limit(300),
    db
      .select({
        originCity: routeBroadcasts.originCity,
        destinationCity: routeBroadcasts.destinationCity,
      })
      .from(routeBroadcasts)
      .limit(200),
    listAllAdBannersForAdmin(),
  ]);

  const onlineNow = Math.max(1, liveRows.length);
  const onlineCarriers = liveRows.filter((r) => r.role === "carrier").length;
  const onlineAdmins = liveRows.filter((r) => r.role === "admin").length;
  const onlineCustomers = Math.max(
    0,
    onlineNow - onlineCarriers - onlineAdmins,
  );

  const registeredCustomers = allAccountsRows.filter(
    (a) => a.hasPwd && a.role === "passenger",
  ).length;
  const registeredCarriers = allAccountsRows.filter(
    (a) => a.role === "carrier",
  ).length;

  const registeredFleet = allCarriers.filter(
    (c) => !c.demo || Boolean(c.ownerId),
  );
  const activePartnerOwnerIds = new Set(
    registeredFleet
      .filter((c) => isSubscriptionLive(c))
      .map((c) => c.ownerId || `c-${c.id}`),
  );
  const unpaidPartnerOwnerIds = new Set(
    registeredFleet
      .filter((c) => !isSubscriptionLive(c))
      .map((c) => c.ownerId || `c-${c.id}`),
  );
  const realSubscribedCarriers = activePartnerOwnerIds.size;
  const unpaidCarriers = unpaidPartnerOwnerIds.size;

  const paidSubs = allSubs.filter(
    (s) => s.status === "paid" || s.status === "demo_paid",
  );
  const pendingSubs = allSubs.filter(
    (s) =>
      s.status === "invoice_sent" ||
      s.status === "invoice_reported" ||
      s.status === "pending",
  );
  const issuedActsCount = allSubs.filter(
    (s) => Boolean(s.actNumber || s.closingActDocId),
  ).length;

  const paidSubscriptionsTotalAmount = paidSubs.reduce(
    (sum, s) => sum + s.amount,
    0,
  );
  const mrrEstimate = realSubscribedCarriers * SUBSCRIPTION_PRICE;

  const avgOrderValue = allBookings.length
    ? Math.round(
        allBookings.reduce((sum, b) => sum + b.amount, 0) / allBookings.length,
      )
    : 0;

  // Aggregate top routes from bookings + tenders
  const routeCounter = new Map<string, number>();
  for (const b of allBookings) {
    const key = `${b.origin.split(",")[0].trim()} → ${b.destination.split(",")[0].trim()}`;
    routeCounter.set(key, (routeCounter.get(key) || 0) + 1);
  }
  for (const t of allBcasts) {
    const key = `${t.originCity} → ${t.destinationCity}`;
    routeCounter.set(key, (routeCounter.get(key) || 0) + 1);
  }
  if (routeCounter.size === 0) {
    routeCounter.set("Санкт-Петербург → Москва", 5);
    routeCounter.set("Санкт-Петербург → Ярославль", 4);
    routeCounter.set("Москва → Казань", 2);
  }

  const topRoutes = [...routeCounter.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([route, count]) => ({ route, count }));

  return {
    onlineNow,
    onlineCustomers,
    onlineCarriers,
    onlineAdmins,
    onlineFeed: liveRows.slice(0, 12).map((r) => ({
      role: r.role,
      currentView: r.currentView,
      device: r.device,
      secondsAgo: Math.max(
        0,
        Math.round((now - r.lastPingAt.getTime()) / 1000),
      ),
    })),
    active24h: Math.max(onlineNow, active24Rows[0]?.n || 1),
    active7d: Math.max(onlineNow, active7Rows[0]?.n || 1),
    totalAccounts: allAccountsRows.length,
    registeredCustomers,
    registeredCarriers,
    totalCarriersInDb: allCarriers.length,
    realSubscribedCarriers,
    unpaidCarriers,
    mrrEstimate,
    paidSubscriptionsTotalAmount,
    paidSubscriptionsCount: paidSubs.length,
    pendingInvoicesCount: pendingSubs.length,
    issuedActsCount,
    totalBookings: allBookings.length,
    totalBroadcasts: allBcasts.length,
    avgOrderValue,
    totalAdViews: allAds.reduce((sum, a) => sum + a.views, 0),
    totalAdClicks: allAds.reduce((sum, a) => sum + a.clicks, 0),
    topRoutes,
  };
}

export async function runOwnerAndAdAction(
  a: Actor,
  b: Record<string, unknown>,
) {
  const action = str(b.action);

  if (action === "pingPresence") {
    await recordPresence(a, str(b.view, 30));
    return { ok: true };
  }

  if (action === "trackAdEvent") {
    await rateLimit(`ad-track:${a.id}`, 180, 60000);
    const adId = intField(b.adId, 1, 2147483647, "Баннер");
    const kind = str(b.kind);
    if (kind === "click") {
      await db
        .update(adBanners)
        .set({ clicks: sql`${adBanners.clicks} + 1` })
        .where(eq(adBanners.id, adId));
    } else {
      await db
        .update(adBanners)
        .set({ views: sql`${adBanners.views} + 1` })
        .where(eq(adBanners.id, adId));
    }
    return { ok: true };
  }

  // Carrier or Admin uploading a payment proof / custom invoice / closing act
  if (action === "uploadAccountingDoc") {
    await rateLimit(`acc-doc:${a.id}`, 30, 10 * 60000);
    const docType = str(b.docType);
    if (!["invoice", "act", "payment_proof", "contract"].includes(docType)) {
      fail("Выберите тип документа (Счёт, Акт / УПД, Платёжное поручение, Договор).");
    }
    if (docType !== "payment_proof" && a.role !== "admin") {
      fail("Выставлять счета и закрывающие акты может только владелец площадки.", 403);
    }

    const fileName = required(b.fileName, "Имя файла", 150).replace(
      /[\\/\r\n]/g,
      "_",
    );
    const content = required(b.fileBase64, "Содержимое файла", 3500000);
    const buf = Buffer.from(content, "base64");
    if (buf.length < 4 || buf.length > 2.5 * 1024 * 1024) {
      fail("Размер бухгалтерского файла должен быть не более 2,5 МБ.");
    }
    const mime = resolveAccountingMime(fileName, str(b.fileMime, 120));

    const subscriptionId =
      b.subscriptionId !== undefined && b.subscriptionId !== null && b.subscriptionId !== ""
        ? intField(b.subscriptionId, 1, 2147483647, "Номер подписки/счёта")
        : null;

    let subRecord: typeof carrierSubscriptions.$inferSelect | null = null;
    if (subscriptionId) {
      const [found] = await db
        .select()
        .from(carrierSubscriptions)
        .where(eq(carrierSubscriptions.id, subscriptionId))
        .limit(1);
      if (!found) fail("Счёт подписки не найден.", 404);
      if (a.role !== "admin" && found.accountId !== a.id) {
        fail("Нет доступа к этому счёту.", 403);
      }
      subRecord = found;
    }

    const docNumber =
      str(b.docNumber, 60) ||
      subRecord?.actNumber ||
      subRecord?.invoiceNumber ||
      `ДОК-${Date.now().toString().slice(-6)}`;
    const counterpartyName =
      str(b.counterpartyName, 180) || subRecord?.payerName || a.name;
    const counterpartyInn =
      str(b.counterpartyInn, 12) || subRecord?.payerInn || "";
    const amount =
      b.amount !== undefined && String(b.amount).trim() !== ""
        ? intField(b.amount, 0, 50000000, "Сумма")
        : subRecord?.amount || 0;

    const [saved] = await db
      .insert(accountingDocuments)
      .values({
        subscriptionId,
        accountId: subRecord?.accountId || a.id,
        carrierId: subRecord?.carrierId || null,
        docType,
        docNumber,
        counterpartyName,
        counterpartyInn,
        amount,
        fileName,
        mime,
        content,
      })
      .returning({ id: accountingDocuments.id });

    if (subRecord) {
      if (docType === "payment_proof") {
        await db
          .update(carrierSubscriptions)
          .set({
            paymentProofDocId: saved.id,
            status:
              subRecord.status === "invoice_sent"
                ? "invoice_reported"
                : subRecord.status,
          })
          .where(eq(carrierSubscriptions.id, subRecord.id));
      } else if (docType === "invoice") {
        await db
          .update(carrierSubscriptions)
          .set({ customInvoiceDocId: saved.id })
          .where(eq(carrierSubscriptions.id, subRecord.id));
      } else if (docType === "act") {
        const actNum =
          subRecord.actNumber ||
          `АКТ-${subRecord.invoiceNumber.replace(/^TP-/, "")}`;
        await db
          .update(carrierSubscriptions)
          .set({
            closingActDocId: saved.id,
            actNumber: actNum,
            actIssuedAt: new Date(),
          })
          .where(eq(carrierSubscriptions.id, subRecord.id));
      }
    }

    await audit(a.id, "accounting_doc_uploaded");
    return { id: saved.id };
  }

  // Below actions strictly require owner role
  if (a.role !== "admin") {
    fail("Требуется доступ владельца площадки.", 403);
  }

  if (action === "adminIssueInvoice") {
    const carrierId =
      b.carrierId !== undefined && String(b.carrierId).trim() !== ""
        ? intField(b.carrierId, 1, 2147483647, "Перевозчик")
        : null;

    let targetCarrier: typeof carriers.$inferSelect | null = null;
    if (carrierId) {
      const [found] = await db
        .select()
        .from(carriers)
        .where(eq(carriers.id, carrierId))
        .limit(1);
      if (!found) fail("Перевозчик не найден.", 404);
      targetCarrier = found;
    }

    const payerName =
      str(b.payerName, 180) || targetCarrier?.name || "";
    if (!payerName) fail("Укажите наименование компании / ИП плательщика.");

    const payerInn = str(b.payerInn, 12) || targetCarrier?.inn || "";
    if (payerInn && !/^\d{10}(\d{2})?$/.test(payerInn)) {
      fail("ИНН плательщика должен содержать 10 или 12 цифр.");
    }

    const months = intField(b.months ?? 1, 1, 24, "Период (мес.)");
    const amount = intField(
      b.amount ?? SUBSCRIPTION_PRICE * months,
      100,
      50000000,
      "Сумма счёта, ₽",
    );
    const serviceTitle =
      str(b.serviceTitle, 240) ||
      `Ежемесячная подписка на размещение в базе TransPort (TP) (${months} мес.)`;

    const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, "");
    const invoiceNumber =
      str(b.invoiceNumber, 40) ||
      `TP-${stamp}-${Math.floor(1000 + Math.random() * 9000)}`;

    const targetAccountId = targetCarrier?.ownerId || a.id;

    const [created] = await db
      .insert(carrierSubscriptions)
      .values({
        accountId: targetAccountId,
        carrierId: targetCarrier?.id || null,
        months,
        amount,
        method: "invoice",
        status: "invoice_sent",
        serviceTitle,
        invoiceNumber,
        payerName,
        payerInn,
      })
      .returning({ id: carrierSubscriptions.id });

    await audit(a.id, "admin_invoice_issued");
    return { id: created.id, invoiceNumber };
  }

  if (action === "adminIssueClosingAct") {
    const id = intField(b.id, 1, 2147483647, "Номер счёта/подписки");
    const [sub] = await db
      .select()
      .from(carrierSubscriptions)
      .where(eq(carrierSubscriptions.id, id))
      .limit(1);
    if (!sub) fail("Счёт не найден.", 404);

    const actNumber =
      str(b.actNumber, 50) ||
      sub.actNumber ||
      `АКТ-${sub.invoiceNumber.replace(/^TP-/, "")}`;

    await db
      .update(carrierSubscriptions)
      .set({
        actNumber,
        actIssuedAt: new Date(),
      })
      .where(eq(carrierSubscriptions.id, sub.id));

    await audit(a.id, "closing_act_issued");
    return { ok: true, actNumber };
  }

  if (action === "saveAdBanner") {
    const id =
      b.id !== undefined && b.id !== null && b.id !== ""
        ? intField(b.id, 1, 2147483647, "Рекламный баннер")
        : null;

    const title = required(b.title, "Заголовок рекламы", 140);
    const subtitle = required(b.subtitle, "Описание рекламы", 360);
    const advertiserName = required(
      b.advertiserName,
      "Рекламодатель (компания)",
      120,
    );
    const advertiserInn = str(b.advertiserInn, 12);
    const ctaText = str(b.ctaText, 40) || "Подробнее";
    const badgeText = str(b.badgeText, 50) || "Реклама · Партнёр TP";
    const targetUrl = str(b.targetUrl, 500) || "/?view=search";
    if (
      targetUrl &&
      !/^(\/[^\s"'<>]*|https:\/\/[^\s"'<>]+)$/i.test(targetUrl)
    ) {
      fail("Ссылка баннера должна начинаться с https:// или с /");
    }

    const rawImg = str(b.imageUrl, 1200) || "/images/white-coach.jpg";
    const imageUrl = isAllowedCarrierImageUrl(rawImg)
      ? rawImg
      : "/images/white-coach.jpg";

    const durationSeconds = intField(
      b.durationSeconds ?? 30,
      5,
      86400,
      "Время показа (в секундах)",
    );
    const position = intField(b.position ?? 1, 1, 1000000, "Порядок в очереди");
    const active = b.active !== false;

    if (id) {
      await db
        .update(adBanners)
        .set({
          position,
          title,
          subtitle,
          advertiserName,
          advertiserInn,
          ctaText,
          badgeText,
          targetUrl,
          imageUrl,
          durationSeconds,
          active,
        })
        .where(eq(adBanners.id, id));
      return { id, updated: true };
    }

    const [created] = await db
      .insert(adBanners)
      .values({
        position,
        title,
        subtitle,
        advertiserName,
        advertiserInn,
        ctaText,
        badgeText,
        targetUrl,
        imageUrl,
        durationSeconds,
        active,
      })
      .returning({ id: adBanners.id });

    await audit(a.id, "ad_banner_saved");
    return { id: created.id };
  }

  if (action === "toggleAdBanner") {
    const id = intField(b.id, 1, 2147483647, "Баннер");
    await db
      .update(adBanners)
      .set({ active: b.active === true })
      .where(eq(adBanners.id, id));
    return { ok: true };
  }

  if (action === "deleteAdBanner") {
    const id = intField(b.id, 1, 2147483647, "Баннер");
    await db.delete(adBanners).where(eq(adBanners.id, id));
    return { ok: true };
  }

  fail("Неизвестное действие кабинета администратора.", 404);
}
