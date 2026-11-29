"use client";
import { CustomerBroadcastsPanel } from "./BroadcastCenter";
import { DealChatOpgdCard } from "./ChildrenOpgdPanel";
import { DispatchLink, RateTrip } from "./TripExtras";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronRight,
  CircleCheck,
  ClipboardList,
  Copy,
  CreditCard,
  Download,
  FileText,
  MessageSquareText,
  Paperclip,
  Phone,
  Send,
  ShieldCheck,
  Sparkles,
  UsersRound,
  X,
} from "lucide-react";
import {
  STATUS,
  dateText,
  money,
  type Booking,
  type ChatMessage,
  type RouteBroadcast,
} from "@/lib/types";
import {
  downloadDocument,
  errorText,
  getData,
  perform,
  type Notify,
} from "@/lib/client";
import { Button, EmptyState, Field, Modal, Notice, Steps } from "./ui";

export function Status({ status }: { status: string }) {
  return (
    <span className={`status status-${status}`}>
      <i />
      {STATUS[status] || status}
    </span>
  );
}

type EntityDialogProps = {
  bookingId: number;
  provider: boolean;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  notify: Notify;
};

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      const val = String(r.result || "");
      const idx = val.indexOf(",");
      resolve(idx >= 0 ? val.slice(idx + 1) : val);
    };
    r.onerror = () => reject(new Error("Не удалось прочитать файл."));
    r.readAsDataURL(file);
  });
}

function OrderDialog({
  bookingId,
  provider,
  onClose,
  onRefresh,
  notify,
}: EntityDialogProps) {
  const [detail, setDetail] = useState<Booking | null>(null);
  const [error, setError] = useState("");

  const loadDetail = useCallback(async () => {
    try {
      const d = await getData<Booking>("booking", { id: String(bookingId) });
      setDetail(d);
    } catch (e) {
      setError(errorText(e));
    }
  }, [bookingId]);

  useEffect(() => {
    void loadDetail();
    const poll = setInterval(() => {
      void loadDetail();
    }, 5000);
    return () => clearInterval(poll);
  }, [loadDetail]);

  if (!detail) {
    return (
      <Modal title="Чат сделки" onClose={onClose} wide>
        {error ? (
          <Notice error>{error}</Notice>
        ) : (
          <p className="help-text">Загружаем зашифрованный чат и документы…</p>
        )}
      </Modal>
    );
  }

  return (
    <OrderChatContent
      b={detail}
      provider={provider}
      onClose={onClose}
      reloadDetail={loadDetail}
      onRefresh={onRefresh}
      notify={notify}
    />
  );
}

