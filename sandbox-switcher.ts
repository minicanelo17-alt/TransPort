import { eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureDatabaseSchema } from "@/db/bootstrap";
import {
  accounts,
  bookings,
  bookingMessages,
  carriers,
  carrierSubscriptions,
  routeBroadcasts,
} from "@/db/schema";
import { ALL_CHILDREN_EQUIPMENT_KEYS } from "./children-opgd";
import { emailIndex } from "./private-crypto";
import { fail, startSession, str, type Actor } from "./server-auth";
import { SUBSCRIPTION_PRICE } from "./types";

const DEMO_CARRIER_EMAIL = "demo-partner-cabinet@transport.invalid";
const DEMO_ADMIN_EMAIL = "demo-owner-cabinet@transport.invalid";

export function isPreviewSandboxEnv() {
  return !process.env.APP_URL && !process.env.PLATFORM_ADMIN_KEY;
}

export async function ensureDemoAdminActor(): Promise<Actor> {
  await ensureDatabaseSchema();
  const key = emailIndex(DEMO_ADMIN_EMAIL);
  let [adminAcc] = await db
    .select()
    .from(accounts)
    .where(eq(accounts.emailKey, key))
    .limit(1);

  if (!adminAcc) {
    [adminAcc] = await db
      .insert(accounts)
      .values({
        name: "Владелец площадки TransPort",
        email: DEMO_ADMIN_EMAIL,
        emailKey: key,
        role: "admin",
      })
      .returning();
  }
  return {
    ...adminAcc,
    role: "admin",
    sessionId: "00000000-0000-0000-0000-000000000001",
  };
}

