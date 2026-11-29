"use client";
import { useState } from "react";
import {
  ArrowRight,
  Building2,
  Check,
  CircleCheck,
  CreditCard,
  Download,
  FileCheck2,
  FileText,
  Landmark,
  Paperclip,
  ShieldCheck,
  Sparkles,
  Upload,
  Wallet,
} from "lucide-react";
import {
  SUBSCRIPTION_PRICE,
  SUB_STATUS,
  money,
  type AccountingDoc,
  type BillingRequisites,
  type Carrier,
  type CarrierSubscription,
} from "@/lib/types";
import {
  downloadAccountingDoc,
  downloadClosingAct,
  downloadInvoice,
  errorText,
  perform,
  type Notify,
} from "@/lib/client";
import { Button, Field, Modal, Notice } from "./ui";

export function SubscriptionModal({
  billing,
  primaryCarrier,
  onClose,
  onSuccess,
  notify,
}: {
  billing: BillingRequisites;
  primaryCarrier?: Carrier;
  onClose: () => void;
  onSuccess: () => Promise<void>;
  notify: Notify;
}) {
  const basePrice = billing.subscriptionPrice || SUBSCRIPTION_PRICE;
  const [months, setMonths] = useState<1 | 3 | 12>(1);
  const [method, setMethod] = useState<"online" | "invoice">("online");
  const [payerName, setPayerName] = useState(primaryCarrier?.name || "");
  const [payerInn, setPayerInn] = useState(primaryCarrier?.inn || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [createdInvoice, setCreatedInvoice] = useState<{
    id: number;
    invoiceNumber: string;
  } | null>(null);

  const totalAmount =
    months === 1
      ? basePrice
      : months === 3
        ? basePrice * 3
        : basePrice * 11;

  async function handlePay(useDemo = false) {
    setBusy(true);
    setError("");
    try {
      const res = await perform<{
        url?: string;
        id?: number;
        invoiceNumber?: string;
        demo?: boolean;
      }>("subscribeCarrier", {
        months,
        method: useDemo ? "demo" : method,
        payerName,
        payerInn,
      });

      if (res.url) {
        window.location.assign(res.url);
        return;
      }
      if (res.id && res.invoiceNumber) {
        setCreatedInvoice({ id: res.id, invoiceNumber: res.invoiceNumber });
        await onSuccess();
        notify(`Счёт № ${res.invoiceNumber} сформирован`);
        return;
      }
      await onSuccess();
      notify(
        res.demo
          ? `Демо-подписка (${money(totalAmount)}) активирована! Ваша компания опубликована в каталоге.`
          : "Подписка успешно оплачена и активирована!",
      );
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Подписка перевозчика TransPort"
      subtitle="Размещение компании, фотографий автопарка и прямых контактов в базе заказчиков · 0% комиссии с заказов."
      onClose={() => !busy && onClose()}
      wide
    >
      {createdInvoice ? (
        <div className="stack-form">
          <div className="security-success">
            <CircleCheck size={18} />
            Счёт № {createdInvoice.invoiceNumber} на сумму {money(totalAmount)}{" "}
            сформирован
          </div>
          <div className="requisites-preview">
            <h4>Реквизиты расчётного счёта получателя (TransPort)</h4>
            <dl className="details-list">
              <div>
                <dt>Получатель</dt>
                <dd>{billing.recipientName}</dd>
              </div>
              <div>
                <dt>ИНН {billing.kpp ? "/ КПП" : ""}</dt>
                <dd>
                  {billing.inn}
                  {billing.kpp ? ` / ${billing.kpp}` : ""}
                </dd>
              </div>
              <div>
                <dt>Расчётный счёт</dt>
                <dd>
                  <b>{billing.settlementAccount}</b>
                </dd>
              </div>
              <div>
                <dt>Банк</dt>
                <dd>{billing.bankName}</dd>
              </div>
              <div>
                <dt>БИК / Корр. счёт</dt>
                <dd>
                  {billing.bik} / {billing.correspondentAccount}
                </dd>
              </div>
            </dl>
          </div>
          <div className="secure-dialog-actions">
            <Button
              secondary
              onClick={() =>
                downloadInvoice(
                  createdInvoice.id,
                  createdInvoice.invoiceNumber,
                ).catch((e) => setError(errorText(e)))
              }
            >
              <Download size={15} />
              Скачать счёт (.txt)
            </Button>
            <Button
              busy={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await perform("reportInvoicePaid", { id: createdInvoice.id });
                  await onSuccess();
                  notify(
                    "Отметка об оплате передана владельцу площадки для проверки р/с",
                  );
                  onClose();
                } catch (e) {
                  setError(errorText(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              Я оплатил счёт в банке
              <Check size={15} />
            </Button>
          </div>
          {error && <Notice error>{error}</Notice>}
        </div>
      ) : (
        <div className="stack-form">
          <div className="plan-period-grid">
            {(
              [
                [1, "1 месяц", basePrice, "Базовый тариф · 30 дней"],
                [3, "3 месяца", basePrice * 3, "Удобно для квартала · 90 дней"],
                [
                  12,
                  "12 месяцев",
                  basePrice * 11,
                  "1 месяц в подарок · 365 дней",
                ],
              ] as const
            ).map(([m, title, sum, sub]) => (
              <button
                type="button"
                key={m}
                className={`plan-period-card ${months === m ? "selected" : ""}`}
                onClick={() => setMonths(m)}
              >
                <div className="plan-period-top">
                  <strong>{title}</strong>
                  {m === 12 && <span className="plan-badge">Выгодно</span>}
                </div>
                <div className="plan-period-price">{money(sum)}</div>
                <small>{sub}</small>
              </button>
            ))}
          </div>

          <div className="segment">
            <button
              type="button"
              className={method === "online" ? "active" : ""}
              onClick={() => setMethod("online")}
            >
              Карта / СБП / Бизнес-карта
            </button>
            <button
              type="button"
              className={method === "invoice" ? "active" : ""}
              onClick={() => setMethod("invoice")}
            >
              Счёт для ООО / ИП на р/с
            </button>
          </div>

          {method === "invoice" ? (
            <div className="form-grid">
              <Field label="Наименование плательщика (ООО / ИП)">
                <input
                  required
                  value={payerName}
                  onChange={(e) => setPayerName(e.target.value)}
                  placeholder="ООО «Автопарк»"
                />
              </Field>
              <Field label="ИНН плательщика">
                <input
                  required
                  value={payerInn}
                  onChange={(e) => setPayerInn(e.target.value)}
                  placeholder="10 или 12 цифр"
                  maxLength={12}
                />
              </Field>
            </div>
          ) : (
            <div className="online-pay-summary">
              <CreditCard size={20} />
              <div>
                <strong>Мгновенная активация размещения</strong>
                <p>
                  Средства зачисляются напрямую на расчётный счёт владельца
                  площадки TransPort ({billing.recipientName}). Данные карт не
                  сохраняются на сайте.
                </p>
              </div>
            </div>
          )}

          {error && <Notice error>{error}</Notice>}

          <div className="subscription-submit-bar">
            <div>
              <small>Итого к оплате ({months} мес.)</small>
              <strong>{money(totalAmount)}</strong>
            </div>
            <div className="subscription-submit-buttons">
              {method === "online" && !billing.onlinePaymentReady && (
                <Button
                  secondary
                  type="button"
                  busy={busy}
                  onClick={() => handlePay(true)}
                >
                  <Sparkles size={15} />
                  Тестовая оплата · {money(totalAmount)}
                </Button>
              )}
              <Button
                type="button"
                busy={busy}
                onClick={() => handlePay(false)}
              >
                {method === "invoice" ? (
                  <>
                    <FileText size={16} />
                    Выставить счёт на р/с
                  </>
                ) : (
                  <>
                    <Wallet size={16} />
                    Оплатить {money(totalAmount)}
                  </>
                )}
                <ArrowRight size={15} />
              </Button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

export function CarrierSubscriptionsList({
  subscriptions,
  accountingDocs = [],
  billing,
  onOpenPay,
  onRefresh,
  notify,
}: {
  subscriptions: CarrierSubscription[];
  accountingDocs?: AccountingDoc[];
  billing: BillingRequisites;
  onOpenPay: () => void;
  onRefresh: () => Promise<void>;
  notify: Notify;
}) {
  const [busyId, setBusyId] = useState<number | null>(null);

  return (
    <div className="stack-form">
      <div className="content-panel tariff-overview-card">
        <div>
          <span className="eyebrow dark-eyebrow">ТАРИФ РАЗМЕЩЕНИЯ TP</span>
          <h3>
            {money(billing.subscriptionPrice || SUBSCRIPTION_PRICE)} / месяц
          </h3>
          <p>
            Полное размещение компании, неограниченное число автобусов в
            автопарке, загрузка фотографий, открытые контакты для заказчиков и
            0% комиссии с заказов.
          </p>
        </div>
        <Button onClick={onOpenPay}>
          <CreditCard size={16} />
          Оплатить / Продлить
        </Button>
      </div>

      <div className="content-panel">
        <div className="panel-title">
          <div className="panel-icon">
            <Landmark size={20} />
          </div>
          <div>
            <h3>Реквизиты площадки TransPort для безналичной оплаты</h3>
            <p>
              {billing.recipientName} · ИНН {billing.inn} · Р/с{" "}
              {billing.settlementAccount} в {billing.bankName} (БИК{" "}
              {billing.bik})
            </p>
          </div>
        </div>
      </div>

      {subscriptions.length > 0 ? (
        <div className="content-panel table-scroll">
          <table>
            <thead>
              <tr>
                <th>Счёт / Платёж</th>
                <th>Период</th>
                <th>Сумма</th>
                <th>Статус</th>
                <th>Действия</th>
              </tr>
            </thead>
            <tbody>
              {subscriptions.map((s) => (
                <tr key={s.id}>
                  <td>
                    <b>{s.invoiceNumber}</b>
                    <small>
                      {new Date(s.createdAt).toLocaleDateString("ru-RU")} ·{" "}
                      {s.method === "invoice"
                        ? "Счёт на р/с"
                        : s.method === "demo"
                          ? "Тестовая оплата"
                          : "Карта / СБП"}
                    </small>
                  </td>
                  <td>
                    {s.months} мес.
                    {s.periodEnd && (
                      <small>
                        до {new Date(s.periodEnd).toLocaleDateString("ru-RU")}
                      </small>
                    )}
                  </td>
                  <td>
                    <b>{money(s.amount)}</b>
                  </td>
                  <td>
                    <span
                      className={`status ${
                        s.status === "paid" || s.status === "demo_paid"
                          ? "status-paid"
                          : s.status === "canceled"
                            ? "status-cancelled"
                            : "status-pending"
                      }`}
                    >
                      <i />
                      {SUB_STATUS[s.status] || s.status}
                    </span>
                  </td>
                  <td>
                    <div className="table-inline-actions">
                      <button
                        type="button"
                        className="text-link"
                        onClick={() =>
                          downloadInvoice(s.id, s.invoiceNumber).catch((e) =>
                            notify(errorText(e), true),
                          )
                        }
                      >
                        <Download size={14} />
                        Счёт
                      </button>

                      {(s.status === "paid" ||
                        s.status === "demo_paid" ||
                        s.actNumber ||
                        s.closingActDocId) && (
                        <button
                          type="button"
                          className="text-link"
                          onClick={() =>
                            downloadClosingAct(
                              s.id,
                              s.actNumber || s.invoiceNumber,
                            ).catch((e) => notify(errorText(e), true))
                          }
                        >
                          <FileCheck2 size={14} />
                          Акт / УПД
                        </button>
                      )}

                      {s.status === "invoice_sent" && (
                        <>
                          <label
                            className="attach-chip-btn"
                            style={{ padding: "4px 9px", fontSize: "11px" }}
                          >
                            <Upload size={12} />
                            <span>
                              {busyId === s.id
                                ? "Загрузка…"
                                : "Подгрузить платёжку"}
                            </span>
                            <input
                              type="file"
                              accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.txt"
                              disabled={busyId === s.id}
                              onChange={async (e) => {
                                const f = e.target.files?.[0];
                                if (!f) return;
                                setBusyId(s.id);
                                try {
                                  const base64 = await new Promise<string>(
                                    (resolve, reject) => {
                                      const r = new FileReader();
                                      r.onload = () => {
                                        const v = String(r.result || "");
                                        resolve(v.slice(v.indexOf(",") + 1));
                                      };
                                      r.onerror = () =>
                                        reject(new Error("Ошибка чтения файла"));
                                      r.readAsDataURL(f);
                                    },
                                  );
                                  await perform("uploadAccountingDoc", {
                                    subscriptionId: s.id,
                                    docType: "payment_proof",
                                    fileName: f.name,
                                    fileMime: f.type,
                                    fileBase64: base64,
                                  });
                                  await onRefresh();
                                  notify(
                                    "Платёжное поручение отправлено владельцу площадки!",
                                  );
                                } catch (err) {
                                  notify(errorText(err), true);
                                } finally {
                                  setBusyId(null);
                                }
                              }}
                            />
                          </label>
                          <button
                            type="button"
                            className="btn btn-secondary btn-small"
                            disabled={busyId === s.id}
                            onClick={async () => {
                              setBusyId(s.id);
                              try {
                                await perform("reportInvoicePaid", {
                                  id: s.id,
                                });
                                await onRefresh();
                                notify("Уведомление об оплате отправлено");
                              } catch (e) {
                                notify(errorText(e), true);
                              } finally {
                                setBusyId(null);
                              }
                            }}
                          >
                            Оплачено
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Notice>
          У вас пока нет платежей по подписке. Оформите подписку{" "}
          {money(billing.subscriptionPrice || SUBSCRIPTION_PRICE)}/мес, чтобы
          ваша компания появилась в поиске у заказчиков.
        </Notice>
      )}

      {accountingDocs.length > 0 && (
        <div className="content-panel table-scroll">
          <h3>Бухгалтерские и закрывающие документы компании</h3>
          <table>
            <thead>
              <tr>
                <th>Документ</th>
                <th>Дата</th>
                <th>Сумма</th>
                <th>Скачать</th>
              </tr>
            </thead>
            <tbody>
              {accountingDocs.map((d) => (
                <tr key={d.id}>
                  <td>
                    <b>
                      {d.docType === "act"
                        ? "Закрывающий Акт / УПД"
                        : d.docType === "invoice"
                          ? "Счёт на оплату"
                          : d.docType === "payment_proof"
                            ? "Платёжное поручение"
                            : "Договор"}
                    </b>
                    <small>
                      № {d.docNumber} · {d.fileName}
                    </small>
                  </td>
                  <td>{new Date(d.createdAt).toLocaleDateString("ru-RU")}</td>
                  <td>{d.amount ? money(d.amount) : "—"}</td>
                  <td>
                    <button
                      type="button"
                      className="text-link"
                      onClick={() =>
                        downloadAccountingDoc(d.id, d.fileName).catch((e) =>
                          notify(errorText(e), true),
                        )
                      }
                    >
                      <Paperclip size={14} />
                      Скачать файл
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function AdminBillingPanel({
  billing,
  subscriptions,
  onRefresh,
  notify,
}: {
  billing: BillingRequisites;
  subscriptions: CarrierSubscription[];
  onRefresh: () => Promise<void>;
  notify: Notify;
}) {
  const [busy, setBusy] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState<number | null>(null);
  const [error, setError] = useState("");

  return (
    <div className="stack-form">
      <div className="content-panel">
        <div className="panel-title">
          <div className="panel-icon">
            <Building2 size={21} />
          </div>
          <div>
            <h3>Ваш расчётный счёт и тариф подписки</h3>
            <p>
              Эти реквизиты шифруются в базе данных и подставляются во все счета
              перевозчикам. Онлайн-платежи через ЮKassa зачисляются на счёт
              вашего магазина.
            </p>
          </div>
        </div>

        <form
          className="stack-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            const data = Object.fromEntries(
              new FormData(e.currentTarget).entries(),
            );
            try {
              await perform("saveBillingSettings", data);
              await onRefresh();
              notify("Реквизиты расчётного счёта и тариф сохранены");
            } catch (err) {
              setError(errorText(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="form-grid">
            <Field label="Получатель средств (ваше ИП или ООО)" full>
              <input
                name="recipientName"
                required
                defaultValue={billing.recipientName}
                placeholder="ИП Иванов Иван Иванович / ООО «ТрансПорт»"
              />
            </Field>
            <Field label="ИНН получателя">
              <input
                name="inn"
                required
                defaultValue={billing.inn}
                maxLength={12}
                placeholder="10 или 12 цифр"
              />
            </Field>
            <Field label="КПП (для ООО; для ИП оставьте пустым)">
              <input
                name="kpp"
                defaultValue={billing.kpp}
                maxLength={9}
                placeholder="9 цифр"
              />
            </Field>
            <Field label="Расчётный счёт (20 цифр)">
              <input
                name="settlementAccount"
                required
                defaultValue={billing.settlementAccount}
                maxLength={20}
                placeholder="40802810..."
              />
            </Field>
            <Field label="Наименование банка">
              <input
                name="bankName"
                required
                defaultValue={billing.bankName}
                placeholder="АО «ТБанк»"
              />
            </Field>
            <Field label="БИК банка (9 цифр)">
              <input
                name="bik"
                required
                defaultValue={billing.bik}
                maxLength={9}
                placeholder="044525974"
              />
            </Field>
            <Field label="Корреспондентский счёт (20 цифр)">
              <input
                name="correspondentAccount"
                required
                defaultValue={billing.correspondentAccount}
                maxLength={20}
                placeholder="30101810..."
              />
            </Field>
            <Field
              label="Стоимость ежемесячной подписки, ₽"
              hint="Базовый тариф за 1 месяц размещения перевозчика"
              full
            >
              <input
                type="number"
                name="subscriptionPrice"
                required
                min="500"
                max="500000"
                defaultValue={billing.subscriptionPrice || SUBSCRIPTION_PRICE}
              />
            </Field>
          </div>
          <Notice>
            <ShieldCheck size={15} /> Статус онлайн-эквайринга ЮKassa:{" "}
            <b>
              {billing.onlinePaymentReady
                ? "Подключён (боевой режим)"
                : "Ожидает ключей YOOKASSA_SHOP_ID и YOOKASSA_SECRET_KEY (активен режим счетов на р/с и демо-оплаты)"}
            </b>
          </Notice>
          {error && <Notice error>{error}</Notice>}
          <div>
            <Button type="submit" busy={busy}>
              Сохранить реквизиты и тариф
            </Button>
          </div>
        </form>
      </div>

      <div className="content-panel table-scroll">
        <h3>Поступления и выставленные счета по подпискам</h3>
        {subscriptions.length ? (
          <table>
            <thead>
              <tr>
                <th>Счёт</th>
                <th>Плательщик</th>
                <th>Период и сумма</th>
                <th>Статус</th>
                <th>Подтверждение р/с</th>
              </tr>
            </thead>
            <tbody>
              {subscriptions.map((s) => (
                <tr key={s.id}>
                  <td>
                    <b>{s.invoiceNumber}</b>
                    <small>
                      {new Date(s.createdAt).toLocaleDateString("ru-RU")}
                    </small>
                  </td>
                  <td>
                    <b>{s.payerName}</b>
                    <small>ИНН: {s.payerInn || "—"}</small>
                  </td>
                  <td>
                    <b>{money(s.amount)}</b>
                    <small>{s.months} мес.</small>
                  </td>
                  <td>
                    <span
                      className={`status ${
                        s.status === "paid" || s.status === "demo_paid"
                          ? "status-paid"
                          : "status-pending"
                      }`}
                    >
                      <i />
                      {SUB_STATUS[s.status] || s.status}
                    </span>
                  </td>
                  <td>
                    <div className="table-inline-actions">
                      <button
                        className="text-link"
                        onClick={() =>
                          downloadInvoice(s.id, s.invoiceNumber).catch((e) =>
                            notify(errorText(e), true),
                          )
                        }
                      >
                        <Download size={14} />
                        Счёт
                      </button>
                      {s.status !== "paid" && s.status !== "demo_paid" && (
                        <button
                          className="btn btn-primary btn-small"
                          disabled={confirmBusy === s.id}
                          onClick={async () => {
                            setConfirmBusy(s.id);
                            try {
                              await perform("adminConfirmSubscription", {
                                id: s.id,
                              });
                              await onRefresh();
                              notify(
                                "Поступление средств подтверждено, подписка активирована!",
                              );
                            } catch (e) {
                              notify(errorText(e), true);
                            } finally {
                              setConfirmBusy(null);
                            }
                          }}
                        >
                          Подтвердить приход
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="help-text">
            Платежей и выставленных счетов по подпискам пока нет.
          </p>
        )}
      </div>
    </div>
  );
}
