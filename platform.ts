import { assertPrivateStore } from "./storage-guard";
import { emailIndex, ownerAdminSecret } from "./private-crypto";
import { consumeSecondFactor } from "./account-security";
import {
  getBillingSettings,
  isAllowedCarrierImageUrl,
  listAccountSubscriptions,
  listAllSubscriptions,
  runSubscriptionAction,
} from "./subscriptions-media";
import { runSandboxRoleSwitch } from "./sandbox-switcher";
import {
  computePlatformAnalytics,
  listAccountingDocsForAccount,
  listAllAccountingDocs,
  listAllAdBannersForAdmin,
  listPublicAdBanners,
  recordPresence,
  runOwnerAndAdAction,
} from "./owner-analytics-ads";
import {
  listCustomerBroadcasts,
  listOpenBroadcastsForCarriers,
  runBroadcastAction,
} from "./broadcast-tender";
import { CHILDREN_EQUIPMENT } from "./children-opgd";
import {
  createInitialBookingMessage,
  listBookingMessages,
  runDealChatAction,
} from "./deal-chat";
import { tripOperation } from "./trip-operations";
import { randomBytes } from "node:crypto";
import { db } from "@/db";
import {
  accounts,
  bookings,
  bookingMessages,
  carriers,
  documents,
  favorites,
  supportTickets,
  carrierReviews,
} from "@/db/schema";
import { and, desc, eq, gt, inArray, or, sql } from "drizzle-orm";
import {
  audit,
  digest,
  emailField,
  fail,
  hashPassword,
  intField,
  logout,
  passwordRule,
  phoneField,
  publicAccount,
  required,
  safeSecret,
  startSession,
  str,
  verifyPassword,
  type Actor,
} from "./server-auth";
import { fitsTrip, isSubscriptionLive, normalizeCity, searchCatalog } from "./catalog";
import {
  AMENITIES,
  KINDS,
  parseAddressEndpoint,
  resolveCityName,
  type Trip,
  money,
  dateText,
} from "./types";

type Body = Record<string, unknown>;

const SUBSCRIPTION_ACTIONS = new Set([
  "uploadCarrierImage",
  "saveBillingSettings",
  "saveHeroTagline",
  "subscribeCarrier",
  "syncSubscription",
  "reportInvoicePaid",
  "adminConfirmSubscription",
  "adminGrantDays",
]);

function checkHoneypot(b: Body) {
  if (str(b.website_trap, 120)) {
    fail("Запрос отклонён защитой от автоматической рассылки.", 400);
  }
}

export function parseTrip(body: Body): Trip {
  const origin = resolveCityName(required(body.origin, "Откуда", 180)),
    destination = resolveCityName(required(body.destination, "Куда", 180)),
    date = str(body.date, 10);
  if (
    origin.trim().toLowerCase().replaceAll("ё", "е") ===
    destination.trim().toLowerCase().replaceAll("ё", "е")
  ) {
    fail(
      "Укажите разные адреса в городе (например: Санкт-Петербург, площадь Восстания → Санкт-Петербург, аэропорт Пулково) или разные города.",
    );
  }
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(Date.parse(date)) ||
    new Date(date).toISOString().slice(0, 10) !== date
  ) {
    fail("Укажите корректную дату поездки.");
  }
  if (
    date <
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Moscow",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date())
  ) {
    fail("Дата поездки не может быть в прошлом.");
  }
  return {
    origin,
    destination,
    date,
    passengers: intField(body.passengers, 1, 100, "Пассажиры"),
    withChildren: body.withChildren === true,
  };
}

const bookingSelect = {
  id: bookings.id,
  carrierId: carriers.id,
  carrierName: carriers.name,
  carrierImage: carriers.image,
  demo: carriers.demo,
  origin: bookings.origin,
  destination: bookings.destination,
  date: bookings.date,
  passengers: bookings.passengers,
  time: bookings.time,
  pickup: bookings.pickup,
  contactName: bookings.contactName,
  phone: bookings.phone,
  email: bookings.email,
  organization: bookings.organization,
  notes: bookings.notes,
  status: bookings.status,
  amount: bookings.amount,
  notification: bookings.notification,
  documentId: documents.id,
  documentName: documents.name,
  reviewId: carrierReviews.id,
  createdAt: bookings.createdAt,
};