export async function ensureDemoCarrierActor(): Promise<Actor> {
  await ensureDatabaseSchema();
  const key = emailIndex(DEMO_CARRIER_EMAIL);
  let [carrierAcc] = await db
    .select()
    .from(accounts)
    .where(eq(accounts.emailKey, key))
    .limit(1);

  if (!carrierAcc) {
    [carrierAcc] = await db
      .insert(accounts)
      .values({
        name: "Алексей Соколов · ООО «НеваАвтобус»",
        email: DEMO_CARRIER_EMAIL,
        emailKey: key,
        role: "carrier",
      })
      .returning();
  } else if (carrierAcc.role !== "carrier") {
    await db
      .update(accounts)
      .set({ role: "carrier" })
      .where(eq(accounts.id, carrierAcc.id));
  }

  let ownedFleet = await db
    .select()
    .from(carriers)
    .where(eq(carriers.ownerId, carrierAcc.id));

  const periodStart = new Date();
  const periodEnd = new Date(Date.now() + 30 * 86400000);

  if (!ownedFleet.length) {
    const inserted = await db
      .insert(carriers)
      .values([
        {
          ownerId: carrierAcc.id,
          name: "ООО «НеваАвтобус»",
          model: "Yutong ZK6128H Grand Tour",
          kind: "bus",
          seats: 53,
          fleetSize: 14,
          experienceYears: 11,
          year: 2024,
          price: 46000,
          rating: 49,
          reviews: 34,
          verified: true,
          status: "active",
          subscriptionStatus: "active",
          subscriptionUntil: periodEnd,
          image: "/images/white-coach.jpg",
          gallery: [
            "/images/white-coach.jpg",
            "/images/blue-coach.jpg",
            "/images/touring-coach.jpg",
          ],
          phone: "+7 (812) 410-25-80",
          email: "dispatch@neva-avtobus.ru",
          website: "@neva_avtobus",
          inn: "7810654321",
          ogrn: "1167847123456",
          licenseNumber: "АК-78-005812",
          paymentTerms:
            "Безналичный расчёт с НДС 20% / без НДС, ЭДО Диадок, СБП",
          directPaymentUrl: "https://pay.tbank.ru/neva-avtobus-demo",
          paymentRequisites:
            "ООО «НеваАвтобус» · ИНН 7810654321 · КПП 781001001 · Р/с 40702810900000548210 в АО «ТБанк» (БИК 044525974)",
          childrenAllowed: true,
          gaiNotificationSupport: true,
          childrenEquipment: ALL_CHILDREN_EQUIPMENT_KEYS,
          cities: [
            "Санкт-Петербург",
            "Москва",
            "Ярославль",
            "Великий Новгород",
            "Псков",
            "Петрозаводск",
            "Выборг",
          ],
          amenities: [
            "climate",
            "wifi",
            "luggage",
            "usb",
            "recline",
            "mic",
            "glonass",
            "safety",
          ],
          about:
            "Собственный лицензированный автопарк из 14 туристических автобусов и микроавтобусов 2022–2024 г.в. Полный допуск к организованным перевозкам групп детей (ПП РФ № 1527), подаём уведомления в Госавтоинспекцию под ключ.",
          demo: true,
        },
        {
          ownerId: carrierAcc.id,
          name: "ООО «НеваАвтобус»",
          model: "Mercedes-Benz Sprinter VIP",
          kind: "minibus",
          seats: 20,
          fleetSize: 14,
          experienceYears: 11,
          year: 2024,
          price: 29500,
          rating: 49,
          reviews: 19,
          verified: true,
          status: "active",
          subscriptionStatus: "active",
          subscriptionUntil: periodEnd,
          image: "/images/silver-minibus.jpg",
          gallery: ["/images/silver-minibus.jpg"],
          phone: "+7 (812) 410-25-80",
          email: "dispatch@neva-avtobus.ru",
          website: "@neva_avtobus",
          inn: "7810654321",
          ogrn: "1167847123456",
          licenseNumber: "АК-78-005812",
          paymentTerms: "Безналичный расчёт, ЭДО, СБП",
          directPaymentUrl: "https://pay.tbank.ru/neva-avtobus-demo",
          paymentRequisites:
            "ООО «НеваАвтобус» · ИНН 7810654321 · Р/с 40702810900000548210 в АО «ТБанк»",
          childrenAllowed: true,
          gaiNotificationSupport: true,
          childrenEquipment: ALL_CHILDREN_EQUIPMENT_KEYS,
          cities: [
            "Санкт-Петербург",
            "Москва",
            "Выборг",
            "Великий Новгород",
          ],
          amenities: ["climate", "wifi", "usb", "luggage", "glonass", "safety"],
          about:
            "Комфортабельный микроавтобус класса Турист для делегаций, трансферов в Пулково и школьных мини-групп.",
          demo: true,
        },
      ])
      .returning();
    ownedFleet = inserted;
  }

  const mainBus = ownedFleet[0];

  const existingSubs = await db
    .select({ id: carrierSubscriptions.id })
    .from(carrierSubscriptions)
    .where(eq(carrierSubscriptions.accountId, carrierAcc.id))
    .limit(1);

  if (!existingSubs.length) {
    await db.insert(carrierSubscriptions).values({
      accountId: carrierAcc.id,
      carrierId: mainBus.id,
      months: 1,
      amount: SUBSCRIPTION_PRICE,
      method: "invoice",
      status: "paid",
      serviceTitle:
        "Ежемесячная подписка на размещение автопарка в базе TransPort (TP)",
      invoiceNumber: "TP-261120-4990",
      actNumber: "АКТ-261120-4990",
      actIssuedAt: periodStart,
      payerName: "ООО «НеваАвтобус»",
      payerInn: "7810654321",
      periodStart,
      periodEnd,
      paidAt: periodStart,
    });
  }

  const existingOrders = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(eq(bookings.carrierId, mainBus.id))
    .limit(1);

  if (!existingOrders.length) {
    const [sampleCustomer] = await db
      .insert(accounts)
      .values({ name: "Елена Смирнова · Гимназия № 56", role: "passenger" })
      .returning();

    const [incomingOrder] = await db
      .insert(bookings)
      .values({
        accountId: sampleCustomer.id,
        carrierId: mainBus.id,
        origin: "Санкт-Петербург, Каменноостровский пр., 42 (Гимназия № 56)",
        destination: "Санкт-Петербург, Петергоф, Разводная ул., 2",
        date: "2026-12-12",
        passengers: 44,
        time: "09:30",
        pickup: "Каменноостровский пр., 42",
        contactName: "Елена Смирнова (Завуч)",
        phone: "+7 (921) 880-15-20",
        email: "gymnasium56@school.invalid",
        organization: "ГБОУ «Академическая гимназия № 56», ИНН 7813045120",
        notes:
          "Экскурсия двух параллельных классов (42 школьника + 3 учителя). Просьба подать уведомление в Госавтоинспекцию от вашего автопарка и выставить счёт для бухгалтерии.",
        isChildrenTrip: true,
        childrenUnder7: false,
        chaperonesCount: 3,
        gaiStatus: "preparing",
        status: "pending",
        amount: 46000,
        notification: "inbox",
        consentAt: new Date(),
        consentVersion: "transport-1",
      })
      .returning({ id: bookings.id });

    await db.insert(bookingMessages).values({
      bookingId: incomingOrder.id,
      senderRole: "customer",
      senderName: "Елена Смирнова (Гимназия № 56)",
      body: "Здравствуйте! Нам нужен автобус на 45+ мест со знаками «Перевозка детей» и жёлтым маячком на 12 декабря до Петергофа и обратно. Сможете подать уведомление в ГАИ и прислать договор фрахтования в этот чат?",
    });

    const existingBcasts = await db
      .select({ id: routeBroadcasts.id })
      .from(routeBroadcasts)
      .where(eq(routeBroadcasts.status, "open"))
      .limit(1);

    if (!existingBcasts.length) {
      await db.insert(routeBroadcasts).values({
        accountId: sampleCustomer.id,
        origin: "Санкт-Петербург, площадь Восстания",
        destination: "Карелия, горный парк Рускеала",
        originCity: "Санкт-Петербург",
        destinationCity: "Сортавала",
        date: "2026-12-19",
        time: "07:30",
        passengers: 38,
        isChildrenTrip: false,
        childrenUnder7: false,
        chaperonesCount: 0,
        targetBudget: 62000,
        contactName: "Дмитрий Корпоративный отдел",
        phone: "+7 (911) 200-30-40",
        email: "corp@company.invalid",
        organization: "ООО «СеверИТ», ИНН 7814552211",
        notes:
          "Корпоративный выезд сотрудников на 1 день, оплата по счёту от ООО.",
        status: "open",
      });
    }
  }

  return {
    ...carrierAcc,
    role: "carrier",
    sessionId: "00000000-0000-0000-0000-000000000002",
  };
}

export async function runSandboxRoleSwitch(
  a: Actor,
  b: Record<string, unknown>,
) {
  if (!isPreviewSandboxEnv()) {
    fail(
      "Быстрое переключение ролей доступно только в песочнице предпросмотра.",
      403,
    );
  }
  const target = str(b.role);
  if (target === "admin") {
    await startSession(a.id, { owner: true });
    return { ok: true, role: "admin" };
  }
  if (target === "carrier") {
    const carrier = await ensureDemoCarrierActor();
    await startSession(carrier.id);
    return { ok: true, role: "carrier" };
  }
  const [guest] = await db
    .insert(accounts)
    .values({ name: "Заказчик (Предпросмотр)", role: "guest" })
    .returning();
  await startSession(guest.id);
  return { ok: true, role: "guest" };
}
