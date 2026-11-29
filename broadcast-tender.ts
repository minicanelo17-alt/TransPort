import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  bookings,
  bookingMessages,
  broadcastOffers,
  carriers,
  routeBroadcasts,
} from "@/db/schema";
import {
  emailField,
  fail,
  intField,
  phoneField,
  rateLimit,
  required,
  str,
  type Actor,
} from "./server-auth";
import {
  dateText,
  money,
  parseAddressEndpoint,
  type BroadcastOffer,
  type RouteBroadcast,
} from "./types";

async function loadOffersByBroadcastIds(
  ids: number[],
  includePhone: boolean,
): Promise<Map<number, BroadcastOffer[]>> {
  const map = new Map<number, BroadcastOffer[]>();
  if (!ids.length) return map;

  const rows = await db
    .select({
      id: broadcastOffers.id,
      broadcastId: broadcastOffers.broadcastId,
      carrierId: carriers.id,
      carrierName: carriers.name,
      carrierModel: carriers.model,
      carrierImage: carriers.image,
      carrierSeats: carriers.seats,
      carrierFleetSize: carriers.fleetSize,
      carrierRating: carriers.rating,
      carrierReviews: carriers.reviews,
      carrierVerified: carriers.verified,
      carrierPhone: carriers.phone,
      price: broadcastOffers.price,
      vehicleProposed: broadcastOffers.vehicleProposed,
      comment: broadcastOffers.comment,
      status: broadcastOffers.status,
      createdAt: broadcastOffers.createdAt,
    })
    .from(broadcastOffers)
    .innerJoin(carriers, eq(carriers.id, broadcastOffers.carrierId))
    .where(inArray(broadcastOffers.broadcastId, ids))
    .orderBy(asc(broadcastOffers.price), asc(broadcastOffers.createdAt));

  for (const r of rows) {
    const list = map.get(r.broadcastId) || [];
    list.push({
      ...r,
      carrierPhone: includePhone ? r.carrierPhone : undefined,
    });
    map.set(r.broadcastId, list);
  }
  return map;
}

export async function listCustomerBroadcasts(
  accountId: string,
): Promise<RouteBroadcast[]> {
  const rows = await db
    .select()
    .from(routeBroadcasts)
    .where(eq(routeBroadcasts.accountId, accountId))
    .orderBy(desc(routeBroadcasts.createdAt))
    .limit(100);

  const offersMap = await loadOffersByBroadcastIds(
    rows.map((r) => r.id),
    true,
  );

  return rows.map((r) => ({
    id: r.id,
    origin: r.origin,
    destination: r.destination,
    originCity: r.originCity,
    destinationCity: r.destinationCity,
    date: r.date,
    time: r.time,
    passengers: r.passengers,
    isChildrenTrip: r.isChildrenTrip,
    childrenUnder7: r.childrenUnder7,
    chaperonesCount: r.chaperonesCount,
    targetBudget: r.targetBudget,
    notes: r.notes,
    organization: r.organization,
    status: r.status,
    acceptedOfferId: r.acceptedOfferId,
    bookingId: r.bookingId,
    offers: offersMap.get(r.id) || [],
    createdAt: r.createdAt,
  }));
}

export async function listOpenBroadcastsForCarriers(
  actor: Actor,
): Promise<RouteBroadcast[]> {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Moscow",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  const ownedCarriers = await db
    .select({ id: carriers.id })
    .from(carriers)
    .where(eq(carriers.ownerId, actor.id));
  const ownedIds = new Set(ownedCarriers.map((c) => c.id));

  const rows = await db
    .select()
    .from(routeBroadcasts)
    .where(eq(routeBroadcasts.status, "open"))
    .orderBy(desc(routeBroadcasts.createdAt))
    .limit(80);

  const activeRows = rows.filter((r) => r.date >= today);
  const offersMap = await loadOffersByBroadcastIds(
    activeRows.map((r) => r.id),
    false,
  );

  return activeRows.map((r) => ({
    id: r.id,
    origin: r.origin,
    destination: r.destination,
    originCity: r.originCity,
    destinationCity: r.destinationCity,
    date: r.date,
    time: r.time,
    passengers: r.passengers,
    isChildrenTrip: r.isChildrenTrip,
    childrenUnder7: r.childrenUnder7,
    chaperonesCount: r.chaperonesCount,
    targetBudget: r.targetBudget,
    notes: r.notes,
    organization: r.organization ? "Корпоративный / школьный заказ" : "",
    status: r.status,
    acceptedOfferId: r.acceptedOfferId,
    bookingId: r.bookingId,
    offers:
      actor.role === "admin"
        ? offersMap.get(r.id) || []
        : (offersMap.get(r.id) || []).filter((o) => ownedIds.has(o.carrierId)),
    createdAt: r.createdAt,
  }));
}