export async function bookingDetail(actor: Actor, id: unknown) {
  const bookingId = intField(id, 1, 2147483647, "Номер заявки");
  const [b] = await db
    .select({
      id: bookings.id,
      carrierId: carriers.id,
      carrierName: carriers.name,
      carrierImage: carriers.image,
      carrierPhone: carriers.phone,
      carrierEmail: carriers.email,
      carrierDirectPaymentUrl: carriers.directPaymentUrl,
      carrierPaymentRequisites: carriers.paymentRequisites,
      carrierChildrenAllowed: carriers.childrenAllowed,
      carrierGaiSupport: carriers.gaiNotificationSupport,
      demo: carriers.demo,
      origin: bookings.origin,
      destination: bookings.destination,
      date: bookings.date,
      passengers: bookings.passengers,
      time: bookings.time,
      pickup: bookings.pickup,
      contactName: bookings.contactName,
      phone: bookings.phone,
      email: bookings.email,
      organization: bookings.organization,
      notes: bookings.notes,
      isChildrenTrip: bookings.isChildrenTrip,
      childrenUnder7: bookings.childrenUnder7,
      chaperonesCount: bookings.chaperonesCount,
      gaiStatus: bookings.gaiStatus,
      gaiRegNumber: bookings.gaiRegNumber,
      status: bookings.status,
      amount: bookings.amount,
      notification: bookings.notification,
      reviewId: carrierReviews.id,
      createdAt: bookings.createdAt,
    })
    .from(bookings)
    .innerJoin(carriers, eq(carriers.id, bookings.carrierId))
    .leftJoin(carrierReviews, eq(carrierReviews.bookingId, bookings.id))
    .where(
      and(
        eq(bookings.id, bookingId),
        actor.role === "admin"
          ? undefined
          : or(
              eq(bookings.accountId, actor.id),
              eq(carriers.ownerId, actor.id),
              eq(bookings.delegateId, actor.id),
            ),
      ),
    )
    .limit(1);
  if (!b) fail("Заявка не найдена.", 404);

  const [latestDoc] = await db
    .select({ id: documents.id, name: documents.name })
    .from(documents)
    .where(eq(documents.bookingId, b.id))
    .orderBy(desc(documents.id))
    .limit(1);

  const messages = await listBookingMessages(b.id);

  return {
    ...b,
    documentId: latestDoc?.id ?? null,
    documentName: latestDoc?.name ?? null,
    messageCount: messages.length,
    messages,
  };
}

export function listBookings(actor: Actor, scope = "customer") {
  const filter =
    scope === "admin" && actor.role === "admin"
      ? undefined
      : scope === "incoming"
        ? or(eq(carriers.ownerId, actor.id), eq(bookings.delegateId, actor.id))
        : eq(bookings.accountId, actor.id);
  return db
    .select({
      id: bookings.id,
      carrierId: carriers.id,
      carrierName: carriers.name,
      carrierImage: carriers.image,
      demo: carriers.demo,
      origin: bookings.origin,
      destination: bookings.destination,
      date: bookings.date,
      passengers: bookings.passengers,
      time: bookings.time,
      pickup: sql<string>`''`,
      contactName: sql<string>`''`,
      email: sql<string>`''`,
      phone: sql<string>`''`,
      organization: sql<string>`''`,
      notes: sql<string>`''`,
      isChildrenTrip: bookings.isChildrenTrip,
      childrenUnder7: bookings.childrenUnder7,
      chaperonesCount: bookings.chaperonesCount,
      gaiStatus: bookings.gaiStatus,
      status: bookings.status,
      amount: bookings.amount,
      notification: bookings.notification,
      documentId: sql<number | null>`(select id from trip_documents where booking_id = ${bookings.id} order by id desc limit 1)`,
      documentName: sql<string | null>`null`,
      reviewId: carrierReviews.id,
      messageCount: sql<number>`(select count(*)::int from ${bookingMessages} where ${bookingMessages.bookingId} = ${bookings.id})`,
      createdAt: bookings.createdAt,
    })
    .from(bookings)
    .innerJoin(carriers, eq(carriers.id, bookings.carrierId))
    .leftJoin(carrierReviews, eq(carrierReviews.bookingId, bookings.id))
    .where(filter)
    .orderBy(desc(bookings.createdAt))
    .limit(300);
}

export async function supportTicketDetail(a: Actor, id: unknown) {
  if (a.role !== "admin") fail("Требуется доступ владельца.", 403);
  const [ticket] = await db
    .select({
      id: supportTickets.id,
      email: supportTickets.email,
      message: supportTickets.message,
      createdAt: supportTickets.createdAt,
    })
    .from(supportTickets)
    .where(eq(supportTickets.id, intField(id, 1, 2147483647, "Номер обращения")))
    .limit(1);
  if (!ticket) fail("Обращение не найдено.", 404);
  return ticket;
}

