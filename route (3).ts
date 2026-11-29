import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { db } from "@/db";
import {
  accountingDocuments,
  carriers,
  carrierSubscriptions,
} from "@/db/schema";
import { currentActor, runWithAuthContext } from "@/lib/server-auth";
import {
  ensureDemoAdminActor,
  ensureDemoCarrierActor,
  isPreviewSandboxEnv,
} from "@/lib/sandbox-switcher";
import { getBillingSettings } from "@/lib/subscriptions-media";
import { PRIVATE_HEADERS } from "@/lib/request-security";
import { money } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  return runWithAuthContext(req.nextUrl.searchParams.get("_tp"), async () => {
    const roleHint = req.nextUrl.searchParams.get("_role");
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

  const rawId = Number((await params).id);
  if (!Number.isInteger(rawId) || rawId < 1 || rawId > 2147483647) {
    return new Response("Документ не найден", {
      status: 404,
      headers: PRIVATE_HEADERS,
    });
  }

  const kind = req.nextUrl.searchParams.get("kind") || "invoice";
  const explicitDocId = Number(req.nextUrl.searchParams.get("docId") || 0);

  // Direct download of an uploaded accounting document
  if (explicitDocId > 0) {
    const [docRow] = await db
      .select({
        doc: accountingDocuments,
        ownerId: carriers.ownerId,
      })
      .from(accountingDocuments)
      .leftJoin(carriers, eq(carriers.id, accountingDocuments.carrierId))
      .where(eq(accountingDocuments.id, explicitDocId))
      .limit(1);

    if (
      !docRow ||
      (actor.role !== "admin" &&
        docRow.doc.accountId !== actor.id &&
        docRow.ownerId !== actor.id)
    ) {
      return new Response("Документ не найден", {
        status: 404,
        headers: PRIVATE_HEADERS,
      });
    }

    return new Response(
      new Uint8Array(Buffer.from(docRow.doc.content, "base64")),
      {
        headers: {
          ...PRIVATE_HEADERS,
          "Content-Type": docRow.doc.mime || "application/octet-stream",
          "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(docRow.doc.fileName.replace(/[\r\n\\/]/g, "_"))}`,
          "Content-Security-Policy":
            "default-src 'none'; sandbox; frame-ancestors 'none'",
          "X-Frame-Options": "DENY",
        },
      },
    );
  }

  const [subRow] = await db
    .select({
      sub: carrierSubscriptions,
      carrierOwnerId: carriers.ownerId,
    })
    .from(carrierSubscriptions)
    .leftJoin(carriers, eq(carriers.id, carrierSubscriptions.carrierId))
    .where(eq(carrierSubscriptions.id, rawId))
    .limit(1);

  if (
    !subRow ||
    (actor.role !== "admin" &&
      subRow.sub.accountId !== actor.id &&
      subRow.carrierOwnerId !== actor.id)
  ) {
    return new Response("Счёт не найден", {
      status: 404,
      headers: PRIVATE_HEADERS,
    });
  }

  const sub = subRow.sub;

  // If a custom uploaded file is attached for this kind, serve it directly
  const customDocId =
    kind === "act"
      ? sub.closingActDocId
      : kind === "proof"
        ? sub.paymentProofDocId
        : sub.customInvoiceDocId;

  if (customDocId) {
    const [uploaded] = await db
      .select()
      .from(accountingDocuments)
      .where(eq(accountingDocuments.id, customDocId))
      .limit(1);
    if (uploaded) {
      return new Response(
        new Uint8Array(Buffer.from(uploaded.content, "base64")),
        {
          headers: {
            ...PRIVATE_HEADERS,
            "Content-Type": uploaded.mime || "application/octet-stream",
            "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(uploaded.fileName.replace(/[\r\n\\/]/g, "_"))}`,
            "Content-Security-Policy":
              "default-src 'none'; sandbox; frame-ancestors 'none'",
            "X-Frame-Options": "DENY",
          },
        },
      );
    }
  }

  const billing = await getBillingSettings();
  const createdDateStr = new Date(sub.createdAt).toLocaleDateString("ru-RU");

  if (kind === "act") {
    const actNum =
      sub.actNumber || `АКТ-${sub.invoiceNumber.replace(/^TP-/, "")}`;
    const actDate = sub.actIssuedAt
      ? new Date(sub.actIssuedAt).toLocaleDateString("ru-RU")
      : new Date().toLocaleDateString("ru-RU");
    const periodInfo =
      sub.periodStart && sub.periodEnd
        ? `${new Date(sub.periodStart).toLocaleDateString("ru-RU")} — ${new Date(sub.periodEnd).toLocaleDateString("ru-RU")}`
        : `${sub.months} мес.`;

    const actLines = [
      `========================================================================`,
      `  АКТ СДАЧИ-ПРИЁМКИ ОКАЗАННЫХ УСЛУГ (УПД) № ${actNum} от ${actDate}`,
      `  к Счёту-оферте № ${sub.invoiceNumber} от ${createdDateStr}`,
      `========================================================================`,
      ``,
      `ИСПОЛНИТЕЛЬ (ОПЕРАТОР ПЛОЩАДКИ TRANSPORT):`,
      `  Наименование:       ${billing.recipientName}`,
      `  ИНН / КПП:          ${billing.inn}${billing.kpp ? ` / ${billing.kpp}` : ""}`,
      `  Расчётный счёт:     ${billing.settlementAccount} в ${billing.bankName} (БИК ${billing.bik})`,
      ``,
      `ЗАКАЗЧИК (ПЕРЕВОЗЧИК / КОНТРАГЕНТ):`,
      `  Организация / ИП:   ${sub.payerName}`,
      `  ИНН заказчика:      ${sub.payerInn || "не указан"}`,
      ``,
      `------------------------------------------------------------------------`,
      `  №  | Наименование оказанной услуги                   | Период | Сумма`,
      `------------------------------------------------------------------------`,
      `  1  | ${sub.serviceTitle || "Размещение в базе перевозчиков TransPort (TP)"}`,
      `     | Отчётный период: ${periodInfo}`,
      `     | Количество: ${sub.months} мес.   Ставка НДС: Без НДС`,
      `     | ИТОГО ОКАЗАНО УСЛУГ НА СУММУ: ${money(sub.amount)}`,
      `------------------------------------------------------------------------`,
      ``,
      `Вышеперечисленные услуги выполнены полностью и в срок.`,
      `Заказчик претензий по объёму, качеству и срокам оказания услуг не имеет.`,
      `Основание расчётов: Счёт № ${sub.invoiceNumber} от ${createdDateStr} (${sub.status === "paid" || sub.status === "demo_paid" ? "ОПЛАЧЕН ПОЛНОСТЬЮ" : "ОЖИДАЕТ ЗАВЕРШЕНИЯ РАСЧЁТОВ"}).`,
      ``,
      `ИСПОЛНИТЕЛЬ: ______________________ / ${billing.recipientName} /  М.П.`,
      ``,
      `ЗАКАЗЧИК:    ______________________ / ${sub.payerName} /          М.П.`,
    ].join("\n");

    return new Response(actLines, {
      headers: {
        ...PRIVATE_HEADERS,
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`Закрывающий-Акт-${actNum}.txt`)}`,
        "Content-Security-Policy":
          "default-src 'none'; sandbox; frame-ancestors 'none'",
        "X-Frame-Options": "DENY",
      },
    });
  }

  const lines = [
    `====================================================================`,
    `  TRANSPORT (TP) · СЧЁТ НА ОПЛАТУ № ${sub.invoiceNumber} от ${createdDateStr}`,
    `====================================================================`,
    ``,
    `ПОЛУЧАТЕЛЬ СРЕДСТВ (ВЛАДЕЛЕЦ ПЛОЩАДКИ TRANSPORT):`,
    `  Наименование:       ${billing.recipientName}`,
    `  ИНН:                ${billing.inn}${billing.kpp ? `   КПП: ${billing.kpp}` : ""}`,
    `  Банк получателя:    ${billing.bankName}`,
    `  БИК:                ${billing.bik}`,
    `  Расчётный счёт:     ${billing.settlementAccount}`,
    `  Корр. счёт:         ${billing.correspondentAccount}`,
    ``,
    `ПЛАТЕЛЬЩИК (ПЕРЕВОЗЧИК / КОНТРАГЕНТ):`,
    `  Организация / ИП:   ${sub.payerName}`,
    `  ИНН плательщика:    ${sub.payerInn || "не указан"}`,
    ``,
    `НАЗНАЧЕНИЕ ПЛАТЕЖА:`,
    `  Оплата по счёту № ${sub.invoiceNumber} от ${createdDateStr} за услугу:`,
    `  «${sub.serviceTitle || "Размещение услуг перевозчика в базе TransPort (TP)"}» (${sub.months} мес.). Без НДС.`,
    ``,
    `--------------------------------------------------------------------`,
    `  Услуга: ${sub.serviceTitle || "Размещение компании и автопарка на площадке TransPort"}`,
    `  Период: ${sub.months} мес. (${sub.months === 12 ? 365 : sub.months * 30} дн.)`,
    `  ИТОГО К ОПЛАТЕ: ${money(sub.amount)}`,
    `--------------------------------------------------------------------`,
    ``,
    `Статус счёта: ${sub.status === "paid" || sub.status === "demo_paid" ? "ОПЛАЧЕН" : sub.status === "invoice_reported" ? "ОЖИДАЕТ ПРОВЕРКИ ПОСТУПЛЕНИЯ НА Р/С" : "ОЖИДАЕТ ОПЛАТЫ"}`,
    `Закрывающие документы (Акт выполненных работ / УПД) формируются и`,
    `становятся доступны для скачивания бухгалтерией в Личном кабинете.`,
  ].join("\n");

  return new Response(lines, {
    headers: {
      ...PRIVATE_HEADERS,
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`Счёт-${sub.invoiceNumber}.txt`)}`,
      "Content-Security-Policy":
        "default-src 'none'; sandbox; frame-ancestors 'none'",
      "X-Frame-Options": "DENY",
    },
  });
  });
}
