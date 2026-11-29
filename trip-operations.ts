import { randomBytes } from "node:crypto";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { bookings, carriers, carrierReviews } from "@/db/schema";
import {
  digest,
  fail,
  intField,
  required,
  str,
  type Actor,
} from "./server-auth";
export async function tripOperation(
  a: Actor,
  b: Record<string, unknown>,
  baseUrl: string,
) {
  if (b.action === "availability") {
    const id = intField(b.carrierId, 1, 2147483647, "Перевозчик"),
      date = str(b.date, 10);
    const today = new Date().toISOString().slice(0, 10);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date ||
      date < today
    )
      fail("Выберите текущую или будущую дату.");
    await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(${id})`);
      const [c] = await tx
        .select()
        .from(carriers)
        .where(eq(carriers.id, id))
        .limit(1);
      if (!c || (a.role !== "admin" && c.ownerId !== a.id))
        fail("Нет доступа к календарю.", 403);
      if (b.block === true) {
        const used = await tx
          .select({ id: bookings.id })
          .from(bookings)
          .where(
            and(
              eq(bookings.carrierId, id),
              eq(bookings.date, date),
              inArray(bookings.status, ["approved", "paid"]),
            ),
          )
          .limit(1);
        if (used.length)
          fail(
            "На эту дату уже есть согласованная поездка. Транспорт автоматически скрыт из поиска.",
          );
      }
      const dates = c.unavailableDates.filter((d) => d >= today && d !== date);
      if (b.block === true) dates.push(date);
      if (dates.length > 730)
        fail("В календаре можно указать до 730 занятых дат.");
      await tx
        .update(carriers)
        .set({ unavailableDates: dates.sort() })
        .where(eq(carriers.id, id));
    });
    return { ok: true };
  }
  const id = intField(b.id, 1, 2147483647, "Номер заявки");
  const [row] = await db
    .select({ order: bookings, carrier: carriers })
    .from(bookings)
    .innerJoin(carriers, eq(bookings.carrierId, carriers.id))
    .where(
      and(
        eq(bookings.id, id),
        a.role === "admin"
          ? undefined
          : or(
              eq(bookings.accountId, a.id),
              eq(bookings.delegateId, a.id),
              eq(carriers.ownerId, a.id),
            ),
      ),
    )
    .limit(1);
  if (!row) fail("Заявка не найдена.", 404);
  const { order, carrier } = row;
  if (b.action === "dispatchLink") {
    if (a.role !== "admin" && carrier.ownerId !== a.id)
      fail("Нет доступа к заявке.", 403);
    if (carrier.demo || order.status !== "pending")
      fail("Ссылка доступна только для новой реальной заявки.");
    const key = randomBytes(32).toString("hex");
    await db
      .update(bookings)
      .set({
        accessHash: digest(key),
        accessExpiresAt: new Date(Date.now() + 24 * 3600000),
        delegateId: null,
      })
      .where(eq(bookings.id, id));
    return {
      url: `${baseUrl}/?view=carrier#invite=${key}`,
      email: carrier.email,
    };
  }
  if (b.action === "review") {
    if (order.accountId !== a.id)
      fail("Отзыв может оставить только заказчик.", 403);
    if (
      order.status !== "paid" ||
      order.date >= new Date().toISOString().slice(0, 10) ||
      carrier.demo
    )
      fail("Отзыв доступен после завершения оплаченной поездки.");
    const stars = intField(b.stars, 1, 5, "Оценка"),
      message = required(b.message, "Отзыв", 1500);
    const parts = order.contactName.trim().split(/\s+/);
    const author =
      parts[0] + (parts.length > 1 ? ` ${parts[1].slice(0, 1)}.` : "");
    await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(${carrier.id})`);
      const created = await tx
        .insert(carrierReviews)
        .values({
          bookingId: id,
          carrierId: carrier.id,
          author,
          stars,
          message,
        })
        .onConflictDoNothing({ target: carrierReviews.bookingId })
        .returning({ id: carrierReviews.id });
      if (!created.length) fail("Вы уже оценили эту поездку.", 409);
      const [score] = await tx
        .select({
          rating: sql<number>`round(avg(${carrierReviews.stars}) * 10)::integer`,
          count: sql<number>`count(*)::integer`,
        })
        .from(carrierReviews)
        .where(eq(carrierReviews.carrierId, carrier.id));
      await tx
        .update(carriers)
        .set({ rating: score.rating, reviews: score.count })
        .where(eq(carriers.id, carrier.id));
    });
    return { ok: true };
  }
  fail("Неизвестное действие.", 404);
}
