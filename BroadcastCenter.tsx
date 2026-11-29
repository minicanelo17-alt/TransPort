"use client";
import { OpgdInspectorBox } from "./ChildrenOpgdPanel";
import { useState } from "react";
import {
  ArrowRight,
  Baby,
  BusFront,
  CalendarDays,
  Check,
  Clock3,
  Megaphone,
  MessageSquareText,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
  UsersRound,
  X,
} from "lucide-react";
import {
  dateText,
  money,
  plural,
  ratingText,
  type Account,
  type Carrier,
  type RouteBroadcast,
  type Trip,
} from "@/lib/types";
import { errorText, perform, type Notify } from "@/lib/client";
import { Button, EmptyState, Field, Honeypot, Modal, Notice, Verified } from "./ui";

export function BroadcastModal({
  trip,
  account,
  onClose,
  onCreated,
}: {
  trip: Trip;
  account: Account | null;
  onClose: () => void;
  onCreated: (id: number) => Promise<void>;
}) {
  const [origin, setOrigin] = useState(trip.origin);
  const [destination, setDestination] = useState(trip.destination);
  const [date, setDate] = useState(trip.date);
  const [time, setTime] = useState("09:00");
  const [passengers, setPassengers] = useState(trip.passengers);
  const [isChildrenTrip, setIsChildrenTrip] = useState(
    Boolean(trip.withChildren),
  );
  const [childrenUnder7, setChildrenUnder7] = useState(false);
  const [chaperonesCount, setChaperonesCount] = useState(2);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget).entries());
    setBusy(true);
    setError("");
    try {
      const res = await perform<{ id: number }>("createBroadcast", {
        ...f,
        origin,
        destination,
        date,
        time,
        passengers,
        isChildrenTrip,
        childrenUnder7: isChildrenTrip && childrenUnder7,
        chaperonesCount: isChildrenTrip ? chaperonesCount : 0,
        consent: f.consent === "on",
      });
      await onCreated(res.id);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Отправить заявку всем перевозчикам"
      subtitle="Вашу заявку увидят все транспортные компании в базе TransPort. Свободные перевозчики предложат свою стоимость, а вы выберете лучшее предложение."
      onClose={() => !busy && onClose()}
      wide
    >
      <form className="stack-form" onSubmit={submit}>
        <Honeypot />
        <div className="form-grid">
          <Field
            label="Откуда (город и точный адрес) *"
            hint="Например: Санкт-Петербург, площадь Восстания"
          >
            <input
              required
              value={origin}
              onChange={(e) => setOrigin(e.target.value)}
              maxLength={180}
              placeholder="Город, улица, дом или вокзал"
            />
          </Field>
          <Field
            label="Куда (город и точный адрес) *"
            hint="Можно указать адрес в том же или другом городе"
          >
            <input
              required
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              maxLength={180}
              placeholder="Город, улица, адрес назначения"
            />
          </Field>
          <Field label="Дата поездки *">
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>
          <Field label="Время выезда">
            <input
              name="time"
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
            />
          </Field>
          <Field label={isChildrenTrip ? "Количество детей *" : "Количество пассажиров *"}>
            <input
              type="number"
              min="1"
              max="200"
              required
              value={passengers}
              onChange={(e) => setPassengers(Number(e.target.value))}
            />
          </Field>
          <Field
            label="Желаемый бюджет, ₽ (необязательно)"
            hint="Перевозчики смогут предложить свою цену"
          >
            <input
              type="number"
              name="targetBudget"
              min="1000"
              max="10000000"
              placeholder="Ориентир цены или оставьте пустым"
            />
          </Field>

          <div className="field-full">
            <label className="check-row opgd-booking-toggle">
              <input
                type="checkbox"
                checked={isChildrenTrip}
                onChange={(e) => setIsChildrenTrip(e.target.checked)}
              />
              <span>
                <b>
                  Рейс с детьми (организованная группа детей · ОПГД по ПП РФ №
                  1527 и ГАИ)
                </b>
              </span>
            </label>
            {isChildrenTrip && (
              <OpgdInspectorBox
                origin={origin}
                destination={destination}
                date={date}
                time={time}
                passengers={passengers}
                childrenUnder7={childrenUnder7}
                onToggleUnder7={setChildrenUnder7}
                chaperonesCount={chaperonesCount}
                onChangeChaperones={setChaperonesCount}
              />
            )}
          </div>
          <Field label="Ваше имя *">
            <input
              name="contactName"
              required
              defaultValue={account?.role !== "guest" ? account?.name : ""}
              placeholder="Как к вам обращаться?"
              maxLength={100}
            />
          </Field>
          <Field label="Телефон для связи *">
            <input
              name="phone"
              type="tel"
              required
              placeholder="+7 (999) 000-00-00"
            />
          </Field>
          <Field label="Организация (если заказ от юрлица)" full>
            <input
              name="organization"
              placeholder="ООО «Компания», ИНН (необязательно)"
              maxLength={200}
            />
          </Field>
          <Field label="Детали маршрута и пожелания" full>
            <textarea
              name="notes"
              rows={2}
              maxLength={2000}
              placeholder="Промежуточные остановки, обратный выезд, багаж, детская группа и др."
            />
          </Field>
        </div>

        <label className="consent">
          <input name="consent" type="checkbox" defaultChecked required />
          <span>
            Согласен на публикацию маршрута в бирже заказов TransPort. Ваши
            личные контакты откроются только выбранному вами перевозчику.
          </span>
        </label>

        {error && <Notice error>{error}</Notice>}

        <div className="form-actions">
          <small>
            <ShieldCheck size={15} />
            Если никто не откликнется, заявка вас ни к чему не обязывает
          </small>
          <Button type="submit" busy={busy}>
            <Megaphone size={16} />
            Разослать всем перевозчикам
            <ArrowRight size={15} />
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function CustomerBroadcastsPanel({
  broadcasts,
  onRefresh,
  onOpenBookingChat,
  notify,
}: {
  broadcasts: RouteBroadcast[];
  onRefresh: () => Promise<void>;
  onOpenBookingChat: (bookingId: number) => void;
  notify: Notify;
}) {
  const [busyKey, setBusyKey] = useState<string | null>(null);

  if (!broadcasts.length) return null;

  return (
    <div className="broadcasts-customer-block">
      <div className="broadcasts-section-head">
        <span className="eyebrow dark-eyebrow">
          <Megaphone size={13} />
          ЗАЯВКИ ВСЕМ ПЕРЕВОЗЧИКАМ (ТЕНДЕРЫ)
        </span>
        <h2>Предложения от перевозчиков по вашим маршрутам</h2>
      </div>

      <div className="broadcast-cards-stack">
        {broadcasts.map((b) => {
          const isOpen = b.status === "open";
          return (
            <article className="broadcast-card" key={b.id}>
              <div className="broadcast-card-top">
                <div className="order-meta">
                  <span>ТЕНДЕР № ТЗ-{String(b.id).padStart(4, "0")}</span>
                  <span
                    className={`status ${
                      b.status === "open"
                        ? "status-approved"
                        : b.status === "matched"
                          ? "status-paid"
                          : "status-cancelled"
                    }`}
                  >
                    <i />
                    {b.status === "open"
                      ? `Сбор предложений (${b.offers.length})`
                      : b.status === "matched"
                        ? "Перевозчик выбран"
                        : "Отменена"}
                  </span>
                  {b.isChildrenTrip && (
                    <span className="opgd-order-pill">
                      <Baby size={12} /> Рейс с детьми (ОПГД · ГАИ)
                    </span>
                  )}
                </div>
                {isOpen && (
                  <button
                    type="button"
                    className="subtle-link"
                    disabled={busyKey === `cancel-${b.id}`}
                    onClick={async () => {
                      setBusyKey(`cancel-${b.id}`);
                      try {
                        await perform("cancelBroadcast", { broadcastId: b.id });
                        await onRefresh();
                        notify("Заявка всем перевозчикам закрыта");
                      } catch (e) {
                        notify(errorText(e), true);
                      } finally {
                        setBusyKey(null);
                      }
                    }}
                  >
                    Закрыть заявку
                  </button>
                )}
              </div>

              <h3 className="broadcast-route-title">
                {b.origin} <ArrowRight size={17} /> {b.destination}
              </h3>
              <p className="broadcast-route-meta">
                <span>
                  <CalendarDays size={13} />
                  {dateText(b.date, true)} · {b.time}
                </span>
                <span>
                  <UsersRound size={13} />
                  {b.passengers} пассажиров
                </span>
                {b.targetBudget && (
                  <span>Желаемый бюджет: {money(b.targetBudget)}</span>
                )}
              </p>
              {b.notes && <p className="broadcast-notes-line">{b.notes}</p>}

              {b.status === "matched" && b.bookingId && (
                <div className="broadcast-matched-banner">
                  <span>
                    <Check size={16} />
                    Вы выбрали исполнителя — сделка переведена в личный чат с
                    перевозчиком.
                  </span>
                  <Button
                    secondary
                    onClick={() => onOpenBookingChat(b.bookingId!)}
                  >
                    <MessageSquareText size={15} />
                    Открыть чат сделки
                  </Button>
                </div>
              )}

              {b.offers.length > 0 ? (
                <div className="broadcast-offers-list">
                  {b.offers.map((o) => (
                    <div
                      key={o.id}
                      className={`broadcast-offer-item ${
                        o.status === "accepted" ? "is-accepted" : ""
                      }`}
                    >
                      <img src={o.carrierImage} alt={o.carrierName} />
                      <div className="broadcast-offer-main">
                        <div className="broadcast-offer-title">
                          <strong>
                            {o.carrierName}
                            {o.carrierVerified && <Verified />}
                          </strong>
                          <span className="rating">
                            <Star size={12} fill="currentColor" />
                            {o.carrierRating
                              ? ratingText(o.carrierRating)
                              : "Новый"}
                          </span>
                        </div>
                        <small>
                          {o.vehicleProposed} · парк {o.carrierFleetSize || 1}{" "}
                          {plural(o.carrierFleetSize || 1, [
                            "автобус",
                            "автобуса",
                            "автобусов",
                          ])}
                        </small>
                        <p>{o.comment}</p>
                      </div>
                      <div className="broadcast-offer-right">
                        <small>Предложение</small>
                        <strong>{money(o.price)}</strong>
                        {isOpen ? (
                          <Button
                            busy={busyKey === `accept-${o.id}`}
                            onClick={async () => {
                              setBusyKey(`accept-${o.id}`);
                              try {
                                const res = await perform<{
                                  bookingId: number;
                                  carrierName: string;
                                }>("acceptBroadcastOffer", {
                                  broadcastId: b.id,
                                  offerId: o.id,
                                });
                                await onRefresh();
                                notify(
                                  `Выбран перевозчик «${res.carrierName}»! Открываем чат сделки.`,
                                );
                                onOpenBookingChat(res.bookingId);
                              } catch (e) {
                                notify(errorText(e), true);
                              } finally {
                                setBusyKey(null);
                              }
                            }}
                          >
                            Выбрать
                            <ArrowRight size={14} />
                          </Button>
                        ) : o.status === "accepted" ? (
                          <span className="status status-paid">
                            <i />
                            Выбран вами
                          </span>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              ) : isOpen ? (
                <div className="broadcast-waiting-box">
                  <div className="broadcast-waiting-copy">
                    <Clock3 size={18} />
                    <div>
                      <strong>
                        Ожидаем откликов — пока ни один перевозчик не взял заказ
                      </strong>
                      <p>
                        Заявка видна всем перевозчикам в бирже заказов. Как
                        только компании предложат свою стоимость, они появятся
                        здесь.
                      </p>
                    </div>
                  </div>
                  <Button
                    secondary
                    busy={busyKey === `sim-${b.id}`}
                    onClick={async () => {
                      setBusyKey(`sim-${b.id}`);
                      try {
                        const r = await perform<{ added: number }>(
                          "simulateBroadcastOffers",
                          { broadcastId: b.id },
                        );
                        await onRefresh();
                        notify(
                          `Получено предложений от перевозчиков: ${r.added}`,
                        );
                      } catch (e) {
                        notify(errorText(e), true);
                      } finally {
                        setBusyKey(null);
                      }
                    }}
                  >
                    <Sparkles size={15} />
                    Смоделировать отклики перевозчиков
                  </Button>
                </div>
              ) : null}
            </article>
          );
        })}
      </div>
    </div>
  );
}

export function CarrierTenderBoard({
  openBroadcasts,
  fleet,
  onRefresh,
  notify,
}: {
  openBroadcasts: RouteBroadcast[];
  fleet: Carrier[];
  onRefresh: () => Promise<void>;
  notify: Notify;
}) {
  const [activeBidId, setActiveBidId] = useState<number | null>(null);
  const [selectedCarrierId, setSelectedCarrierId] = useState<number>(
    fleet[0]?.id || 0,
  );
  const [price, setPrice] = useState<string>("");
  const [comment, setComment] = useState<string>("");
  const [busy, setBusy] = useState(false);

  if (!openBroadcasts.length) {
    return (
      <EmptyState
        icon={<Megaphone size={30} />}
        heading="Открытых тендеров пока нет"
        text="Когда заказчик отправит заявку сразу всем перевозчикам (например, по нестандартному адресу или маршруту), она сразу появится здесь — вы сможете предложить свою стоимость."
      />
    );
  }

  return (
    <div className="broadcast-cards-stack">
      {openBroadcasts.map((b) => {
        const myOffer = b.offers[0];
        const isBidding = activeBidId === b.id;

        return (
          <article className="broadcast-card" key={b.id}>
            <div className="broadcast-card-top">
              <div className="order-meta">
                <span>ЗАЯВКА № ТЗ-{String(b.id).padStart(4, "0")}</span>
                <span className="status status-approved">
                  <i />
                  Открытый заказ
                </span>
                {b.isChildrenTrip && (
                  <span className="opgd-order-pill">
                    <Baby size={12} /> Рейс с детьми (ОПГД · ГАИ)
                  </span>
                )}
                {b.organization && (
                  <span className="zero-fee-tag">{b.organization}</span>
                )}
              </div>
              {b.targetBudget && (
                <strong className="deal-amount-pill">
                  Ориентир клиента: {money(b.targetBudget)}
                </strong>
              )}
            </div>

            <h3 className="broadcast-route-title">
              {b.origin} <ArrowRight size={17} /> {b.destination}
            </h3>
            <p className="broadcast-route-meta">
              <span>
                <CalendarDays size={13} />
                {dateText(b.date, true)} · {b.time}
              </span>
              <span>
                <UsersRound size={13} />
                {b.passengers} пассажиров
              </span>
            </p>
            {b.notes && <p className="broadcast-notes-line">{b.notes}</p>}

            {myOffer && !isBidding ? (
              <div className="my-submitted-offer">
                <div>
                  <span className="eyebrow dark-eyebrow">ВАШЕ ПРЕДЛОЖЕНИЕ</span>
                  <strong>
                    {money(myOffer.price)} · {myOffer.vehicleProposed}
                  </strong>
                  <p>{myOffer.comment}</p>
                </div>
                <Button
                  secondary
                  onClick={() => {
                    setSelectedCarrierId(myOffer.carrierId);
                    setPrice(String(myOffer.price));
                    setComment(myOffer.comment);
                    setActiveBidId(b.id);
                  }}
                >
                  Изменить цену
                </Button>
              </div>
            ) : isBidding ? (
              <form
                className="carrier-offer-form"
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBusy(true);
                  try {
                    await perform("submitBroadcastOffer", {
                      broadcastId: b.id,
                      carrierId: selectedCarrierId || fleet[0]?.id,
                      price: Number(price),
                      comment,
                    });
                    setActiveBidId(null);
                    await onRefresh();
                    notify("Ваше предложение отправлено заказчику!");
                  } catch (err) {
                    notify(errorText(err), true);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <div className="carrier-offer-form-head">
                  <strong>Предложить свою стоимость заказчику</strong>
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => setActiveBidId(null)}
                  >
                    Отмена
                  </button>
                </div>
                <div className="form-grid">
                  <Field label="Какой транспорт подадите">
                    <select
                      value={selectedCarrierId || fleet[0]?.id || ""}
                      onChange={(e) =>
                        setSelectedCarrierId(Number(e.target.value))
                      }
                    >
                      {fleet.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} — {c.model} ({c.seats} мест)
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Ваша стоимость за весь заказ, ₽ *">
                    <input
                      type="number"
                      min="500"
                      max="10000000"
                      required
                      value={price}
                      onChange={(e) => setPrice(e.target.value)}
                      placeholder={String(b.targetBudget || 35000)}
                    />
                  </Field>
                  <Field label="Комментарий и условия для клиента" full>
                    <input
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="Например: подадим автобус за 20 мин до выезда, работаем с НДС / СБП"
                      maxLength={800}
                    />
                  </Field>
                </div>
                <div className="secure-dialog-actions">
                  <Button type="submit" busy={busy}>
                    <Send size={14} />
                    Отправить предложение
                  </Button>
                </div>
              </form>
            ) : (
              <div className="tender-bid-actions">
                {fleet.length > 0 ? (
                  <Button
                    onClick={() => {
                      setSelectedCarrierId(fleet[0].id);
                      setPrice(String(b.targetBudget || fleet[0].price));
                      setComment("");
                      setActiveBidId(b.id);
                    }}
                  >
                    <BusFront size={15} />
                    Предложить свою стоимость
                  </Button>
                ) : (
                  <Notice>
                    Добавьте автобус во вкладке «Мой автопарк», чтобы отправлять
                    ценовые предложения заказчикам.
                  </Notice>
                )}
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}
