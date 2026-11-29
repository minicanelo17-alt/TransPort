import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  bookings,
  bookingMessages,
  carriers,
  documents,
} from "@/db/schema";
import {
  fail,
  intField,
  rateLimit,
  str,
  type Actor,
} from "./server-auth";
import { GAI_STATUS_LABELS, evaluateChildrenTripRules } from "./children-opgd";
import { dateText, money, type ChatMessage } from "./types";

const ALLOWED_EXT_MIME: Record<string, string> = {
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

function detectSafeMime(fileName: string, providedMime: string) {
  const ext = fileName.split(".").pop()?.toLowerCase() || "";
  if (ALLOWED_EXT_MIME[ext]) return ALLOWED_EXT_MIME[ext];
  if (Object.values(ALLOWED_EXT_MIME).includes(providedMime)) {
    return providedMime;
  }
  fail(
    "Разрешены файлы PDF, JPG, PNG, WebP, DOC/DOCX, XLS/XLSX или TXT до 2,5 МБ.",
  );
}

export async function listBookingMessages(
  bookingId: number,
): Promise<ChatMessage[]> {
  const rows = await db
    .select()
    .from(bookingMessages)
    .where(eq(bookingMessages.bookingId, bookingId))
    .orderBy(asc(bookingMessages.createdAt), asc(bookingMessages.id))
    .limit(250);

  return rows.map((r) => ({
    id: r.id,
    senderRole: (r.senderRole as ChatMessage["senderRole"]) || "customer",
    senderName: r.senderName,
    body: r.body,
    attachmentId: r.attachmentId,
    attachmentName: r.attachmentName,
    offerAmount: r.offerAmount,
    offerPaymentUrl: r.offerPaymentUrl,
    offerRequisites: r.offerRequisites,
    createdAt: r.createdAt,
  }));
}

async function authorizedOrder(id: unknown, actor: Actor) {
  const bookingId = intField(id, 1, 2147483647, "Номер заявки");
  const [row] = await db
    .select({ b: bookings, c: carriers })
    .from(bookings)
    .innerJoin(carriers, eq(carriers.id, bookings.carrierId))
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
  if (!row) fail("Заявка не найдена.", 404);
  return row;
}

export async function createInitialBookingMessage(params: {
  bookingId: number;
  contactName: string;
  origin: string;
  destination: string;
  date: string;
  passengers: number;
  pickup: string;
  time: string;
  organization: string;
  notes: string;
  isChildrenTrip?: boolean;
  childrenUnder7?: boolean;
  chaperonesCount?: number;
}) {
  const parts = [
    `Маршрут: ${params.origin} → ${params.destination}`,
    `Дата: ${dateText(params.date, true)}, ${params.passengers} чел.`,
  ];
  if (params.isChildrenTrip) {
    parts.push(
      `⚠️ РЕЙС С ДЕТЬМИ (ОПГД по ПП РФ № 1527): требуется знак «Перевозка детей», ограничение 60 км/ч, жёлтый маячок 360° и подача уведомления в Госавтоинспекцию.${params.childrenUnder7 ? " В группе есть дети младше 7 лет." : ""}${params.chaperonesCount ? ` Сопровождающих взрослых: ${params.chaperonesCount}.` : ""}`,
    );
  }
  if (params.pickup && params.pickup !== "Уточним в чате") {
    parts.push(`Подача: ${params.pickup} (${params.time})`);
  }
  if (params.organization) {
    parts.push(`Организация: ${params.organization}`);
  }
  if (params.notes) {
    parts.push(`Комментарий: ${params.notes}`);
  }
  await db.insert(bookingMessages).values({
    bookingId: params.bookingId,
    senderRole: "customer",
    senderName: params.contactName,
    body: parts.join("\n"),
  });
}

export async function runDealChatAction(
  a: Actor,
  b: Record<string, unknown>,
) {
  const action = str(b.action);
  await rateLimit(`chat:${a.id}`, 45, 60000);

  const { b: order, c } = await authorizedOrder(b.id, a);
  const isCarrierSide =
    a.role === "admin" || a.id === c.ownerId || a.id === order.delegateId;
  const actingAsCarrier =
    isCarrierSide && (b.asProvider === true || order.accountId !== a.id);

  if (action === "updateGaiStatus") {
    const gaiStatus = str(b.gaiStatus, 40) || "submitted";
    if (!GAI_STATUS_LABELS[gaiStatus]) {
      fail("Некорректный статус уведомления Госавтоинспекции.");
    }
    const gaiRegNumber = str(b.gaiRegNumber, 80);

    await db.transaction(async (tx) => {
      await tx
        .update(bookings)
        .set({
          isChildrenTrip: true,
          gaiStatus,
          gaiRegNumber: gaiRegNumber || order.gaiRegNumber || null,
        })
        .where(eq(bookings.id, order.id));

      await tx.insert(bookingMessages).values({
        bookingId: order.id,
        senderRole: actingAsCarrier ? "carrier" : "customer",
        senderName: actingAsCarrier ? c.name : order.contactName,
        body: `Госавтоинспекция (ОПГД): ${GAI_STATUS_LABELS[gaiStatus]}${gaiRegNumber ? ` · Рег. № ${gaiRegNumber}` : ""}.`,
      });
    });

    return { ok: true };
  }

  if (action === "sendChatMessage") {
    if (["cancelled", "declined"].includes(order.status)) {
      fail("Заявка закрыта. Отправка новых сообщений недоступна.", 409);
    }

    const textBody = str(b.body, 2500);
    const rawFile = str(b.fileBase64, 3500000);
    const rawFileName = str(b.fileName, 150).replace(/[\\/\r\n]/g, "_");
    const rawFileMime = str(b.fileMime, 120);

    const hasOffer =
      actingAsCarrier && b.offerAmount !== undefined && b.offerAmount !== "";
    const offerAmount = hasOffer
      ? intField(b.offerAmount, 100, 5000000, "Сумма к оплате")
      : null;

    let offerPaymentUrl: string | null = null;
    if (actingAsCarrier && str(b.offerPaymentUrl, 600)) {
      const candidate = str(b.offerPaymentUrl, 600);
      if (!/^https:\/\/[^\s"'<>]+$/i.test(candidate)) {
        fail("Платёжная ссылка перевозчика должна начинаться с https://");
      }
      offerPaymentUrl = candidate;
    }
    const offerRequisites = actingAsCarrier
      ? str(b.offerRequisites, 600) || null
      : null;

    if (!textBody && !rawFile && !offerAmount) {
      fail("Напишите сообщение или прикрепите документ.");
    }

    let attachmentId: number | null = null;
    let attachmentName: string | null = null;

    if (rawFile) {
      if (!rawFileName) fail("Укажите имя прикрепляемого файла.");
      const safeMime = detectSafeMime(rawFileName, rawFileMime);
      const buf = Buffer.from(rawFile, "base64");
      if (buf.length < 4 || buf.length > 2.5 * 1024 * 1024) {
        fail("Размер файла должен быть не более 2,5 МБ.");
      }
      if (
        safeMime === "application/pdf" &&
        buf.subarray(0, 5).toString() !== "%PDF-"
      ) {
        fail(
          "Файл с расширением .pdf повреждён или не является PDF-документом.",
        );
      }

      const [savedDoc] = await db
        .insert(documents)
        .values({
          bookingId: order.id,
          senderRole: actingAsCarrier ? "carrier" : "customer",
          name: rawFileName,
          content: rawFile,
          mime: safeMime,
        })
        .returning({ id: documents.id });

      attachmentId = savedDoc.id;
      attachmentName = rawFileName;
    }

    const senderName = actingAsCarrier ? c.name : order.contactName;
    const finalBody =
      textBody ||
      (offerAmount
        ? `Согласовали стоимость поездки: ${money(offerAmount)}. Направляем реквизиты для прямой оплаты.`
        : `Прикреплён документ: ${attachmentName}`);

    await db.transaction(async (tx) => {
      await tx.insert(bookingMessages).values({
        bookingId: order.id,
        senderRole: actingAsCarrier ? "carrier" : "customer",
        senderName,
        body: finalBody,
        attachmentId,
        attachmentName,
        offerAmount,
        offerPaymentUrl,
        offerRequisites,
      });

      if (offerAmount && order.status === "pending") {
        await tx.execute(sql`select pg_advisory_xact_lock(${c.id})`);
        if (!c.demo) {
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
          if (busy.length && busy[0].id !== order.id) {
            fail(
              "На эту дату транспорт уже забронирован другим заказчиком.",
              409,
            );
          }
        }
        await tx
          .update(bookings)
          .set({ status: "approved", amount: offerAmount })
          .where(eq(bookings.id, order.id));
      } else if (offerAmount) {
        await tx
          .update(bookings)
          .set({ amount: offerAmount })
          .where(eq(bookings.id, order.id));
      }
    });

    return { ok: true };
  }

  if (action === "demoApprove") {
    if (!c.demo || order.accountId !== a.id) {
      fail("Демо-ответ доступен только для демонстрационного каталога.", 403);
    }

    const rules = order.isChildrenTrip
      ? evaluateChildrenTripRules({
          origin: order.origin,
          destination: order.destination,
          date: order.date,
          time: order.time,
          passengers: order.passengers,
          busSeats: c.seats,
          childrenUnder7: order.childrenUnder7,
        })
      : null;

    const demoGaiNum = order.isChildrenTrip
      ? `УВ-78-${String(10400 + order.id)}`
      : null;

    const docName = order.isChildrenTrip
      ? `Договор-фрахтования-ОПГД-TP-${order.id}.txt`
      : `Договор-и-счёт-TP-${order.id}.txt`;

    const docContent = Buffer.from(
      [
        `ДОГОВОР ФРАХТОВАНИЯ И СЧЁТ № TP-${order.id} (ДЕМО-ОБРАЗЕЦ)`,
        `--------------------------------------------------------------`,
        `Перевозчик: ${c.name} (ИНН ${c.inn || "7810452310"}, лицензия ${c.licenseNumber || "АК-78-001420"})`,
        `Транспорт: ${c.model}, ${c.seats} мест (автопарк: ${c.fleetSize} ед.)`,
        `Маршрут: ${order.origin} — ${order.destination}`,
        `Дата отправления: ${dateText(order.date, true)}, ${order.time}`,
        `Пассажиры: ${order.passengers} чел.${order.isChildrenTrip ? " (Организованная группа детей по ПП РФ № 1527)" : ""}`,
        ...(rules
          ? [
              `Оснащение ОПГД: знаки «Перевозка детей», «60 км/ч», жёлтый маячок 360°, ремни, СКЗИ, ГЛОНАСС`,
              `Уведомление в Госавтоинспекцию: зарегистрировано № ${demoGaiNum}`,
            ]
          : []),
        `Заказчик: ${order.contactName} (${order.phone})`,
        ``,
        `ИТОГО К ПРЯМОЙ ОПЛАТЕ ПЕРЕВОЗЧИКУ: ${money(order.amount)}`,
        `Реквизиты перевозчика: ${c.paymentRequisites || `ООО «${c.name}», СБП ${c.phone}`}`,
        `Комиссия площадки TransPort: 0 ₽`,
      ].join("\n"),
    ).toString("base64");

    await db.transaction(async (tx) => {
      const [doc] = await tx
        .insert(documents)
        .values({
          bookingId: order.id,
          senderRole: "carrier",
          name: docName,
          content: docContent,
          mime: "text/plain; charset=utf-8",
        })
        .returning({ id: documents.id });

      const bodyText = order.isChildrenTrip
        ? `Здравствуйте, ${order.contactName}! Подтверждаем детский рейс по ПП РФ № 1527 на автобусе ${c.model} (знаки «Перевозка детей», «60 км/ч», жёлтый маячок 360° и ремни безопасности проверены). Подали уведомление в Госавтоинспекцию (рег. № ${demoGaiNum}). Прикрепляю договор фрахтования — от вас потребуется список детей и сопровождающих.`
        : `Здравствуйте, ${order.contactName}! Автобус ${c.model} (${c.seats} мест) свободен на ${dateText(order.date)}. Прикрепляю договор фрахтования и реквизиты компании для прямой оплаты без комиссии.`;

      await tx.insert(bookingMessages).values({
        bookingId: order.id,
        senderRole: "carrier",
        senderName: `${c.name} · Диспетчер`,
        body: bodyText,
        attachmentId: doc.id,
        attachmentName: docName,
        offerAmount: order.amount,
        offerRequisites:
          c.paymentRequisites ||
          `ООО «${c.name}» · ИНН ${c.inn || "7810452310"} · СБП ${c.phone}`,
        offerPaymentUrl: c.directPaymentUrl || null,
      });

      await tx
        .update(bookings)
        .set({
          status: "approved",
          ...(demoGaiNum
            ? { gaiStatus: "confirmed", gaiRegNumber: demoGaiNum }
            : {}),
        })
        .where(eq(bookings.id, order.id));
    });

    return { ok: true };
  }

  if (action === "confirmDirectPayment") {
    if (order.accountId !== a.id && !actingAsCarrier) {
      fail("Нет доступа к заявке.", 403);
    }
    const nextStatus = c.demo ? "demo_paid" : "paid";
    await db.transaction(async (tx) => {
      await tx
        .update(bookings)
        .set({ status: nextStatus, documentsAccepted: true })
        .where(eq(bookings.id, order.id));

      await tx.insert(bookingMessages).values({
        bookingId: order.id,
        senderRole: actingAsCarrier ? "carrier" : "customer",
        senderName: actingAsCarrier ? c.name : order.contactName,
        body: actingAsCarrier
          ? `Подтверждаем получение оплаты ${money(order.amount)}. Автобус официально закреплён за вашим рейсом!`
          : `Оплата ${money(order.amount)} направлена напрямую перевозчику. Бронирование подтверждено.`,
      });
    });

    return { ok: true, status: nextStatus };
  }

  fail("Неизвестное действие чата.", 404);
}