export async function runBroadcastAction(
  a: Actor,
  b: Record<string, unknown>,
) {
  const action = str(b.action);

  if (action === "createBroadcast") {
    await rateLimit(`bcast-create:${a.id}`, 12, 10 * 60000);
    const origParsed = parseAddressEndpoint(
      required(b.origin, "Откуда (город и адрес)", 180),
    );
    const destParsed = parseAddressEndpoint(
      required(b.destination, "Куда (город и адрес)", 180),
    );

    if (
      origParsed.full.trim().toLowerCase().replaceAll("ё", "е") ===
      destParsed.full.trim().toLowerCase().replaceAll("ё", "е")
    ) {
      fail(
        "Укажите разные точки отправления и назначения (например, разные адреса в городе или разные города).",
      );
    }

    const date = str(b.date, 10);
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Moscow",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date ||
      date < today
    ) {
      fail("Укажите корректную текущую или будущую дату поездки.");
    }

    const passengers = intField(b.passengers, 1, 200, "Пассажиры");
    const rawTime = str(b.time, 5) || "09:00";
    const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(rawTime) ? rawTime : "09:00";
    const isChildrenTrip = b.isChildrenTrip === true;
    const childrenUnder7 = isChildrenTrip && b.childrenUnder7 === true;
    const chaperonesCount = isChildrenTrip
      ? intField(b.chaperonesCount ?? 2, 1, 50, "Количество сопровождающих")
      : 0;

    const contactName = required(b.contactName, "Ваше имя", 100);
    const phone = phoneField(b.phone);
    const rawEmail = str(b.email, 240);
    const email = rawEmail ? emailField(rawEmail) : a.email || "";
    const organization = str(b.organization, 200);
    const notes = str(b.notes, 2000);
    const targetBudget =
      b.targetBudget !== undefined && String(b.targetBudget).trim() !== ""
        ? intField(b.targetBudget, 1000, 10000000, "Желаемый бюджет")
        : null;

    if (b.consent !== true) {
      fail("Подтвердите согласие на передачу заявки перевозчикам.");
    }

    const [created] = await db
      .insert(routeBroadcasts)
      .values({
        accountId: a.id,
        origin: origParsed.full,
        destination: destParsed.full,
        originCity: origParsed.city,
        destinationCity: destParsed.city,
        date,
        time,
        passengers,
        isChildrenTrip,
        childrenUnder7,
        chaperonesCount,
        targetBudget,
        contactName,
        phone,
        email,
        organization,
        notes,
        status: "open",
      })
      .returning({ id: routeBroadcasts.id });

    return { id: created.id };
  }

  if (action === "submitBroadcastOffer") {
    await rateLimit(`bcast-offer:${a.id}`, 30, 10 * 60000);
    const broadcastId = intField(b.broadcastId, 1, 2147483647, "Номер тендера");
    const carrierId = intField(b.carrierId, 1, 2147483647, "Транспорт");
    const price = intField(b.price, 500, 10000000, "Ваша цена за рейс");
    const comment =
      str(b.comment, 1000) ||
      "Готовы выполнить заказ по указанному маршруту и подать чистый автобус вовремя.";

    const [bcast] = await db
      .select()
      .from(routeBroadcasts)
      .where(eq(routeBroadcasts.id, broadcastId))
      .limit(1);
    if (!bcast || bcast.status !== "open") {
      fail("Эта заявка уже закрыта или заказчик выбрал исполнителя.", 409);
    }

    const [carrier] = await db
      .select()
      .from(carriers)
      .where(eq(carriers.id, carrierId))
      .limit(1);
    if (!carrier || (a.role !== "admin" && carrier.ownerId !== a.id)) {
      fail("Выберите транспорт из вашего автопарка.", 403);
    }

    if (bcast.isChildrenTrip && !carrier.childrenAllowed) {
      fail(
        "Это детский рейс (ОПГД по ПП РФ № 1527). Отметьте допуск к перевозке детей и наличие знаков/маячка в карточке вашего транспорта.",
        409,
      );
    }

    const vehicleProposed =
      str(b.vehicleProposed, 120) ||
      `${carrier.model} (${carrier.seats} мест)${bcast.isChildrenTrip ? " · ОПГД / ГАИ" : ""}`;

    const existing = await db
      .select({ id: broadcastOffers.id })
      .from(broadcastOffers)
      .where(
        and(
          eq(broadcastOffers.broadcastId, broadcastId),
          eq(broadcastOffers.carrierId, carrier.id),
        ),
      )
      .limit(1);

    if (existing.length) {
      await db
        .update(broadcastOffers)
        .set({ price, vehicleProposed, comment, status: "pending" })
        .where(eq(broadcastOffers.id, existing[0].id));
      return { id: existing[0].id, updated: true };
    }

    const [created] = await db
      .insert(broadcastOffers)
      .values({
        broadcastId,
        carrierId: carrier.id,
        price,
        vehicleProposed,
        comment,
        status: "pending",
      })
      .returning({ id: broadcastOffers.id });

    return { id: created.id };
  }

  if (action === "simulateBroadcastOffers") {
    const broadcastId = intField(b.broadcastId, 1, 2147483647, "Номер заявки");
    const [bcast] = await db
      .select()
      .from(routeBroadcasts)
      .where(
        and(
          eq(routeBroadcasts.id, broadcastId),
          eq(routeBroadcasts.accountId, a.id),
        ),
      )
      .limit(1);
    if (!bcast || bcast.status !== "open") {
      fail("Заявка не найдена или уже закрыта.", 404);
    }

    const demoPool = await db
      .select()
      .from(carriers)
      .where(
        and(
          eq(carriers.demo, true),
          eq(carriers.status, "active"),
          bcast.isChildrenTrip ? eq(carriers.childrenAllowed, true) : undefined,
        ),
      )
      .limit(6);

    const suitable = demoPool.filter((c) => c.seats >= bcast.passengers);
    const candidates = (suitable.length ? suitable : demoPool).slice(0, 3);
    if (!candidates.length) {
      fail("Нет демонстрационных перевозчиков для моделирования откликов.");
    }

    const base =
      bcast.targetBudget ||
      (bcast.originCity === bcast.destinationCity ? 18500 : 42000);
    const multipliers = [0.95, 1.04, 1.12];
    const sampleNotes = bcast.isChildrenTrip
      ? [
          `Автобус укомплектован по ПП РФ № 1527 (знаки «Перевозка детей», «60», жёлтый маячок 360°, СКЗИ, ГЛОНАСС). Подадим уведомление в Госавтоинспекцию сами под ключ!`,
          `Допуск ОПГД, водитель категории D со стажем 14 лет, ремни на каждом кресле. Готовы оформить договор фрахтования для школы и подать документы в ГАИ.`,
          `Лицензированный детский борт младше 5 лет, путевой лист в ГИС ЭПД, страховка ОСГОП. Поможем со схемой рассадки и уведомлением ГИБДД.`,
        ]
      : [
          `Готовы подать автобус точно по адресу (${bcast.origin}) за 20 минут до выезда. Договор и чек/счёт предоставим.`,
          `Свободен комфортабельный борт с климат-контролем и микрофоном. Оплата по счёту ООО/ИП или СБП без комиссии.`,
          `Выполним рейс под ключ, опытный водитель со стажем 12 лет, страховка пассажиров ОСГОП включена.`,
        ];

    let added = 0;
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      const already = await db
        .select({ id: broadcastOffers.id })
        .from(broadcastOffers)
        .where(
          and(
            eq(broadcastOffers.broadcastId, bcast.id),
            eq(broadcastOffers.carrierId, c.id),
          ),
        )
        .limit(1);
      if (already.length) continue;

      const offerPrice =
        Math.round((base * multipliers[i % multipliers.length]) / 500) * 500;
      await db.insert(broadcastOffers).values({
        broadcastId: bcast.id,
        carrierId: c.id,
        price: Math.max(5000, offerPrice),
        vehicleProposed: `${c.model} · ${c.seats} мест${bcast.isChildrenTrip ? " · ОПГД / ГАИ" : ""}`,
        comment: sampleNotes[i % sampleNotes.length],
        status: "pending",
      });
      added++;
    }

    return { ok: true, added };
  }

  if (action === "acceptBroadcastOffer") {
    const broadcastId = intField(b.broadcastId, 1, 2147483647, "Номер заявки");
    const offerId = intField(b.offerId, 1, 2147483647, "Предложение");

    const result = await db.transaction(async (tx) => {
      const [bcast] = await tx
        .select()
        .from(routeBroadcasts)
        .where(
          and(
            eq(routeBroadcasts.id, broadcastId),
            eq(routeBroadcasts.accountId, a.id),
          ),
        )
        .for("update")
        .limit(1);

      if (!bcast) fail("Заявка не найдена.", 404);
      if (bcast.status !== "open") {
        fail("Вы уже выбрали перевозчика по этой заявке.", 409);
      }

      const [offerRow] = await tx
        .select({ offer: broadcastOffers, carrier: carriers })
        .from(broadcastOffers)
        .innerJoin(carriers, eq(carriers.id, broadcastOffers.carrierId))
        .where(
          and(
            eq(broadcastOffers.id, offerId),
            eq(broadcastOffers.broadcastId, bcast.id),
          ),
        )
        .limit(1);

      if (!offerRow) fail("Предложение перевозчика не найдено.", 404);

      const { offer, carrier } = offerRow;
      const origParsed = parseAddressEndpoint(bcast.origin);

      const [booking] = await tx
        .insert(bookings)
        .values({
          accountId: a.id,
          carrierId: carrier.id,
          origin: bcast.origin,
          destination: bcast.destination,
          date: bcast.date,
          passengers: bcast.passengers,
          time: bcast.time,
          pickup: origParsed.address || bcast.origin,
          contactName: bcast.contactName,
          phone: bcast.phone,
          email: bcast.email,
          organization: bcast.organization,
          notes: bcast.notes,
          isChildrenTrip: bcast.isChildrenTrip,
          childrenUnder7: bcast.childrenUnder7,
          chaperonesCount: bcast.chaperonesCount,
          gaiStatus: bcast.isChildrenTrip ? "preparing" : "none",
          status: "approved",
          amount: offer.price,
          notification: carrier.demo ? "demo" : "inbox",
          consentAt: new Date(),
          consentVersion: "transport-1",
        })
        .returning({ id: bookings.id });

      await tx.insert(bookingMessages).values({
        bookingId: booking.id,
        senderRole: "customer",
        senderName: bcast.contactName,
        body: `Заявка всем перевозчикам № ТЗ-${String(bcast.id).padStart(4, "0")}${bcast.isChildrenTrip ? " (ДЕТСКИЙ РЕЙС · ОПГД)" : ""}:\nМаршрут: ${bcast.origin} → ${bcast.destination}\nДата: ${dateText(bcast.date, true)}, ${bcast.time}, ${bcast.passengers} пасс.${bcast.notes ? `\nПожелания: ${bcast.notes}` : ""}`,
      });

      await tx.insert(bookingMessages).values({
        bookingId: booking.id,
        senderRole: "carrier",
        senderName: carrier.name,
        body: `${offer.comment}\nТранспорт: ${offer.vehicleProposed}. Вы выбрали наше предложение (${money(offer.price)}) — направляем реквизиты для прямой оплаты и готовы обменяться документами в этом чате.`,
        offerAmount: offer.price,
        offerPaymentUrl: carrier.directPaymentUrl || null,
        offerRequisites:
          carrier.paymentRequisites ||
          `ООО «${carrier.name}» · ИНН ${carrier.inn || "—"} · Тел./СБП ${carrier.phone}`,
      });

      await tx
        .update(broadcastOffers)
        .set({
          status: sql`case when ${broadcastOffers.id} = ${offer.id} then 'accepted' else 'declined' end`,
        })
        .where(eq(broadcastOffers.broadcastId, bcast.id));

      await tx
        .update(routeBroadcasts)
        .set({
          status: "matched",
          acceptedOfferId: offer.id,
          bookingId: booking.id,
        })
        .where(eq(routeBroadcasts.id, bcast.id));

      return { bookingId: booking.id, carrierName: carrier.name };
    });

    return result;
  }

  if (action === "cancelBroadcast") {
    const broadcastId = intField(b.broadcastId, 1, 2147483647, "Номер заявки");
    const updated = await db
      .update(routeBroadcasts)
      .set({ status: "cancelled" })
      .where(
        and(
          eq(routeBroadcasts.id, broadcastId),
          eq(routeBroadcasts.accountId, a.id),
          eq(routeBroadcasts.status, "open"),
        ),
      )
      .returning({ id: routeBroadcasts.id });
    if (!updated.length) fail("Заявка не найдена или уже закрыта.", 404);
    return { ok: true };
  }

  fail("Неизвестное действие тендера.", 404);
}
