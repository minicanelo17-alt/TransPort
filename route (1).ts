import { and, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { bookings, carriers } from "@/db/schema";
import { currentActor, runWithAuthContext } from "@/lib/server-auth";
import {
  ensureDemoAdminActor,
  ensureDemoCarrierActor,
  isPreviewSandboxEnv,
} from "@/lib/sandbox-switcher";
import { evaluateChildrenTripRules } from "@/lib/children-opgd";
import { PRIVATE_HEADERS } from "@/lib/request-security";
import { dateText } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const parsedUrl = new URL(req.url);
  return runWithAuthContext(
    parsedUrl.searchParams.get("_tp"),
    async () => {
      const roleHint = parsedUrl.searchParams.get("_role");
      const actor =
        isPreviewSandboxEnv() && roleHint === "admin"
          ? await ensureDemoAdminActor()
          : isPreviewSandboxEnv() && roleHint === "carrier"
            ? await ensureDemoCarrierActor()
            : await currentActor(isPreviewSandboxEnv());
  if (!actor) {
    return new Response("Сеанс завершён", {
      status: 401,
      headers: PRIVATE_HEADERS,
    });
  }

  const bookingId = Number((await params).id);
  if (!Number.isInteger(bookingId) || bookingId < 1 || bookingId > 2147483647) {
    return new Response("Заявка не найдена", {
      status: 404,
      headers: PRIVATE_HEADERS,
    });
  }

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

  if (!row) {
    return new Response("Заявка не найдена", {
      status: 404,
      headers: PRIVATE_HEADERS,
    });
  }

  const { b, c } = row;
  const rules = evaluateChildrenTripRules({
    origin: b.origin,
    destination: b.destination,
    date: b.date,
    time: b.time,
    passengers: b.passengers,
    busSeats: c.seats,
    childrenUnder7: b.childrenUnder7,
  });

  const chaperones = Math.max(rules.minChaperones, b.chaperonesCount || 0);

  const docText = [
    `==========================================================================`,
    `  ПАКЕТ ДОКУМЕНТОВ ДЛЯ ОРГАНИЗОВАННОЙ ПЕРЕВОЗКИ ГРУППЫ ДЕТЕЙ (ОПГД)`,
    `  (в соответствии с Постановлением Правительства РФ от 23.09.2020 № 1527)`,
    `  Сделка № TP-${String(b.id).padStart(4, "0")} · Площадка TransPort`,
    `==========================================================================`,
    ``,
    `1. ЧАСТЬ I. УВЕДОМЛЕНИЕ В ПОДРАЗДЕЛЕНИЕ ГОСАВТОИНСПЕКЦИИ МВД РОССИИ`,
    `   Тип обращения: ${rules.gaiActionTitle}`,
    `   Регистрационный статус в сделке: ${b.gaiRegNumber ? `Зарегистрировано № ${b.gaiRegNumber}` : "Подготовлено к подаче"}`,
    ``,
    `   СВЕДЕНИЯ О ФРАХТОВЩИКЕ (ПЕРЕВОЗЧИКЕ):`,
    `   - Наименование:      ${c.name}`,
    `   - ИНН / ОГРН:        ${c.inn || "____________"}${c.ogrn ? ` / ${c.ogrn}` : ""}`,
    `   - Лицензия АК:       ${c.licenseNumber || "____________________"}`,
    `   - Контактный тел.:   ${c.phone}`,
    ``,
    `   СВЕДЕНИЯ О ФРАХТОВАТЕЛЕ (ЗАКАЗЧИКЕ / ОРГАНИЗАТОРЕ):`,
    `   - Заказчик / Школа:  ${b.organization || b.contactName}`,
    `   - Ответственное лицо:${b.contactName} (тел. ${b.phone})`,
    ``,
    `   ПРОГРАММА И ПАРАМЕТРЫ МАРШРУТА:`,
    `   - Дата и время:      ${dateText(b.date, true)}, подача в ${b.time}`,
    `   - Адрес посадки:     ${b.origin}${b.pickup && b.pickup !== "Уточним в чате" ? ` (${b.pickup})` : ""}`,
    `   - Адрес назначения:  ${b.destination}`,
    `   - Тип сообщения:     ${rules.isIntercity ? "Междугородное (подача в ГАИ минимум за 48 ч)" : "Городское / пригородное (подача в ГАИ минимум за 24 ч)"}`,
    `   - Количество детей:  ${b.passengers} чел.${b.childrenUnder7 ? " (в группе есть дети младше 7 лет — маршрут не более 4 ч!)" : ""}`,
    `   - Сопровождающих:    не менее ${chaperones} взр. (у каждой двери автобуса)`,
    `   - Кол-во автобусов:  ${rules.estimatedBuses} ед. (${c.model}, ${c.seats} мест, ${c.year} г.в.)`,
    ``,
    `   СВЕДЕНИЯ ОБ АВТОБУСЕ И ВОДИТЕЛЕ (заполняется перевозчиком перед рейсом):`,
    `   - Гос. рег. знак ТС: ___________________  Диагностическая карта № ________________`,
    `   - Тахограф СКЗИ №:   ___________________  Аппаратура ЭРА-ГЛОНАСС: исправна`,
    `   - ФИО водителя:      _____________________________________________________________`,
    `   - ВУ категории «D»:  серия ______ № __________ (стаж кат. D ≥ 1 года из последних 2 лет,`,
    `                        без лишения прав и адм. ареста за последний год)`,
    ``,
    `--------------------------------------------------------------------------`,
    `2. ЧАСТЬ II. ЧЕК-ЛИСТ ОБЯЗАТЕЛЬНОЙ ЭКИПИРОВКИ АВТОБУСА ПЕРЕД ВЫЕЗДОМ:`,
    `   [ ] Спереди и сзади установлены жёлтые знаки «Перевозка детей» (п. 23.6 ПДД)`,
    `   [ ] На задней части кузова слева установлен знак «Ограничение скорости 60 км/ч»`,
    `   [ ] На крыше установлен и включён при движении жёлтый/оранжевый маячок 360°`,
    `   [ ] Все пассажирские кресла оборудованы исправными ремнями безопасности`,
    `   [ ] В салоне имеются 2 огнетушителя и укомплектованные медицинские аптечки`,
    `   [ ] Оформлен предрейсовый медосмотр водителя и техконтроль ТС (ГИС ЭПД)`,
    ...(rules.estimatedBuses >= 3
      ? [
          `   [ ] Табличка номера автобуса в колонне установлена на лобовом стекле справа`,
          `   [ ] Получено решение ГАИ по заявке на сопровождение патрульными автомобилями`,
        ]
      : []),
    ``,
    `--------------------------------------------------------------------------`,
    `3. ЧАСТЬ III. СПИСОК ДЕТЕЙ И СОПРОВОЖДАЮЩИХ ЛИЦ (находится на борту у старшего):`,
    ``,
    `   СОПРОВОЖДАЮЩИЕ ЛИЦА (ФИО полностью, контактный телефон, № двери/места):`,
    `   1. ______________________________________________ Тел.: +7 ________________`,
    `   2. ______________________________________________ Тел.: +7 ________________`,
    ``,
    `   СПИСОК ДЕТЕЙ (ФИО ребёнка, дата рождения / возраст, телефон родителя, № места):`,
    `   1. ____________________________________ Д.р.: __.__.20__  Тел. род.: +7 ____________  Место: ___`,
    `   2. ____________________________________ Д.р.: __.__.20__  Тел. род.: +7 ____________  Место: ___`,
    `   3. ____________________________________ Д.р.: __.__.20__  Тел. род.: +7 ____________  Место: ___`,
    `   4. ____________________________________ Д.р.: __.__.20__  Тел. род.: +7 ____________  Место: ___`,
    `   5. ____________________________________ Д.р.: __.__.20__  Тел. род.: +7 ____________  Место: ___`,
    `   (...продолжите по числу детей: всего ${b.passengers} чел. Посадка лиц вне списка строго запрещена п. 16 ПП № 1527!)`,
    ``,
    `Подпись ответственного организатора: __________________ / ${b.contactName} /`,
    `Подпись представителя перевозчика:   __________________ / ${c.name} /`,
  ].join("\n");

  return new Response(docText, {
    headers: {
      ...PRIVATE_HEADERS,
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`Пакет-ГАИ-ОПГД-TP-${b.id}.txt`)}`,
      "Content-Security-Policy":
        "default-src 'none'; sandbox; frame-ancestors 'none'",
      "X-Frame-Options": "DENY",
    },
  });
    },
  );
}
