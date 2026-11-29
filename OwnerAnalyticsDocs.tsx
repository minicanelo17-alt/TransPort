"use client";
import { useState } from "react";
import {
  Activity,
  ArrowRight,
  BarChart3,
  BusFront,
  Check,
  CreditCard,
  Download,
  Eye,
  FileCheck2,
  FilePlus2,
  FileText,
  Landmark,
  Paperclip,
  Radio,
  Route,
  TrendingUp,
  Upload,
  UsersRound,
} from "lucide-react";
import {
  SUBSCRIPTION_PRICE,
  SUB_STATUS,
  money,
  type AccountingDoc,
  type Carrier,
  type CarrierSubscription,
  type PlatformAnalytics,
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

const VIEW_LABELS: Record<string, string> = {
  search: "Поиск транспорта",
  orders: "Чаты и заявки",
  favorites: "Избранное",
  carrier: "Кабинет перевозчика",
  admin: "Кабинет владельца",
  security: "Центр безопасности",
};

const DOC_TYPE_LABELS: Record<string, string> = {
  invoice: "Счёт на оплату",
  act: "Закрывающий Акт / УПД",
  payment_proof: "Платёжное поручение",
  contract: "Договор",
};

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const s = String(reader.result || "");
      const idx = s.indexOf(",");
      resolve(idx >= 0 ? s.slice(idx + 1) : s);
    };
    reader.onerror = () => reject(new Error("Не удалось прочитать файл."));
    reader.readAsDataURL(file);
  });
}

