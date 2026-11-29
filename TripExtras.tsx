"use client";
import { useEffect, useState } from "react";
import { CalendarDays, Check, Link2, Mail, Star, X } from "lucide-react";
import { dateText, type Booking, type Carrier } from "@/lib/types";
import { errorText, perform, type Notify } from "@/lib/client";
import { Button, Field, Modal, Notice } from "./ui";
export function Availability({
  c,
  refresh,
  notify,
}: {
  c: Carrier;
  refresh: () => Promise<void>;
  notify: Notify;
}) {
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [date, setDate] = useState("");
  const today = new Date().toISOString().slice(0, 10);
  const blocked = (c.unavailableDates || []).filter((d) => d >= today);
  const change = async (d: string, block: boolean) => {
    setBusy(true);
    setError("");
    try {
      await perform("availability", { carrierId: c.id, date: d, block });
      await refresh();
      setDate("");
      notify(
        block
          ? "Транспорт отмечен занятым на выбранную дату"
          : "Дата снова доступна для поиска",
      );
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="fleet-actions">
      <Button secondary onClick={() => setOpen(true)}>
        <CalendarDays size={15} />
        Календарь занятости
      </Button>
      {open && (
        <Modal
          title="Календарь занятости"
          subtitle={`${c.name} · ${c.model}`}
          onClose={() => !busy && setOpen(false)}
        >
          <p className="availability-description">
            Отмечайте дни, когда транспорт занят вне площадки. В эти даты
            пассажиры не увидят его в поиске. Согласованные на площадке поездки
            учитываются автоматически.
          </p>
          <h4>Занятые даты</h4>
          {blocked.length ? (
            <div className="blocked-dates">
              {blocked.map((d) => (
                <button
                  key={d}
                  disabled={busy}
                  title="Освободить дату"
                  onClick={() => change(d, false)}
                >
                  {dateText(d, true)}
                  <X size={12} />
                </button>
              ))}
            </div>
          ) : (
            <p className="availability-description">
              Дополнительных ограничений нет.
            </p>
          )}
          <form
            className="stack-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (date) change(date, true);
            }}
          >
            <Field label="Отметить занятую дату">
              <input
                type="date"
                required
                min={today}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </Field>
            <Button
              type="submit"
              busy={busy}
              disabled={!date || blocked.includes(date)}
            >
              Отметить занятым
            </Button>
          </form>
          {error && <Notice error>{error}</Notice>}
        </Modal>
      )}
    </div>
  );
}
export function DispatchLink({ id }: { id: number }) {
  const [link, setLink] = useState<{ url: string; email: string } | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <div className="manual-invite">
      {!link ? (
        <button
          className="text-link"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              setLink(
                await perform<{ url: string; email: string }>("dispatchLink", {
                  id,
                }),
              );
            } catch (e) {
              setError(errorText(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          <Link2 size={14} />
          {busy ? "Готовим ссылку…" : "Подготовить ссылку для диспетчера"}
        </button>
      ) : (
        <>
          <Field
            label="Одноразовая ссылка для согласования"
            hint="Только для диспетчера этой компании. Действует 24 часа. Новая ссылка заменяет предыдущую."
          >
            <input
              readOnly
              value={link.url}
              onFocus={(e) => e.target.select()}
            />
          </Field>
          <a
            className="text-link template-link"
            href={`mailto:${link.email}?subject=${encodeURIComponent(`Заявка № TP-${id} · TransPort`)}&body=${encodeURIComponent(`Поступила заявка на поездку на площадке TransPort. Согласуйте её по защищённой ссылке: ${link.url}`)}`}
          >
            <Mail size={14} />
            Передать по email
          </a>
        </>
      )}
      {error && <Notice error>{error}</Notice>}
    </div>
  );
}
export function RateTrip({
  b,
  refresh,
}: {
  b: Booking;
  refresh: () => Promise<void>;
}) {
  const [stars, setStars] = useState(5),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [sent, setSent] = useState(false);
  if (
    b.status !== "paid" ||
    b.demo ||
    b.date >= new Date().toISOString().slice(0, 10)
  )
    return null;
  if (sent || b.reviewId)
    return (
      <Notice>Спасибо! Ваш отзыв опубликован в карточке перевозчика.</Notice>
    );
  return (
    <form
      className="review-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        const message = new FormData(e.currentTarget).get("message");
        try {
          await perform("review", { id: b.id, stars, message });
          setSent(true);
          await refresh();
        } catch (e) {
          setError(errorText(e));
        } finally {
          setBusy(false);
        }
      }}
    >
      <h3>Как прошла поездка?</h3>
      <div className="review-score">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            type="button"
            aria-label={`Оценка ${n} из 5`}
            aria-pressed={n === stars}
            onClick={() => setStars(n)}
            key={n}
          >
            <Star size={22} fill={n <= stars ? "currentColor" : "none"} />
          </button>
        ))}
      </div>
      <Field
        label="Отзыв о перевозчике"
        hint="Будет опубликован с вашим именем и первой буквой фамилии."
      >
        <textarea
          name="message"
          rows={3}
          maxLength={1500}
          required
          placeholder="Расскажите о транспорте, пунктуальности и комфорте"
        />
      </Field>
      {error && <Notice error>{error}</Notice>}
      <Button busy={busy} type="submit">
        Опубликовать отзыв
      </Button>
    </form>
  );
}
type Review = {
  id: number;
  author: string;
  stars: number;
  message: string;
  createdAt: string;
};
export function CustomerReviews({ id }: { id: number }) {
  const [reviews, setReviews] = useState<Review[] | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    fetch(`/api/reviews/${id}`, { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error("Не удалось загрузить отзывы.");
        return r.json();
      })
      .then((d) => {
        if (active) setReviews(d.reviews);
      })
      .catch((e) => {
        if (active) setError(errorText(e));
      });
    return () => {
      active = false;
    };
  }, [id]);
  return error ? (
    <Notice error>{error}</Notice>
  ) : reviews === null ? (
    <p>Загружаем отзывы…</p>
  ) : !reviews.length ? (
    <p>Здесь появятся отзывы пассажиров после первых оплаченных поездок.</p>
  ) : (
    <>
      {reviews.map((r) => (
        <div className="review-item" key={r.id}>
          <span className="review-avatar">{r.author.slice(0, 1)}</span>
          <div>
            <b>{r.author}</b>
            <span className="review-stars">{"★".repeat(r.stars)}</span>
            <small className="real-review-date">
              {new Date(r.createdAt).toLocaleDateString("ru-RU")}
            </small>
            <p>{r.message}</p>
          </div>
        </div>
      ))}
    </>
  );
}