export async function workspace(a: Actor) {
  await recordPresence(a).catch(() => {});
  const [
    favs,
    mine,
    incoming,
    broadcasts,
    openBroadcasts,
    fleet,
    subscriptions,
    accountingDocs,
    ads,
    billing,
  ] = await Promise.all([
    db
      .select({ id: favorites.carrierId })
      .from(favorites)
      .where(eq(favorites.accountId, a.id)),
    listBookings(a),
    listBookings(a, "incoming"),
    listCustomerBroadcasts(a.id),
    listOpenBroadcastsForCarriers(a),
    db.select().from(carriers).where(eq(carriers.ownerId, a.id)),
    listAccountSubscriptions(a.id),
    listAccountingDocsForAccount(a.id),
    listPublicAdBanners(),
    getBillingSettings(),
  ]);
  return {
    account: publicAccount(a),
    favorites: favs.map((f) => f.id),
    bookings: mine,
    incoming,
    broadcasts,
    openBroadcasts,
    fleet,
    subscriptions,
    accountingDocs,
    ads,
    billing,
    previewOwnerReady: !process.env.APP_URL && !process.env.PLATFORM_ADMIN_KEY,
  };
}

export async function adminData(a: Actor) {
  if (a.role !== "admin") fail("Требуется доступ владельца.", 403);
  await recordPresence(a, "admin").catch(() => {});
  const [
    fleet,
    orders,
    tickets,
    subscriptions,
    accountingDocs,
    ads,
    analytics,
    billing,
  ] = await Promise.all([
    db.select().from(carriers).orderBy(desc(carriers.createdAt)),
    listBookings(a, "admin"),
    db
      .select({
        id: supportTickets.id,
        email: sql<string>`''`,
        message: sql<string>`''`,
        createdAt: supportTickets.createdAt,
      })
      .from(supportTickets)
      .orderBy(desc(supportTickets.createdAt))
      .limit(100),
    listAllSubscriptions(),
    listAllAccountingDocs(),
    listAllAdBannersForAdmin(),
    computePlatformAnalytics(),
    getBillingSettings(),
  ]);
  return {
    fleet,
    orders,
    tickets,
    subscriptions,
    accountingDocs,
    ads,
    analytics,
    billing,
  };
}

async function sendEmail(to: string, subject: string, text: string) {
  if (
    !process.env.RESEND_API_KEY ||
    !process.env.MAIL_FROM ||
    !process.env.APP_URL?.startsWith("https://") ||
    to.endsWith(".invalid")
  ) {
    return false;
  }
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.MAIL_FROM,
        to: [to],
        subject,
        text,
      }),
      signal: AbortSignal.timeout(10000),
    });
    return r.ok;
  } catch {
    return false;
  }
}