function OrderChatContent({
  b,
  provider,
  onClose,
  reloadDetail,
  onRefresh,
  notify,
}: {
  b: Booking;
  provider: boolean;
  onClose: () => void;
  reloadDetail: () => Promise<void>;
  onRefresh: () => Promise<void>;
  notify: Notify;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [showOfferBox, setShowOfferBox] = useState(false);
  const [offerAmount, setOfferAmount] = useState(b.amount);
  const [offerUrl, setOfferUrl] = useState(b.carrierDirectPaymentUrl || "");
  const [offerRequisites, setOfferRequisites] = useState(
    b.carrierPaymentRequisites || "",
  );
  const chatEndRef = useRef<HTMLDivElement>(null);

  const messages: ChatMessage[] = b.messages || [];

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length]);

  const sendMessage = async (
    overrideText?: string,
    includeOffer = false,
  ) => {
    const bodyText = (overrideText ?? text).trim();
    if (!bodyText && !file && !includeOffer) return;
    if (file && file.size > 2.5 * 1024 * 1024) {
      setError("Размер файла не должен превышать 2,5 МБ.");
      return;
    }

    setBusy(true);
    setError("");
    try {
      const payload: Record<string, unknown> = {
        id: b.id,
        asProvider: provider,
        body: bodyText,
      };
      if (file) {
        payload.fileBase64 = await fileToBase64(file);
        payload.fileName = file.name;
        payload.fileMime = file.type;
      }
      if (includeOffer && provider) {
        payload.offerAmount = offerAmount;
        payload.offerPaymentUrl = offerUrl.trim();
        payload.offerRequisites = offerRequisites.trim();
      }
      await perform("sendChatMessage", payload);
      setText("");
      setFile(null);
      setShowOfferBox(false);
      await reloadDetail();
      await onRefresh();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const quickChips = provider
    ? [
        "Автобус свободен, готовы выполнить рейс!",
        "Пришлите реквизиты организации для договора",
        "Оплату получили, автобус забронирован за вами!",
      ]
    : [
        "Пришлите, пожалуйста, договор и реквизиты на оплату",
        "Свободен ли автобус на нашу дату?",
        "Направляю реквизиты ООО для выставления счёта",
      ];

  const isClosed = ["cancelled", "declined"].includes(b.status);
  const isPaid = ["paid", "demo_paid"].includes(b.status);
  const counterpartyPhone = provider ? b.phone : b.carrierPhone;

  return (
    <Modal
      title={`Сделка № TP-${String(b.id).padStart(4, "0")} · ${provider ? b.contactName : b.carrierName}`}
      subtitle={`${b.origin} → ${b.destination} · ${dateText(b.date, true)} · ${b.passengers} пасс.`}
      onClose={() => !busy && onClose()}
      wide
      className="deal-chat-modal"
    >
      <div className="deal-top-strip">
        <div className="deal-top-left">
          <Status status={b.status} />
          <strong className="deal-amount-pill">{money(b.amount)}</strong>
          <span className="zero-fee-tag">0% комиссии TP</span>
        </div>
        <div className="deal-top-contacts">
          {counterpartyPhone && (
            <a
              className="direct-connect-chip compact"
              href={`tel:${counterpartyPhone.replace(/[^\d+]/g, "")}`}
            >
              <Phone size={13} />
              <span>{counterpartyPhone}</span>
            </a>
          )}
        </div>
      </div>

      {!isClosed && (
        <Steps active={b.status === "pending" ? 0 : isPaid ? 2 : 1} />
      )}

      <DealChatOpgdCard
        b={b}
        provider={provider}
        reloadDetail={reloadDetail}
        onRefresh={onRefresh}
        notify={notify}
      />

      {b.status === "pending" && provider && !b.demo && (
        <DispatchLink id={b.id} />
      )}

      <div className="deal-chat-window" aria-live="polite">
        <div className="chat-security-banner">
          <ShieldCheck size={14} />
          <span>
            Зашифрованный чат сделки (AES-256-GCM). Обменивайтесь договорами,
            реквизитами ООО и переходите к прямой оплате перевозчику.
          </span>
        </div>

        {messages.map((m) => {
          const mine = provider
            ? m.senderRole === "carrier"
            : m.senderRole === "customer";
          return (
            <div
              key={m.id}
              className={`chat-bubble-row ${mine ? "is-mine" : "is-theirs"}`}
            >
              <div className="chat-bubble">
                <div className="chat-bubble-meta">
                  <b>{m.senderName}</b>
                  <time>
                    {new Date(m.createdAt).toLocaleTimeString("ru-RU", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </time>
                </div>
                <p className="chat-bubble-text">{m.body}</p>

                {m.attachmentId && (
                  <button
                    type="button"
                    className="chat-attachment-btn"
                    onClick={() =>
                      downloadDocument(
                        m.attachmentId!,
                        m.attachmentName || `document-${m.attachmentId}`,
                      ).catch((err) => setError(errorText(err)))
                    }
                  >
                    <FileText size={16} />
                    <span>{m.attachmentName || "Скачать документ"}</span>
                    <Download size={14} />
                  </button>
                )}

                {m.offerAmount && (
                  <div className="chat-payment-offer-card">
                    <div className="chat-offer-head">
                      <span className="eyebrow dark-eyebrow">
                        <CreditCard size={13} />
                        СЧЁТ НА ПРЯМУЮ ОПЛАТУ ПЕРЕВОЗЧИКУ
                      </span>
                      <strong>{money(m.offerAmount)}</strong>
                    </div>
                    {m.offerRequisites && (
                      <div className="chat-offer-requisites">
                        <p>{m.offerRequisites}</p>
                        <button
                          type="button"
                          className="copy-req-btn"
                          onClick={() => {
                            navigator.clipboard
                              ?.writeText(m.offerRequisites!)
                              .then(() =>
                                notify("Реквизиты перевозчика скопированы"),
                              )
                              .catch(() => {});
                          }}
                        >
                          <Copy size={12} />
                          Скопировать реквизиты
                        </button>
                      </div>
                    )}
                    <div className="chat-offer-actions">
                      {m.offerPaymentUrl && (
                        <a
                          className="btn btn-primary btn-small"
                          href={m.offerPaymentUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Перейти к оплате у перевозчика
                          <ArrowUpRight size={14} />
                        </a>
                      )}
                      {!provider && !isPaid && !isClosed && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-small"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await perform("confirmDirectPayment", {
                                id: b.id,
                              });
                              await reloadDetail();
                              await onRefresh();
                              notify(
                                "Оплата отмечена, перевозчик получил уведомление!",
                              );
                            } catch (e) {
                              setError(errorText(e));
                            } finally {
                              setBusy(false);
                            }
                          }}
                        >
                          <Check size={14} />Я оплатил перевозчику
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
        <div ref={chatEndRef} />
      </div>

      {b.status === "pending" && !provider && b.demo && (
        <div className="demo-chat-bar">
          <div>
            <strong>Протестировать ответ перевозчика?</strong>
            <span>
              Диспетчер пришлёт в чат готовый договор и карточку прямой оплаты.
            </span>
          </div>
          <Button
            secondary
            busy={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await perform("demoApprove", { id: b.id });
                await reloadDetail();
                await onRefresh();
                notify("Перевозчик прислал договор и реквизиты в чат!");
              } catch (e) {
                setError(errorText(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            <Sparkles size={15} />
            Смоделировать ответ в чате
          </Button>
        </div>
      )}

      {provider && !isClosed && !isPaid && (
        <div className="carrier-offer-bar">
          {!showOfferBox ? (
            <div className="carrier-offer-triggers">
              <Button
                secondary
                type="button"
                onClick={() => setShowOfferBox(true)}
              >
                <CreditCard size={15} />
                Выставить цену, договор и ссылку / реквизиты на оплату
              </Button>
              {b.status === "approved" && (
                <Button
                  type="button"
                  busy={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await perform("confirmDirectPayment", {
                        id: b.id,
                        asProvider: true,
                      });
                      await reloadDetail();
                      await onRefresh();
                      notify("Получение оплаты подтверждено, рейс забронирован!");
                    } catch (e) {
                      setError(errorText(e));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <Check size={15} />
                  Подтвердить получение оплаты
                </Button>
              )}
            </div>
          ) : (
            <div className="carrier-offer-form">
              <div className="carrier-offer-form-head">
                <strong>Карточка прямой оплаты для заказчика</strong>
                <button
                  type="button"
                  className="text-link"
                  onClick={() => setShowOfferBox(false)}
                >
                  Свернуть
                </button>
              </div>
              <div className="form-grid">
                <Field label="Согласованная сумма рейса, ₽">
                  <input
                    type="number"
                    min="100"
                    max="5000000"
                    value={offerAmount}
                    onChange={(e) => setOfferAmount(Number(e.target.value))}
                  />
                </Field>
                <Field
                  label="Платёжная ссылка вашего банка / СБП (необязательно)"
                  hint="Т-Бизнес, СберБизнес, Точка и др. (https://...)"
                >
                  <input
                    type="url"
                    value={offerUrl}
                    onChange={(e) => setOfferUrl(e.target.value)}
                    placeholder="https://pay.tbank.ru/..."
                  />
                </Field>
                <Field
                  label="Реквизиты р/с или номер СБП для прямой оплаты"
                  full
                >
                  <input
                    value={offerRequisites}
                    onChange={(e) => setOfferRequisites(e.target.value)}
                    placeholder="ООО «Автопарк», ИНН ..., Р/с ..., либо СБП +7..."
                  />
                </Field>
              </div>
              <div className="carrier-offer-send-row">
                <label className="attach-chip-btn">
                  <Paperclip size={14} />
                  <span>
                    {file ? file.name : "Прикрепить договор / счёт (PDF, DOCX)"}
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp,.txt"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                  />
                </label>
                <Button
                  type="button"
                  busy={busy}
                  onClick={() => sendMessage(text, true)}
                >
                  <Send size={14} />
                  Отправить счёт в чат
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {!isClosed && (
        <div className="chat-composer-wrap">
          <div className="quick-reply-chips">
            {quickChips.map((chip) => (
              <button
                type="button"
                key={chip}
                disabled={busy}
                onClick={() => void sendMessage(chip, false)}
              >
                {chip}
              </button>
            ))}
          </div>

          {file && (
            <div className="pending-attachment-pill">
              <Paperclip size={13} />
              <span>{file.name}</span>
              <button
                type="button"
                aria-label="Убрать вложение"
                onClick={() => setFile(null)}
              >
                <X size={13} />
              </button>
            </div>
          )}

          <form
            className="chat-composer"
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(undefined, false);
            }}
          >
            <label
              className="icon-button attach-icon-btn"
              title="Прикрепить документ, реквизиты ООО, договор или платёжку"
            >
              <Paperclip size={17} />
              <input
                type="file"
                accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp,.txt"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
            </label>
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                provider
                  ? "Напишите заказчику или прикрепите договор / счёт…"
                  : "Напишите перевозчику или прикрепите реквизиты / список…"
              }
              maxLength={2500}
            />
            <Button
              type="submit"
              busy={busy}
              disabled={!text.trim() && !file}
            >
              <Send size={15} />
              <span>Отправить</span>
            </Button>
          </form>
        </div>
      )}

      {isPaid && (
        <div className="success-inline">
          <CircleCheck size={19} />
          Прямой расчёт с перевозчиком подтверждён. Все документы сохранены в
          чате сделки.
        </div>
      )}

      {!provider && <RateTrip b={b} refresh={onRefresh} />}
      {error && <Notice error>{error}</Notice>}

      {((!provider && ["pending", "approved"].includes(b.status)) ||
        (provider && b.status === "pending")) && (
        <div className="cancel-section">
          {confirmCancel ? (
            <>
              <span>Точно {provider ? "отклонить" : "отменить"} заявку?</span>
              <button
                className="danger-link"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await perform(provider ? "decline" : "cancel", {
                      id: b.id,
                    });
                    await onRefresh();
                    notify(provider ? "Заявка отклонена" : "Заявка отменена");
                    onClose();
                  } catch (e) {
                    setError(errorText(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Да, {provider ? "отклонить" : "отменить"}
              </button>
              <button
                className="text-link"
                onClick={() => setConfirmCancel(false)}
              >
                Назад
              </button>
            </>
          ) : (
            <button
              className="subtle-link"
              onClick={() => setConfirmCancel(true)}
            >
              {provider ? "Отклонить заявку" : "Отменить заявку"}
            </button>
          )}
        </div>
      )}
    </Modal>
  );
}

export default function Orders({
  rows,
  broadcasts = [],
  provider = false,
  compact = false,
  initialOrderId = null,
  onClearInitialOrder,
  onRefresh,
  notify,
  toSearch,
}: {
  rows: Booking[];
  broadcasts?: RouteBroadcast[];
  provider?: boolean;
  compact?: boolean;
  initialOrderId?: number | null;
  onClearInitialOrder?: () => void;
  onRefresh: () => Promise<void>;
  notify: Notify;
  toSearch: () => void;
}) {
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState<number | null>(initialOrderId);

  useEffect(() => {
    if (initialOrderId) {
      setSelected(initialOrderId);
      onClearInitialOrder?.();
    }
  }, [initialOrderId, onClearInitialOrder]);

  const visible = rows.filter(
    (b) =>
      filter === "all" ||
      (filter === "active" && ["pending", "approved"].includes(b.status)) ||
      (filter === "paid" && ["paid", "demo_paid"].includes(b.status)) ||
      (filter === "closed" && ["cancelled", "declined"].includes(b.status)),
  );

  return (
    <section className="orders-section">
      {!compact && (
        <div className="page-intro">
          <span className="eyebrow dark-eyebrow">
            <span className="tiny-dot" />
            ЧАТ И ДОКУМЕНТЫ СДЕЛКИ
          </span>
          <h1>{provider ? "Входящие заявки и чаты" : "Мои заявки и чаты"}</h1>
          <p>
            Прямая переписка с перевозчиком, обмен договорами и реквизитами без
            посредников и комиссий.
          </p>
        </div>
      )}
      {!provider && broadcasts.length > 0 && (
        <CustomerBroadcastsPanel
          broadcasts={broadcasts}
          onRefresh={onRefresh}
          onOpenBookingChat={(id) => setSelected(id)}
          notify={notify}
        />
      )}

      <div className="section-tabs">
        {[
          ["all", "Все сделки"],
          ["active", "В работе"],
          ["paid", "Забронированные"],
          ["closed", "Закрытые"],
        ].map(([val, l]) => (
          <button
            className={filter === val ? "active" : ""}
            key={val}
            onClick={() => setFilter(val)}
          >
            {l}
            {val === "all" && <small>{rows.length}</small>}
          </button>
        ))}
      </div>
      {!visible.length ? (
        <EmptyState
          icon={<ClipboardList size={31} />}
          heading={
            rows.length
              ? "В этой категории пока нет сделок"
              : provider
                ? "Здесь появятся входящие чаты от заказчиков"
                : "Выберите перевозчика и откройте прямой чат"
          }
          text={
            rows.length
              ? "Переключитесь на все сделки, чтобы увидеть остальные диалоги."
              : provider
                ? "Когда заказчик отправит вам запрос, здесь откроется чат для обмена документами и выставления счёта."
                : "Отправьте быструю заявку любому перевозчику — откроется чат, где можно обменяться документами и оплатить напрямую."
          }
          action={
            rows.length ? () => setFilter("all") : provider ? undefined : toSearch
          }
          label={rows.length ? "Все сделки" : "Найти перевозчика"}
        />
      ) : (
        <div className="order-list">
          {visible.map((b) => (
            <article className="order-card" key={b.id}>
              <img src={b.carrierImage} alt={b.carrierName} />
              <div className="order-card-main">
                <div className="order-meta">
                  <span>TP-{String(b.id).padStart(4, "0")}</span>
                  <Status status={b.status} />
                  {b.isChildrenTrip && (
                    <span className="opgd-order-pill">Дети · ГАИ</span>
                  )}
                  {Boolean(b.messageCount) && (
                    <span className="chat-count-pill">
                      <MessageSquareText size={12} />
                      {b.messageCount} сообщ.
                    </span>
                  )}
                </div>
                <h3>
                  {b.origin} <ArrowRight size={18} /> {b.destination}
                </h3>
                <p>
                  {b.carrierName} <i /> {dateText(b.date, true)} <i />{" "}
                  {b.passengers} пассажиров
                </p>
              </div>
              <div className="order-card-right">
                <strong>{money(b.amount)}</strong>
                <button
                  className="btn btn-primary"
                  onClick={() => setSelected(b.id)}
                >
                  <MessageSquareText size={14} />
                  Открыть чат
                  <ChevronRight size={14} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      {selected !== null && (
        <OrderDialog
          bookingId={selected}
          provider={provider}
          onClose={() => setSelected(null)}
          onRefresh={onRefresh}
          notify={notify}
        />
      )}
    </section>
  );
}