export function OwnerAnalyticsDashboard({
  analytics,
  fleet,
  subscriptions,
  onOpenAccounting,
}: {
  analytics: PlatformAnalytics;
  fleet: Carrier[];
  subscriptions: CarrierSubscription[];
  onOpenAccounting: () => void;
}) {
  const paidSubs = subscriptions.filter(
    (s) => s.status === "paid" || s.status === "demo_paid",
  );
  const maxRouteCount = Math.max(
    1,
    ...analytics.topRoutes.map((r) => r.count),
  );
  const adCtr =
    analytics.totalAdViews > 0
      ? ((analytics.totalAdClicks / analytics.totalAdViews) * 100).toFixed(1)
      : "0.0";

  return (
    <div className="stack-form">
      <div className="analytics-kpi-grid">
        <article className="kpi-card kpi-live">
          <div className="kpi-head">
            <span className="live-dot-badge">
              <i /> LIVE ОНЛАЙН
            </span>
            <Radio size={18} />
          </div>
          <strong>{analytics.onlineNow} чел.</strong>
          <p>
            Сейчас на сайте · за 24 ч: <b>{analytics.active24h}</b> · за 7 дн.:{" "}
            <b>{analytics.active7d}</b>
          </p>
        </article>

        <article className="kpi-card">
          <div className="kpi-head">
            <span>ПОДПИСАННЫЕ ПЕРЕВОЗЧИКИ</span>
            <BusFront size={18} />
          </div>
          <strong>
            {analytics.realSubscribedCarriers}{" "}
            <small>из {analytics.totalCarriersInDb} в базе</small>
          </strong>
          <p>
            Ожидают оплаты подписки: <b>{analytics.unpaidCarriers}</b> комп.
          </p>
        </article>

        <article className="kpi-card">
          <div className="kpi-head">
            <span>ВЫРУЧКА И ПОДПИСКИ</span>
            <Landmark size={18} />
          </div>
          <strong>{money(analytics.paidSubscriptionsTotalAmount)}</strong>
          <p>
            Оплачено счетов: <b>{analytics.paidSubscriptionsCount}</b> · MRR:{" "}
            <b>{money(analytics.mrrEstimate)}/мес</b>
          </p>
        </article>

        <article className="kpi-card">
          <div className="kpi-head">
            <span>КЛИЕНТЫ И ЗАКАЗЫ</span>
            <TrendingUp size={18} />
          </div>
          <strong>
            {analytics.totalBookings + analytics.totalBroadcasts} заказов
          </strong>
          <p>
            Аккаунтов: <b>{analytics.totalAccounts}</b> · Средний чек рейса:{" "}
            <b>{analytics.avgOrderValue ? money(analytics.avgOrderValue) : "—"}</b>
          </p>
        </article>
      </div>

      <div className="analytics-two-col">
        <div className="content-panel">
          <div className="panel-title">
            <div className="panel-icon">
              <Activity size={20} />
            </div>
            <div>
              <h3>Кто сейчас онлайн на площадке</h3>
              <p>
                Заказчики: <b>{analytics.onlineCustomers}</b> · Перевозчики:{" "}
                <b>{analytics.onlineCarriers}</b> · Администратор:{" "}
                <b>{analytics.onlineAdmins}</b>
              </p>
            </div>
          </div>

          <div className="online-feed-list">
            {analytics.onlineFeed.map((item, idx) => (
              <div className="online-feed-row" key={idx}>
                <span className="online-pulse-dot" />
                <div>
                  <b>
                    {item.role === "carrier"
                      ? "Перевозчик"
                      : item.role === "admin"
                        ? "Владелец площадки"
                        : "Заказчик / Посетитель"}
                  </b>
                  <small>
                    Раздел: {VIEW_LABELS[item.currentView] || item.currentView}{" "}
                    · {item.device}
                  </small>
                </div>
                <span className="online-ago-tag">
                  {item.secondsAgo < 10
                    ? "прямо сейчас"
                    : `${item.secondsAgo} сек назад`}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="content-panel">
          <div className="panel-title">
            <div className="panel-icon">
              <BarChart3 size={20} />
            </div>
            <div>
              <h3>Воронка клиентов, маршруты и реклама</h3>
              <p>Популярные направления и эффективность рекламного окна</p>
            </div>
          </div>

          <div className="route-bars-list">
            {analytics.topRoutes.map((r) => (
              <div className="route-bar-item" key={r.route}>
                <div className="route-bar-labels">
                  <span>
                    <Route size={13} /> {r.route}
                  </span>
                  <b>{r.count} запр.</b>
                </div>
                <div className="route-bar-track">
                  <div
                    className="route-bar-fill"
                    style={{
                      width: `${Math.max(12, Math.round((r.count / maxRouteCount) * 100))}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="ad-summary-strip">
            <div>
              <Eye size={15} />
              <span>
                Показов рекламы: <b>{analytics.totalAdViews}</b>
              </span>
            </div>
            <div>
              <span>
                Переходов: <b>{analytics.totalAdClicks}</b> (CTR {adCtr}%)
              </span>
            </div>
            <div>
              <UsersRound size={15} />
              <span>
                Регистраций: <b>{analytics.registeredCustomers}</b> зак. /{" "}
                <b>{analytics.registeredCarriers}</b> перев.
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="content-panel table-scroll">
        <div className="intro-with-action" style={{ marginBottom: 12 }}>
          <div>
            <h3>Кто из перевозчиков оплатил подписку и статус актов</h3>
            <p className="muted-caption">
              Всего активных платных и демо-подписок: {paidSubs.length} ·
              Ожидают оплаты счетов: {analytics.pendingInvoicesCount} · Выдано
              закрывающих актов: {analytics.issuedActsCount}
            </p>
          </div>
          <Button secondary onClick={onOpenAccounting}>
            <FileCheck2 size={15} />К бухгалтерии и счетам
            <ArrowRight size={14} />
          </Button>
        </div>

        {paidSubs.length > 0 ? (
          <table>
            <thead>
              <tr>
                <th>Перевозчик / Плательщик</th>
                <th>Счёт и дата оплаты</th>
                <th>Сумма и период</th>
                <th>Действует до</th>
                <th>Закрывающий Акт / УПД</th>
              </tr>
            </thead>
            <tbody>
              {paidSubs.slice(0, 15).map((s) => (
                <tr key={s.id}>
                  <td>
                    <b>{s.payerName}</b>
                    <small>ИНН: {s.payerInn || "—"}</small>
                  </td>
                  <td>
                    <b>{s.invoiceNumber}</b>
                    <small>
                      {s.paidAt
                        ? new Date(s.paidAt).toLocaleDateString("ru-RU")
                        : new Date(s.createdAt).toLocaleDateString("ru-RU")}
                    </small>
                  </td>
                  <td>
                    <b>{money(s.amount)}</b>
                    <small>{s.months} мес.</small>
                  </td>
                  <td>
                    {s.periodEnd
                      ? new Date(s.periodEnd).toLocaleDateString("ru-RU")
                      : "Активна"}
                  </td>
                  <td>
                    {s.actNumber || s.closingActDocId ? (
                      <button
                        type="button"
                        className="text-link"
                        onClick={() =>
                          downloadClosingAct(
                            s.id,
                            s.actNumber || s.invoiceNumber,
                          ).catch(() => {})
                        }
                      >
                        <Download size={13} />
                        {s.actNumber || "Скачать Акт"}
                      </button>
                    ) : (
                      <span className="muted-caption">Ещё не выдан</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="help-text">
            Оплаченных счетов от новых перевозчиков пока нет (в базе работает{" "}
            {fleet.length} карточек автопарков). Вы можете выставить счёт во
            вкладке «Бухгалтерия и Акты».
          </p>
        )}
      </div>
    </div>
  );
}

export function OwnerAccountingCenter({
  fleet,
  subscriptions,
  accountingDocs,
  subscriptionPrice = SUBSCRIPTION_PRICE,
  onRefresh,
  notify,
}: {
  fleet: Carrier[];
  subscriptions: CarrierSubscription[];
  accountingDocs: AccountingDoc[];
  subscriptionPrice?: number;
  onRefresh: () => Promise<void>;
  notify: Notify;
}) {
  const [issueOpen, setIssueOpen] = useState(false);
  const [uploadModal, setUploadModal] = useState<{
    sub: CarrierSubscription | null;
    docType: "invoice" | "act" | "payment_proof" | "contract";
  } | null>(null);

  const [selectedCarrierId, setSelectedCarrierId] = useState<string>("");
  const [payerName, setPayerName] = useState("");
  const [payerInn, setPayerInn] = useState("");
  const [months, setMonths] = useState(1);
  const [amount, setAmount] = useState(subscriptionPrice);
  const [serviceTitle, setServiceTitle] = useState(
    "Ежемесячная подписка на размещение компании в базе TransPort (TP)",
  );
  const [customInvoiceFile, setCustomInvoiceFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [rowBusy, setRowBusy] = useState<string | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadDocNumber, setUploadDocNumber] = useState("");
  const [uploadCounterparty, setUploadCounterparty] = useState("");
  const [uploadInn, setUploadInn] = useState("");
  const [uploadAmount, setUploadAmount] = useState<number>(subscriptionPrice);
  const [error, setError] = useState("");

  const handleCarrierPick = (val: string) => {
    setSelectedCarrierId(val);
    const found = fleet.find((c) => String(c.id) === val);
    if (found) {
      setPayerName(found.name);
      setPayerInn(found.inn || "");
    }
  };

  return (
    <div className="stack-form">
      <div className="content-panel">
        <div className="intro-with-action">
          <div>
            <span className="eyebrow dark-eyebrow">
              <FileCheck2 size={13} />
              ДОКУМЕНТООБОРОТ С ПЕРЕВОЗЧИКАМИ И БУХГАЛТЕРИЯ
            </span>
            <h3>Счета на оплату, платёжки и закрывающие документы (Акты / УПД)</h3>
            <p>
              Выставляйте счета перевозчикам и рекламодателям, подтверждайте
              поступление средств на р/с и одним кликом предоставляйте
              закрывающие акты для их бухгалтерии.
            </p>
          </div>
          <div className="partner-header-buttons">
            <Button
              secondary
              onClick={() => {
                setUploadFile(null);
                setUploadDocNumber("");
                setUploadCounterparty("");
                setUploadInn("");
                setUploadAmount(subscriptionPrice);
                setUploadModal({ sub: null, docType: "act" });
              }}
            >
              <Upload size={15} />
              Подгрузить документ в архив
            </Button>
            <Button onClick={() => setIssueOpen(true)}>
              <FilePlus2 size={16} />
              Выставить счёт контрагенту
            </Button>
          </div>
        </div>
      </div>

      <div className="content-panel table-scroll">
        <h3>Журнал выставленных счетов и закрывающих актов</h3>
        {subscriptions.length > 0 ? (
          <table>
            <thead>
              <tr>
                <th>Счёт / Услуга</th>
                <th>Контрагент (Перевозчик)</th>
                <th>Сумма</th>
                <th>Статус оплаты</th>
                <th>Документы для бухгалтерии</th>
                <th>Действия владельца</th>
              </tr>
            </thead>
            <tbody>
              {subscriptions.map((s) => {
                const isPaid =
                  s.status === "paid" || s.status === "demo_paid";
                const hasAct = Boolean(s.actNumber || s.closingActDocId);
                return (
                  <tr key={s.id}>
                    <td>
                      <b>{s.invoiceNumber}</b>
                      <small>
                        от {new Date(s.createdAt).toLocaleDateString("ru-RU")} ·{" "}
                        {s.months} мес.
                      </small>
                      {s.serviceTitle && (
                        <small style={{ maxWidth: 230 }}>{s.serviceTitle}</small>
                      )}
                    </td>
                    <td>
                      <b>{s.payerName}</b>
                      <small>ИНН: {s.payerInn || "—"}</small>
                    </td>
                    <td>
                      <b>{money(s.amount)}</b>
                    </td>
                    <td>
                      <span
                        className={`status ${
                          isPaid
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
                      <div className="accounting-doc-badges">
                        <button
                          type="button"
                          className="doc-mini-link"
                          onClick={() =>
                            downloadInvoice(s.id, s.invoiceNumber).catch((e) =>
                              notify(errorText(e), true),
                            )
                          }
                        >
                          <FileText size={13} />
                          Счёт {s.customInvoiceDocId ? "(файл)" : ""}
                        </button>

                        {s.paymentProofDocId && (
                          <button
                            type="button"
                            className="doc-mini-link proof"
                            onClick={() =>
                              downloadAccountingDoc(
                                s.paymentProofDocId!,
                                `Платёжка-${s.invoiceNumber}`,
                              ).catch((e) => notify(errorText(e), true))
                            }
                          >
                            <Paperclip size={13} />
                            Платёжка клиента
                          </button>
                        )}

                        {hasAct && (
                          <button
                            type="button"
                            className="doc-mini-link act"
                            onClick={() =>
                              downloadClosingAct(
                                s.id,
                                s.actNumber || s.invoiceNumber,
                              ).catch((e) => notify(errorText(e), true))
                            }
                          >
                            <FileCheck2 size={13} />
                            {s.actNumber || "Акт / УПД"}{" "}
                            {s.closingActDocId ? "(файл)" : ""}
                          </button>
                        )}
                      </div>
                    </td>
                    <td>
                      <div className="table-inline-actions">
                        {!isPaid && (
                          <button
                            type="button"
                            className="btn btn-primary btn-small"
                            disabled={rowBusy === `pay-${s.id}`}
                            onClick={async () => {
                              setRowBusy(`pay-${s.id}`);
                              try {
                                await perform("adminConfirmSubscription", {
                                  id: s.id,
                                });
                                await onRefresh();
                                notify(
                                  "Оплата подтверждена, подписка и закрывающий Акт автоматически сформированы!",
                                );
                              } catch (e) {
                                notify(errorText(e), true);
                              } finally {
                                setRowBusy(null);
                              }
                            }}
                          >
                            <Check size={13} />
                            Оплачен
                          </button>
                        )}

                        {!hasAct && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-small"
                            disabled={rowBusy === `act-${s.id}`}
                            onClick={async () => {
                              setRowBusy(`act-${s.id}`);
                              try {
                                const res = await perform<{ actNumber: string }>(
                                  "adminIssueClosingAct",
                                  { id: s.id },
                                );
                                await onRefresh();
                                notify(
                                  `Закрывающий Акт № ${res.actNumber} сформирован и доступен перевозчику!`,
                                );
                              } catch (e) {
                                notify(errorText(e), true);
                              } finally {
                                setRowBusy(null);
                              }
                            }}
                          >
                            Выдать Акт / УПД
                          </button>
                        )}

                        <button
                          type="button"
                          className="btn btn-secondary btn-small"
                          onClick={() => {
                            setUploadFile(null);
                            setUploadDocNumber(
                              s.actNumber ||
                                `АКТ-${s.invoiceNumber.replace(/^TP-/, "")}`,
                            );
                            setUploadCounterparty(s.payerName);
                            setUploadInn(s.payerInn);
                            setUploadAmount(s.amount);
                            setUploadModal({ sub: s, docType: "act" });
                          }}
                          title="Загрузить свой подписанный PDF/DOCX файл счёта или закрывающего акта"
                        >
                          <Upload size={13} />
                          Файл PDF/УПД
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="help-text">
            Счетов пока нет. Нажмите «Выставить счёт контрагенту», чтобы создать
            первый счёт для перевозчика или рекламодателя.
          </p>
        )}
      </div>

      {accountingDocs.length > 0 && (
        <div className="content-panel table-scroll">
          <h3>Архив загруженных бухгалтерских файлов ({accountingDocs.length})</h3>
          <table>
            <thead>
              <tr>
                <th>Тип и номер</th>
                <th>Контрагент</th>
                <th>Сумма</th>
                <th>Файл</th>
                <th>Скачать</th>
              </tr>
            </thead>
            <tbody>
              {accountingDocs.map((doc) => (
                <tr key={doc.id}>
                  <td>
                    <b>{DOC_TYPE_LABELS[doc.docType] || doc.docType}</b>
                    <small>
                      № {doc.docNumber} ·{" "}
                      {new Date(doc.createdAt).toLocaleDateString("ru-RU")}
                    </small>
                  </td>
                  <td>
                    <b>{doc.counterpartyName}</b>
                    {doc.counterpartyInn && (
                      <small>ИНН: {doc.counterpartyInn}</small>
                    )}
                  </td>
                  <td>{doc.amount ? money(doc.amount) : "—"}</td>
                  <td>{doc.fileName}</td>
                  <td>
                    <button
                      type="button"
                      className="text-link"
                      onClick={() =>
                        downloadAccountingDoc(doc.id, doc.fileName).catch((e) =>
                          notify(errorText(e), true),
                        )
                      }
                    >
                      <Download size={14} />
                      Скачать
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {issueOpen && (
        <Modal
          title="Выставить счёт перевозчику или рекламодателю"
          subtitle="Счёт сразу появится в кабинете выбранного перевозчика, а также будет доступен вам для скачивания и формирования закрывающего Акта / УПД."
          onClose={() => !busy && setIssueOpen(false)}
          wide
        >
          <form
            className="stack-form"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              try {
                const res = await perform<{ id: number; invoiceNumber: string }>(
                  "adminIssueInvoice",
                  {
                    carrierId: selectedCarrierId || undefined,
                    payerName,
                    payerInn,
                    months,
                    amount,
                    serviceTitle,
                  },
                );
                if (customInvoiceFile) {
                  await perform("uploadAccountingDoc", {
                    subscriptionId: res.id,
                    docType: "invoice",
                    docNumber: res.invoiceNumber,
                    counterpartyName: payerName,
                    counterpartyInn: payerInn,
                    amount,
                    fileName: customInvoiceFile.name,
                    fileMime: customInvoiceFile.type,
                    fileBase64: await readFileAsBase64(customInvoiceFile),
                  });
                }
                await onRefresh();
                setIssueOpen(false);
                setCustomInvoiceFile(null);
                notify(`Счёт № ${res.invoiceNumber} успешно выставлен!`);
              } catch (err) {
                setError(errorText(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            <div className="form-grid">
              <Field
                label="Выбрать перевозчика из базы (или оставьте пустым для ручного ввода)"
                full
              >
                <select
                  value={selectedCarrierId}
                  onChange={(e) => handleCarrierPick(e.target.value)}
                >
                  <option value="">— Ввести реквизиты контрагента вручную —</option>
                  {fleet.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.inn ? `(ИНН ${c.inn})` : ""}{" "}
                      {c.demo ? "· демо" : ""}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Плательщик (ООО / ИП) *">
                <input
                  required
                  value={payerName}
                  onChange={(e) => setPayerName(e.target.value)}
                  placeholder="ООО «СеверАвтобус»"
                />
              </Field>

              <Field label="ИНН плательщика">
                <input
                  value={payerInn}
                  onChange={(e) => setPayerInn(e.target.value)}
                  placeholder="10 или 12 цифр"
                  maxLength={12}
                />
              </Field>

              <Field label="Период (месяцев)">
                <input
                  type="number"
                  min="1"
                  max="24"
                  required
                  value={months}
                  onChange={(e) => {
                    const m = Math.max(1, Number(e.target.value));
                    setMonths(m);
                    setAmount(subscriptionPrice * m);
                  }}
                />
              </Field>

              <Field label="Сумма к оплате, ₽ *">
                <input
                  type="number"
                  min="100"
                  max="50000000"
                  required
                  value={amount}
                  onChange={(e) => setAmount(Number(e.target.value))}
                />
              </Field>

              <Field label="Наименование услуги в счёте и акте *" full>
                <input
                  required
                  value={serviceTitle}
                  onChange={(e) => setServiceTitle(e.target.value)}
                  maxLength={240}
                />
              </Field>
            </div>

            <label className="attach-chip-btn">
              <Paperclip size={14} />
              <span>
                {customInvoiceFile
                  ? `Прикреплён файл: ${customInvoiceFile.name}`
                  : "Прикрепить свой PDF/DOCX бланк счёта (необязательно — иначе сформируется автоматически)"}
              </span>
              <input
                type="file"
                accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.txt"
                onChange={(e) =>
                  setCustomInvoiceFile(e.target.files?.[0] || null)
                }
              />
            </label>

            {error && <Notice error>{error}</Notice>}

            <div className="secure-dialog-actions">
              <Button
                secondary
                type="button"
                onClick={() => setIssueOpen(false)}
              >
                Отмена
              </Button>
              <Button type="submit" busy={busy}>
                <CreditCard size={15} />
                Выставить счёт на {money(amount)}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {uploadModal && (
        <Modal
          title={
            uploadModal.sub
              ? `Прикрепить бухгалтерский документ к счёту ${uploadModal.sub.invoiceNumber}`
              : "Подгрузить документ в бухгалтерский архив"
          }
          subtitle="Загруженный файл шифруется в базе (AES-256-GCM) и сразу становится доступен бухгалтерии перевозчика в его кабинете."
          onClose={() => !busy && setUploadModal(null)}
        >
          <form
            className="stack-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!uploadFile) {
                setError("Выберите файл с компьютера.");
                return;
              }
              setBusy(true);
              setError("");
              try {
                await perform("uploadAccountingDoc", {
                  subscriptionId: uploadModal.sub?.id ?? null,
                  docType: uploadModal.docType,
                  docNumber: uploadDocNumber,
                  counterpartyName: uploadCounterparty,
                  counterpartyInn: uploadInn,
                  amount: uploadAmount,
                  fileName: uploadFile.name,
                  fileMime: uploadFile.type,
                  fileBase64: await readFileAsBase64(uploadFile),
                });
                await onRefresh();
                setUploadModal(null);
                notify("Бухгалтерский документ загружен и прикреплён!");
              } catch (err) {
                setError(errorText(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            <Field label="Тип документа">
              <select
                value={uploadModal.docType}
                onChange={(e) =>
                  setUploadModal({
                    ...uploadModal,
                    docType: e.target.value as
                      | "invoice"
                      | "act"
                      | "payment_proof"
                      | "contract",
                  })
                }
              >
                <option value="act">Закрывающий Акт выполненных работ / УПД</option>
                <option value="invoice">Счёт на оплату (фирменный бланк)</option>
                <option value="payment_proof">Платёжное поручение / чек</option>
                <option value="contract">Договор с контрагентом</option>
              </select>
            </Field>

            <div className="form-grid">
              <Field label="Номер документа">
                <input
                  value={uploadDocNumber}
                  onChange={(e) => setUploadDocNumber(e.target.value)}
                  placeholder="АКТ-2026-001"
                />
              </Field>
              <Field label="Сумма, ₽">
                <input
                  type="number"
                  value={uploadAmount}
                  onChange={(e) => setUploadAmount(Number(e.target.value))}
                />
              </Field>
              <Field label="Контрагент" full>
                <input
                  required
                  value={uploadCounterparty}
                  onChange={(e) => setUploadCounterparty(e.target.value)}
                  placeholder="ООО «Компания»"
                />
              </Field>
            </div>

            <label className="upload-zone compact-upload-zone">
              <Upload size={20} />
              <strong>
                {uploadFile
                  ? uploadFile.name
                  : "Выберите PDF, DOCX, XLSX или скан с печатью"}
              </strong>
              <span>До 2,5 МБ · защищённое хранение</span>
              <input
                type="file"
                required
                accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp,.txt"
                onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
              />
            </label>

            {error && <Notice error>{error}</Notice>}

            <div className="secure-dialog-actions">
              <Button
                secondary
                type="button"
                onClick={() => setUploadModal(null)}
              >
                Отмена
              </Button>
              <Button type="submit" busy={busy}>
                Сохранить и отправить перевозчику
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