function listing(b: Body) {
  const kind = str(b.kind);
  if (!KINDS[kind]) fail("Выберите тип транспорта.");
  const cities = (
    Array.isArray(b.cities) ? b.cities : String(b.cities || "").split(/[,|]/)
  )
    .map((x) => str(x, 100))
    .filter(Boolean)
    .slice(0, 100);
  if (new Set(cities.map(normalizeCity)).size < 2) {
    fail("Укажите хотя бы два города обслуживания.");
  }
  const inn = str(b.inn, 12);
  if (inn && !/^\d{10}(\d{2})?$/.test(inn)) {
    fail("ИНН должен содержать 10 или 12 цифр.");
  }
  const ogrn = str(b.ogrn, 15);
  if (ogrn && !/^\d{13}(\d{2})?$/.test(ogrn)) {
    fail("ОГРН / ОГРНИП должен содержать 13 или 15 цифр.");
  }
  const websiteRaw = str(b.website, 240);
  if (
    websiteRaw &&
    !/^(https:\/\/[^\s"'<>]+|@[a-zA-Z0-9_]{3,40}|t\.me\/[a-zA-Z0-9_]{3,40})$/i.test(
      websiteRaw,
    )
  ) {
    fail("Укажите сайт с https:// или контакт Telegram (@username / t.me/...).");
  }

  const fallbackImg =
    kind === "bus" ? "/images/white-coach.jpg" : "/images/silver-minibus.jpg";
  const candidateImage = str(b.image_url || b.image, 1500);
  const image =
    candidateImage && isAllowedCarrierImageUrl(candidateImage)
      ? candidateImage
      : fallbackImg;

  const rawGallery = Array.isArray(b.gallery) ? b.gallery : [];
  const gallery = [
    image,
    ...rawGallery
      .map((u) => str(u, 1500))
      .filter((u) => u && u !== image && isAllowedCarrierImageUrl(u)),
  ].slice(0, 6);

  return {
    name: required(b.company || b.name, "Название компании", 100),
    model: required(b.model, "Марка и модель транспорта", 100),
    kind,
    seats: intField(b.seats, 1, 100, "Пассажирских мест"),
    fleetSize: intField(b.fleetSize || 1, 1, 5000, "Количество автобусов в парке"),
    experienceYears: intField(b.experienceYears || 5, 0, 80, "Стаж на рынке"),
    price: intField(b.price, 100, 5000000, "Стоимость поездки"),
    year: intField(b.year || 2023, 1995, 2030, "Год выпуска"),
    phone: phoneField(b.phone),
    email: emailField(b.email),
    website: websiteRaw,
    inn,
    ogrn,
    licenseNumber: str(b.licenseNumber, 80),
    paymentTerms:
      str(b.paymentTerms, 240) ||
      "Безналичный и наличный расчёт, договор фрахтования",
    directPaymentUrl: (() => {
      const u = str(b.directPaymentUrl, 500);
      if (u && !/^https:\/\/[^\s"'<>]+$/i.test(u)) {
        fail("Ссылка на оплату перевозчика должна начинаться с https://");
      }
      return u;
    })(),
    paymentRequisites: str(b.paymentRequisites, 500),
    childrenAllowed: b.childrenAllowed === true || b.childrenAllowed === "on",
    gaiNotificationSupport:
      (b.childrenAllowed === true || b.childrenAllowed === "on") &&
      (b.gaiNotificationSupport === true || b.gaiNotificationSupport === "on"),
    childrenEquipment:
      b.childrenAllowed === true || b.childrenAllowed === "on"
        ? Array.isArray(b.childrenEquipment)
          ? b.childrenEquipment
              .map((x) => str(x))
              .filter((x) => CHILDREN_EQUIPMENT[x])
          : []
        : [],
    cities,
    amenities: Array.isArray(b.amenities)
      ? b.amenities
          .map((x) => str(x))
          .filter((x) => AMENITIES[x])
          .slice(0, 8)
      : ["climate", "luggage", "safety"],
    about: str(b.about, 2500),
    image,
    gallery,
  };
}

async function orderAndCarrier(id: unknown, actor: Actor) {
  const [row] = await db
    .select({ b: bookings, c: carriers })
    .from(bookings)
    .innerJoin(carriers, eq(carriers.id, bookings.carrierId))
    .where(
      and(
        eq(bookings.id, intField(id, 1, 2147483647, "Номер заявки")),
        actor.role === "admin"
          ? undefined
          : or(
              eq(bookings.accountId, actor.id),
              eq(carriers.ownerId, actor.id),
              eq(bookings.delegateId, actor.id),
            ),
      ),
    )
    .limit(1);
  if (!row) fail("Заявка не найдена.", 404);
  return row;
}

const canManage = (
  a: Actor,
  b: typeof bookings.$inferSelect,
  c: typeof carriers.$inferSelect,
) => a.role === "admin" || a.id === c.ownerId || a.id === b.delegateId;

export async function syncPayment(paymentId: string) {
  await assertPrivateStore();
  if (!process.env.YOOKASSA_SHOP_ID || !process.env.YOOKASSA_SECRET_KEY) {
    return false;
  }
  const [b] = await db
    .select()
    .from(bookings)
    .where(eq(bookings.paymentId, paymentId))
    .limit(1);
  if (!b || b.status !== "approved") return false;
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
  if (!r.ok) fail("Платёжный сервис временно недоступен.", 502);
  const p = await r.json();
  if (
    p.id === paymentId &&
    p.status === "succeeded" &&
    p.paid === true &&
    p.amount?.currency === "RUB" &&
    Number(p.amount?.value) === b.amount &&
    String(p.metadata?.bookingId) === String(b.id)
  ) {
    await db
      .update(bookings)
      .set({ status: "paid" })
      .where(and(eq(bookings.id, b.id), eq(bookings.status, "approved")));
    return true;
  }
  if (p.status === "canceled") {
    await db
      .update(bookings)
      .set({
        paymentId: null,
        paymentUrl: null,
        paymentAttempt: b.paymentAttempt + 1,
      })
      .where(and(eq(bookings.id, b.id), eq(bookings.paymentId, paymentId)));
  }
  return false;
}

export async function runAction(a: Actor, b: Body, baseUrl: string) {
  checkHoneypot(b);
  const action = str(b.action);

  if (action === "sandboxSwitchRole") {
    return runSandboxRoleSwitch(a, b);
  }
  if (
    [
      "pingPresence",
      "trackAdEvent",
      "uploadAccountingDoc",
      "adminIssueInvoice",
      "adminIssueClosingAct",
      "saveAdBanner",
      "toggleAdBanner",
      "deleteAdBanner",
    ].includes(action)
  ) {
    return runOwnerAndAdAction(a, b);
  }
  if (
    [
      "createBroadcast",
      "submitBroadcastOffer",
      "simulateBroadcastOffers",
      "acceptBroadcastOffer",
      "cancelBroadcast",
    ].includes(action)
  ) {
    return runBroadcastAction(a, b);
  }
  if (
    [
      "sendChatMessage",
      "demoApprove",
      "confirmDirectPayment",
      "updateGaiStatus",
    ].includes(action)
  ) {
    return runDealChatAction(a, b);
  }
  if (SUBSCRIPTION_ACTIONS.has(action)) {
    return runSubscriptionAction(a, b, baseUrl);
  }
  if (["availability", "review", "dispatchLink"].includes(action)) {
    return tripOperation(a, b, baseUrl);
  }
  if (action === "search") {
    return { carriers: await searchCatalog(parseTrip(b)) };
  }
  if (action === "favorite") {
    const id = intField(b.carrierId, 1, 2147483647, "Перевозчик");
    const [c] = await db
      .select({ id: carriers.id })
      .from(carriers)
      .where(and(eq(carriers.id, id), eq(carriers.status, "active")))
      .limit(1);
    if (!c) fail("Перевозчик не найден.", 404);
    if (b.saved === true) {
      await db
        .insert(favorites)
        .values({ accountId: a.id, carrierId: id })
        .onConflictDoNothing();
    } else {
      await db
        .delete(favorites)
        .where(and(eq(favorites.accountId, a.id), eq(favorites.carrierId, id)));
    }
    return { ok: true };
  }

  if (action === "register" || action === "registerCarrier") {
    if (action === "register" && a.role !== "guest") {
      fail("Вы уже вошли в аккаунт.");
    }
    if (action === "registerCarrier" && a.role === "admin") {
      fail("Для регистрации перевозчика используйте отдельный аккаунт.");
    }
    const vehicle = action === "registerCarrier" ? listing(b) : null;
    const email = a.role === "guest" ? emailField(b.email) : a.email!;
    const name = required(b.contactName || a.name, "Имя", 100);
    let passwordHash = a.passwordHash;
    if (a.role === "guest") {
      const pwd = passwordRule(b.password);
      const existing = await db
        .select({ id: accounts.id })
        .from(accounts)
        .where(eq(accounts.emailKey, emailIndex(email)))
        .limit(1);
      if (existing.length) {
        fail("Аккаунт с таким email уже есть. Войдите в него.", 409);
      }
      passwordHash = await hashPassword(pwd);
    }

    // Check if this carrier account already has an active paid subscription
    const existingOwned =
      action === "registerCarrier"
        ? await db.select().from(carriers).where(eq(carriers.ownerId, a.id))
        : [];
    const activeSubCarrier = existingOwned.find((c) => isSubscriptionLive(c));

    let createdCarrierId: number | null = null;
    await db.transaction(async (tx) => {
      await tx
        .update(accounts)
        .set({
          name,
          email,
          emailKey: emailIndex(email),
          passwordHash,
          role: vehicle ? "carrier" : "passenger",
        })
        .where(eq(accounts.id, a.id));
      if (vehicle) {
        const [inserted] = await tx
          .insert(carriers)
          .values({
            ...vehicle,
            email: emailField(b.email || email),
            ownerId: a.id,
            status: activeSubCarrier ? "active" : "pending",
            subscriptionStatus: activeSubCarrier ? "active" : "unpaid",
            subscriptionUntil: activeSubCarrier?.subscriptionUntil || null,
          })
          .returning({ id: carriers.id });
        createdCarrierId = inserted.id;
      }
    });
    await startSession(a.id, { invalidateOthers: true });
    await audit(a.id, "account_updated");
    return {
      ok: true,
      carrierId: createdCarrierId,
      needsSubscription: Boolean(vehicle && !activeSubCarrier),
    };
  }

  if (action === "updateCarrier") {
    const id = intField(b.carrierId, 1, 2147483647, "Карточка транспорта");
    const [existing] = await db
      .select()
      .from(carriers)
      .where(eq(carriers.id, id))
      .limit(1);
    if (!existing || (a.role !== "admin" && existing.ownerId !== a.id)) {
      fail("Нет доступа к редактированию карточки.", 403);
    }
    const updatedFields = listing(b);
    await db
      .update(carriers)
      .set(updatedFields)
      .where(eq(carriers.id, existing.id));
    await audit(a.id, "carrier_profile_updated");
    return { ok: true };
  }

  if (action === "login") {
    const email = emailField(b.email),
      pwd = String(b.password || "").slice(0, 200);
    const [user] = await db
      .select()
      .from(accounts)
      .where(eq(accounts.emailKey, emailIndex(email)))
      .limit(1);
    if (
      !(await verifyPassword(pwd, user?.passwordHash || null)) ||
      !user?.passwordHash
    ) {
      fail("Неверный email или пароль.", 401);
    }
    if (user.mfaSecret) {
      if (!str(b.code, 40)) return { requiresOtp: true };
      await consumeSecondFactor(user.id, b.code);
    }
    let loginHash = user.passwordHash;
    if (!loginHash.startsWith("s2:")) {
      const upgraded = await hashPassword(pwd);
      const changed = await db
        .update(accounts)
        .set({ passwordHash: upgraded })
        .where(
          and(eq(accounts.id, user.id), eq(accounts.passwordHash, loginHash)),
        )
        .returning({ id: accounts.id });
      if (!changed.length) {
        fail("Настройки входа изменились. Повторите вход.", 409);
      }
      loginHash = upgraded;
    }
    if (a.role === "guest" && a.id !== user.id) {
      await db.transaction(async (tx) => {
        await tx
          .update(bookings)
          .set({ accountId: user.id })
          .where(eq(bookings.accountId, a.id));
        await tx
          .update(bookings)
          .set({ delegateId: user.id })
          .where(eq(bookings.delegateId, a.id));
        const fs = await tx
          .select()
          .from(favorites)
          .where(eq(favorites.accountId, a.id));
        if (fs.length) {
          await tx
            .insert(favorites)
            .values(
              fs.map((f) => ({ accountId: user.id, carrierId: f.carrierId })),
            )
            .onConflictDoNothing();
        }
        await tx.delete(favorites).where(eq(favorites.accountId, a.id));
      });
    }
    await startSession(user.id, {
      expectedHash: loginHash,
      expectedMfa: !!user.mfaSecret,
    });
    await audit(user.id, "login");
    return { ok: true };
  }

  if (action === "logout") {
    await audit(a.id, "logout");
    await logout();
    return { ok: true };
  }

  if (action === "ownerLogin") {
    const isPreviewSandbox =
      !process.env.APP_URL && !process.env.PLATFORM_ADMIN_KEY;
    if (!(isPreviewSandbox && b.previewDemo === true)) {
      const adminSecret = ownerAdminSecret();
      if (!adminSecret) {
        fail(
          "Кабинет владельца защищён. Укажите PLATFORM_ADMIN_KEY в настройках сервера, чтобы открыть управление базой.",
          503,
        );
      }
      if (!safeSecret(str(b.key, 500), adminSecret)) {
        fail("Неверный ключ доступа.", 403);
      }
    }
    await startSession(a.id, { owner: true });
    await audit(a.id, "owner_session");
    return { ok: true };
  }

  if (action === "adminImport") {
    if (a.role !== "admin") fail("Недостаточно прав.", 403);
    if (!Array.isArray(b.rows) || !b.rows.length || b.rows.length > 200) {
      fail("Импортируйте от 1 до 200 строк за раз.");
    }
    const rows = b.rows.map((row, i) => {
      try {
        if (!row || typeof row !== "object") fail("Некорректная строка");
        const r = listing(row as Body);
        return {
          ...r,
          seedKey: "import-" + digest(`${r.email}:${r.model}:${r.name}`),
          status: "active",
          subscriptionStatus: "active",
          verified: false,
        };
      } catch (e) {
        fail(
          `Строка ${i + 2}: ${e instanceof Error ? e.message : "проверьте значения"}`,
        );
      }
    });
    const inserted = await db
      .insert(carriers)
      .values(rows)
      .onConflictDoNothing({ target: carriers.seedKey })
      .returning({ id: carriers.id });
    return { count: inserted.length, skipped: rows.length - inserted.length };
  }

  if (action === "moderate") {
    if (a.role !== "admin") fail("Недостаточно прав.", 403);
    const status = b.approve === true ? "active" : "rejected";
    const r = await db
      .update(carriers)
      .set({ status, verified: b.approve === true })
      .where(eq(carriers.id, intField(b.carrierId, 1, 2147483647, "Компания")))
      .returning({ id: carriers.id });
    if (!r.length) fail("Компания не найдена.", 404);
    return { ok: true };
  }

  if (action === "book") {
    const trip = parseTrip(b);
    const [c] = await db
      .select()
      .from(carriers)
      .where(
        and(
          eq(carriers.id, intField(b.carrierId, 1, 2147483647, "Перевозчик")),
          eq(carriers.status, "active"),
        ),
      )
      .limit(1);
    if (!c || !isSubscriptionLive(c) || !fitsTrip(c, trip)) {
      fail(
        "Этот транспорт не подходит для выбранного маршрута или числа пассажиров.",
        409,
      );
    }
    const taken = await db
      .select({ id: bookings.id })
      .from(bookings)
      .where(
        and(
          eq(bookings.carrierId, c.id),
          eq(bookings.date, trip.date),
          inArray(bookings.status, ["approved", "paid"]),
        ),
      )
      .limit(1);
    if (taken.length) {
      fail("Транспорт уже занят на эту дату. Повторите поиск.", 409);
    }
    const rawTime = str(b.time, 5) || "09:00";
    const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(rawTime) ? rawTime : "09:00";
    if (b.consent !== true) {
      fail("Необходимо согласие на передачу контактов перевозчику.");
    }
    const contactName = required(b.contactName, "Имя", 100);
    const phone = phoneField(b.phone);
    const rawEmail = str(b.email, 240);
    const email = rawEmail ? emailField(rawEmail) : a.email || "";
    const originAddr = parseAddressEndpoint(trip.origin).address;
    const pickup = str(b.pickup, 300) || originAddr || "Уточним в чате";
    const organization = str(b.organization, 200);
    const notes = str(b.notes, 2000);

    const isChildrenTrip =
      b.isChildrenTrip === true ||
      b.isChildrenTrip === "on" ||
      trip.withChildren === true;
    if (isChildrenTrip && !c.childrenAllowed) {
      fail(
        "Этот перевозчик не отметил допуск к организованной перевозке групп детей (ОПГД). Выберите перевозчика с отметкой «Дети · ГАИ» или отправьте заявку всем перевозчикам.",
        409,
      );
    }
    const childrenUnder7 =
      isChildrenTrip && (b.childrenUnder7 === true || b.childrenUnder7 === "on");
    const chaperonesCount = isChildrenTrip
      ? intField(b.chaperonesCount || 2, 1, 50, "Сопровождающие взрослые")
      : 0;

    const key = randomBytes(32).toString("hex");
    const [order] = await db
      .insert(bookings)
      .values({
        origin: trip.origin,
        destination: trip.destination,
        date: trip.date,
        passengers: trip.passengers,
        accountId: a.id,
        carrierId: c.id,
        amount: c.price,
        time,
        pickup,
        contactName,
        email,
        phone,
        organization,
        notes,
        isChildrenTrip,
        childrenUnder7,
        chaperonesCount,
        gaiStatus: isChildrenTrip ? "preparing" : "none",
        notification: c.demo ? "demo" : "inbox",
        accessHash: c.demo ? null : digest(key),
        accessExpiresAt: c.demo ? null : new Date(Date.now() + 24 * 3600000),
        consentAt: new Date(),
        consentVersion: "transport-1",
      })
      .returning();

    await createInitialBookingMessage({
      bookingId: order.id,
      contactName,
      origin: trip.origin,
      destination: trip.destination,
      date: trip.date,
      passengers: trip.passengers,
      pickup,
      time,
      organization,
      notes,
      isChildrenTrip,
      childrenUnder7,
      chaperonesCount,
    });
    if (!c.demo) {
      const sent = await sendEmail(
        c.email,
        `Новая заявка № TP-${order.id} · TransPort`,
        `Новая заявка TP-${order.id} на площадке TransPort. Контакты заказчика и детали поездки доступны в защищённом кабинете.\nОдноразовая ссылка действительна 24 часа: ${baseUrl}/?view=carrier#invite=${key}\nНе пересылайте её посторонним.`,
      );
      await db
        .update(bookings)
        .set({
          notification: sent ? "email" : c.ownerId ? "inbox" : "pending_email",
        })
        .where(eq(bookings.id, order.id));
    }
    return { id: order.id, demo: c.demo };
  }

  if (action === "claim") {
    const key = str(b.token, 100);
    if (!/^[0-9a-f]{64}$/.test(key)) fail("Ссылка недействительна.");
    const rows = await db
      .update(bookings)
      .set({ delegateId: a.id, accessHash: null, accessExpiresAt: null })
      .where(
        and(
          eq(bookings.accessHash, digest(key)),
          gt(bookings.accessExpiresAt, new Date()),
          eq(bookings.status, "pending"),
        ),
      )
      .returning({ id: bookings.id });
    if (!rows.length) {
      fail(
        "Ссылка истекла, уже использована или заявка закрыта. Запросите новую ссылку.",
      );
    }
    return { ok: true };
  }

  if (action === "cancel" || action === "decline") {
    const { b: order, c } = await orderAndCarrier(b.id, a);
    if (
      action === "cancel" ? order.accountId !== a.id : !canManage(a, order, c)
    ) {
      fail("Нет доступа к заявке.", 403);
    }
    if (!["pending", "approved"].includes(order.status) || order.paymentId) {
      fail("На этом этапе отмена недоступна. Обратитесь в поддержку.", 409);
    }
    const updated = await db
      .update(bookings)
      .set({ status: action === "cancel" ? "cancelled" : "declined" })
      .where(and(eq(bookings.id, order.id), eq(bookings.status, order.status)))
      .returning({ id: bookings.id });
    if (!updated.length) {
      fail("Статус заявки изменился. Обновите список.", 409);
    }
    return { ok: true };
  }

  if (action === "approve" || action === "demoApprove") {
    const { b: order, c } = await orderAndCarrier(b.id, a);
    const demo = action === "demoApprove";
    if (demo ? !c.demo || order.accountId !== a.id : !canManage(a, order, c)) {
      fail("Нет доступа к заявке.", 403);
    }
    if (order.status !== "pending") fail("Заявка уже обработана.", 409);
    const amount = demo
      ? order.amount
      : intField(b.amount, 100, 5000000, "Итоговая стоимость");
    let content: string, name: string, mime: string;
    if (demo) {
      name = `Маршрутный-лист-TP-${order.id}.txt`;
      mime = "text/plain; charset=utf-8";
      content = Buffer.from(
        `ДЕМОНСТРАЦИОННЫЙ МАРШРУТНЫЙ ЛИСТ № TP-${order.id}\nПлощадка заказных перевозок TransPort (TP)\n\nПеревозчик: ${c.name} (ИНН ${c.inn || "—"}, лицензия ${c.licenseNumber || "—"})\nТранспорт: ${c.model}, ${c.seats} мест (автопарк: ${c.fleetSize} ед.)\nМаршрут: ${order.origin} — ${order.destination}\nДата: ${dateText(order.date, true)}, ${order.time}\nПодача: ${order.pickup}\nПассажиры: ${order.passengers}\nЗаказчик: ${order.contactName}\nСогласованная стоимость у перевозчика: ${money(amount)} (0% комиссии площадки)`,
      ).toString("base64");
    } else {
      name = required(b.documentName, "Название договора", 150).replace(
        /[\\/\r\n]/g,
        "_",
      );
      content = str(b.document, 2900000);
      mime = "application/pdf";
      const bytes = Buffer.from(content, "base64");
      if (
        bytes.length > 2 * 1024 * 1024 ||
        bytes.subarray(0, 5).toString() !== "%PDF-"
      ) {
        fail("Приложите договор в формате PDF размером до 2 МБ.");
      }
    }
    await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(${c.id})`);
      if (!c.demo) {
        const [vehicle] = await tx
          .select({ dates: carriers.unavailableDates })
          .from(carriers)
          .where(eq(carriers.id, c.id))
          .limit(1);
        if (vehicle.dates.includes(order.date)) {
          fail("Эта дата отмечена занятой в календаре транспорта.", 409);
        }
        const busy = await tx
          .select({ id: bookings.id })
          .from(bookings)
          .where(
            and(
              eq(bookings.carrierId, c.id),
              eq(bookings.date, order.date),
              inArray(bookings.status, ["approved", "paid"]),
            ),
          )
          .limit(1);
        if (busy.length) fail("На эту дату транспорт уже забронирован.", 409);
      }
      const changed = await tx
        .update(bookings)
        .set({ status: "approved", amount })
        .where(and(eq(bookings.id, order.id), eq(bookings.status, "pending")))
        .returning({ id: bookings.id });
      if (!changed.length) fail("Заявка уже обработана.", 409);
      await tx
        .insert(documents)
        .values({ bookingId: order.id, name, content, mime });
    });
    if (!demo) {
      await sendEmail(
        order.email,
        `Поездка № TP-${order.id} согласована · TransPort`,
        `${c.name} подтвердил вашу поездку. Итоговая стоимость: ${money(amount)}. Договор перевозки доступен в разделе «Мои заявки»: ${baseUrl}/?view=orders`,
      );
    }
    return { ok: true };
  }

  if (action === "pay" || action === "syncPayment") {
    const { b: order, c } = await orderAndCarrier(b.id, a);
    if (order.accountId !== a.id) fail("Нет доступа к заявке.", 403);
    if (action === "syncPayment") {
      if (order.paymentId) await syncPayment(order.paymentId);
      return { ok: true };
    }
    if (order.status !== "approved") {
      fail("Подтверждение доступно после согласования перевозчиком.", 409);
    }
    if (b.accept !== true) {
      fail("Сначала ознакомьтесь с документами и примите условия.");
    }
    const [doc] = await db
      .select({ id: documents.id })
      .from(documents)
      .where(eq(documents.bookingId, order.id))
      .limit(1);
    if (!doc) fail("Перевозчик ещё не приложил договор.");
    await db
      .update(bookings)
      .set({
        status: c.demo ? "demo_paid" : "paid",
        documentsAccepted: true,
      })
      .where(and(eq(bookings.id, order.id), eq(bookings.status, "approved")));
    return { confirmed: true, demo: c.demo };
  }

  if (action === "support") {
    const email = emailField(b.email),
      message = required(b.message, "Ваш вопрос", 3000);
    const [ticket] = await db
      .insert(supportTickets)
      .values({ accountId: a.id, email, message })
      .returning({ id: supportTickets.id });
    if (process.env.SUPPORT_EMAIL) {
      await sendEmail(
        process.env.SUPPORT_EMAIL,
        `Обращение №${ticket.id} · TransPort`,
        `Новое обращение №${ticket.id}. Текст и контакты доступны только в кабинете владельца TransPort.`,
      );
    }
    return { id: ticket.id };
  }

  fail("Неизвестное действие.", 404);
}
