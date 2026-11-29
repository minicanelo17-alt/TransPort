"use client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Check,
  Clock3,
  Eye,
  ImagePlus,
  Megaphone,
  MousePointerClick,
  Pause,
  Pencil,
  Play,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import type { AdBanner } from "@/lib/types";
import {
  errorText,
  perform,
  uploadPhotoFile,
  type Notify,
  type View,
} from "@/lib/client";
import { Button, Field, Modal, Notice } from "./ui";

export function formatDurationLabel(totalSec: number) {
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins > 0 && secs > 0) return `${mins} мин ${secs} сек`;
  if (mins > 0) return `${mins} мин (${totalSec} сек)`;
  return `${secs} сек`;
}

export function formatCountdown(sec: number) {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

export function AdRotatorWindow({
  ads,
  isAdmin = false,
  onNavigate,
}: {
  ads: AdBanner[];
  isAdmin?: boolean;
  onNavigate?: (view: View) => void;
}) {
  const activeAds = ads.filter((a) => a.active);
  const [idx, setIdx] = useState(0);
  const safeIdx = activeAds.length ? idx % activeAds.length : 0;
  const current = activeAds[safeIdx];
  const duration = Math.max(5, current?.durationSeconds || 30);

  const [elapsedMs, setElapsedMs] = useState(0);
  const viewedInCycleRef = useRef<number | null>(null);

  useEffect(() => {
    setElapsedMs(0);
  }, [safeIdx, current?.id, duration]);

  useEffect(() => {
    if (!current || viewedInCycleRef.current === current.id) return;
    viewedInCycleRef.current = current.id;
    perform("trackAdEvent", { adId: current.id, kind: "view" }).catch(() => {});
  }, [current]);

  // Infinite cyclic rotation across ANY number of active banners (1..N -> back to 1)
  useEffect(() => {
    if (!activeAds.length) return;
    const stepMs = 250;
    const targetMs = duration * 1000;

    const timer = setInterval(() => {
      setElapsedMs((prev) => {
        const next = prev + stepMs;
        if (next >= targetMs) {
          viewedInCycleRef.current = null;
          setIdx((cur) => (cur + 1) % activeAds.length);
          return 0;
        }
        return next;
      });
    }, stepMs);

    return () => clearInterval(timer);
  }, [activeAds.length, duration, safeIdx]);

  if (!current) return null;

  const remainingSec = Math.max(0, duration - elapsedMs / 1000);
  const progressPct = Math.min(100, (elapsedMs / (duration * 1000)) * 100);

  const handleCtaClick = () => {
    perform("trackAdEvent", { adId: current.id, kind: "click" }).catch(
      () => {},
    );
    if (!current.targetUrl) return;
    if (current.targetUrl.startsWith("/")) {
      const url = new URL(current.targetUrl, window.location.origin);
      const v = url.searchParams.get("view") as View | null;
      if (v && onNavigate) {
        onNavigate(v);
        return;
      }
      if (current.targetUrl === "/" && onNavigate) {
        onNavigate("search");
        return;
      }
    }
    window.open(current.targetUrl, "_blank", "noopener,noreferrer");
  };

  const publicBadge = current.badgeText
    .replace(/\s*·\s*Слот\s*№\d+/gi, "")
    .trim();

  return (
    <aside className="ad-showcase-window" aria-label="Рекламный блок партнёров">
      {isAdmin && (
        <div
          className="ad-progress-line"
          style={{ width: `${progressPct}%` }}
          aria-hidden="true"
        />
      )}
      <div className="ad-showcase-inner">
        <div className="ad-showcase-media">
          <img src={current.imageUrl} alt={current.title} />
          {publicBadge && <span className="ad-slot-badge">{publicBadge}</span>}
        </div>

        <div className="ad-showcase-body">
          <div className="ad-meta-top">
            <span className="ad-label-pill">
              <Megaphone size={12} />
              Реклама · {current.advertiserName}
              {current.advertiserInn ? ` (ИНН ${current.advertiserInn})` : ""}
            </span>
            {isAdmin && (
              <span
                className="ad-timer-pill"
                title={`Видно только администратору · длительность ${formatDurationLabel(duration)}`}
              >
                <Clock3 size={12} />
                Админ: Слот {safeIdx + 1} из {activeAds.length} ·{" "}
                {formatCountdown(remainingSec)}
              </span>
            )}
          </div>

          <h3>{current.title}</h3>
          <p>{current.subtitle}</p>

          <div className="ad-showcase-footer">
            <button
              type="button"
              className="btn btn-primary btn-small ad-cta-btn"
              onClick={handleCtaClick}
            >
              {current.ctaText || "Подробнее"}
              {current.targetUrl.startsWith("http") ? (
                <ArrowUpRight size={14} />
              ) : (
                <ArrowRight size={14} />
              )}
            </button>

            {isAdmin && activeAds.length > 1 && (
              <div
                className="ad-dots-nav"
                role="tablist"
                aria-label="Управление слотами рекламы (только для администратора)"
              >
                {activeAds.map((item, i) => (
                  <button
                    type="button"
                    key={item.id}
                    role="tab"
                    aria-selected={i === safeIdx}
                    className={`ad-dot-btn ${i === safeIdx ? "active" : ""}`}
                    onClick={() => {
                      viewedInCycleRef.current = null;
                      setIdx(i);
                      setElapsedMs(0);
                    }}
                    title={`Слот №${i + 1}: ${item.advertiserName} (${formatDurationLabel(item.durationSeconds)})`}
                  >
                    <span>
                      №{i + 1} · {formatCountdown(item.durationSeconds)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}

function AdFormFields({
  editing,
  nextPosition,
  onSaved,
  onCancel,
  notify,
}: {
  editing: AdBanner | null;
  nextPosition: number;
  onSaved: () => Promise<void>;
  onCancel?: () => void;
  notify: Notify;
}) {
  const initSec = editing?.durationSeconds ?? 30;
  const [minutes, setMinutes] = useState(Math.floor(initSec / 60));
  const [seconds, setSeconds] = useState(initSec % 60);
  const [position, setPosition] = useState(editing?.position ?? nextPosition);
  const [advertiserName, setAdvertiserName] = useState(
    editing?.advertiserName || "",
  );
  const [advertiserInn, setAdvertiserInn] = useState(
    editing?.advertiserInn || "",
  );
  const [title, setTitle] = useState(editing?.title || "");
  const [subtitle, setSubtitle] = useState(editing?.subtitle || "");
  const [badgeText, setBadgeText] = useState(
    editing?.badgeText || "Партнёр TransPort",
  );
  const [ctaText, setCtaText] = useState(editing?.ctaText || "Подробнее");
  const [targetUrl, setTargetUrl] = useState(editing?.targetUrl || "https://");
  const [imageUrl, setImageUrl] = useState(
    editing?.imageUrl || "/images/white-coach.jpg",
  );
  const [customImageLink, setCustomImageLink] = useState("");
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!editing) {
      setPosition(nextPosition);
    }
  }, [editing, nextPosition]);

  const totalSeconds = Math.max(5, minutes * 60 + seconds);

  return (
    <form
      className="stack-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        const finalImg = customImageLink.trim() || imageUrl;
        try {
          await perform("saveAdBanner", {
            id: editing?.id ?? null,
            position,
            advertiserName,
            advertiserInn,
            title,
            subtitle,
            badgeText,
            ctaText,
            targetUrl,
            imageUrl: finalImg,
            durationSeconds: totalSeconds,
            active: editing ? editing.active : true,
          });
          await onSaved();
          if (!editing) {
            setAdvertiserName("");
            setAdvertiserInn("");
            setTitle("");
            setSubtitle("");
            setCustomImageLink("");
          }
          notify(
            editing
              ? `Рекламный баннер №${position} обновлён (${formatDurationLabel(totalSeconds)})`
              : `Ваша реклама добавлена в очередь под №${position} (${formatDurationLabel(totalSeconds)})!`,
          );
          onCancel?.();
        } catch (err) {
          setError(errorText(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="ad-upload-top-grid">
        <div className="ad-upload-drop-col">
          <div className="ad-live-thumb-preview">
            <img
              src={customImageLink.trim() || imageUrl}
              alt="Превью рекламного баннера"
            />
            <span className="ad-slot-badge">
              {badgeText || "Партнёр TransPort"}
            </span>
          </div>

          <label className="upload-zone compact-upload-zone ad-main-upload-btn">
            <ImagePlus size={22} />
            <strong>
              {uploading
                ? "Обрабатываем и загружаем баннер…"
                : "Загрузить свою картинку баннера с компьютера / телефона"}
            </strong>
            <span>JPG, PNG или WebP до 2,5 МБ · без потери качества</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={uploading}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setUploading(true);
                setError("");
                try {
                  const u = await uploadPhotoFile(file);
                  setImageUrl(u);
                  setCustomImageLink("");
                  notify("Ваша картинка баннера успешно загружена!");
                } catch (err) {
                  setError(errorText(err));
                } finally {
                  setUploading(false);
                }
              }}
            />
          </label>

          <Field label="Или прямая HTTPS-ссылка на готовый баннер (необязательно)">
            <input
              type="url"
              value={customImageLink}
              onChange={(e) => setCustomImageLink(e.target.value)}
              placeholder="https://..."
            />
          </Field>
        </div>

        <div className="stack-form">
          <div className="ad-duration-config-box">
            <div className="ad-duration-head">
              <strong>
                <Clock3 size={15} /> Сколько времени висит этот баннер:{" "}
                <span>{formatDurationLabel(totalSeconds)}</span>
              </strong>
              <div className="ad-preset-pills">
                {[
                  [0, 15, "15 сек"],
                  [0, 30, "30 сек"],
                  [1, 0, "1 мин"],
                  [2, 0, "2 мин"],
                  [5, 0, "5 мин"],
                ].map(([m, s, label]) => (
                  <button
                    type="button"
                    key={String(label)}
                    className={minutes === m && seconds === s ? "active" : ""}
                    onClick={() => {
                      setMinutes(Number(m));
                      setSeconds(Number(s));
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="form-grid">
              <Field label="Минут">
                <input
                  type="number"
                  min="0"
                  max="1440"
                  value={minutes}
                  onChange={(e) =>
                    setMinutes(Math.max(0, Math.min(1440, Number(e.target.value))))
                  }
                />
              </Field>
              <Field label="Секунд">
                <input
                  type="number"
                  min="0"
                  max="59"
                  step="5"
                  value={seconds}
                  onChange={(e) =>
                    setSeconds(Math.max(0, Math.min(59, Number(e.target.value))))
                  }
                />
              </Field>
            </div>
          </div>

          <div className="form-grid">
            <Field
              label="Номер в очереди (любое кол-во слотов: 1, 2… 50…)"
              hint="В каком порядке показывать баннер в круге"
            >
              <input
                type="number"
                min="1"
                max="1000000"
                required
                value={position}
                onChange={(e) => setPosition(Math.max(1, Number(e.target.value)))}
              />
            </Field>
            <Field label="Плашка на фото">
              <input
                value={badgeText}
                onChange={(e) => setBadgeText(e.target.value)}
                maxLength={50}
                placeholder="Партнёр TransPort"
              />
            </Field>
            <Field label="Рекламодатель (компания / бренд) *">
              <input
                required
                value={advertiserName}
                onChange={(e) => setAdvertiserName(e.target.value)}
                placeholder="ООО «Компания» или ваш проект"
                maxLength={120}
              />
            </Field>
            <Field label="ИНН рекламодателя (необязательно)">
              <input
                value={advertiserInn}
                onChange={(e) => setAdvertiserInn(e.target.value)}
                placeholder="10 или 12 цифр"
                maxLength={12}
              />
            </Field>
            <Field label="Заголовок вашей рекламы *" full>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Главный заголовок рекламного предложения"
                maxLength={140}
              />
            </Field>
            <Field label="Текст объявления *" full>
              <textarea
                rows={2}
                required
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="Краткое описание акции, услуги или условий"
                maxLength={360}
              />
            </Field>
            <Field label="Надпись на кнопке">
              <input
                value={ctaText}
                onChange={(e) => setCtaText(e.target.value)}
                maxLength={40}
                placeholder="Перейти на сайт"
              />
            </Field>
            <Field label="Куда ведёт клик по рекламе (ссылка)">
              <input
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="https://сайт-рекламодателя.рф"
                maxLength={500}
              />
            </Field>
          </div>
        </div>
      </div>

      {error && <Notice error>{error}</Notice>}

      <div className="secure-dialog-actions">
        {onCancel && (
          <Button secondary type="button" onClick={onCancel}>
            Отмена
          </Button>
        )}
        <Button type="submit" busy={busy} disabled={uploading}>
          {editing ? (
            <>
              <Check size={15} />
              Сохранить изменения баннера
            </>
          ) : (
            <>
              <Upload size={15} />
              Загрузить и поставить в ротацию (№{position} ·{" "}
              {formatDurationLabel(totalSeconds)})
            </>
          )}
        </Button>
      </div>
    </form>
  );
}

export function AdminAdsManager({
  ads,
  onRefresh,
  notify,
}: {
  ads: AdBanner[];
  onRefresh: () => Promise<void>;
  notify: Notify;
}) {
  const [editingBanner, setEditingBanner] = useState<AdBanner | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);

  const activeCycleAds = ads.filter((a) => a.active);
  const fullCycleSec = activeCycleAds.reduce(
    (sum, a) => sum + a.durationSeconds,
    0,
  );
  const maxPos = ads.reduce((m, a) => Math.max(m, a.position), 0);

  const quickUpdateAd = async (
    ad: AdBanner,
    patch: Partial<AdBanner>,
    msg: string,
  ) => {
    setBusyId(ad.id);
    try {
      await perform("saveAdBanner", {
        ...ad,
        ...patch,
      });
      await onRefresh();
      notify(msg);
    } catch (e) {
      notify(errorText(e), true);
    } finally {
      setBusyId(null);
    }
  };

  const swapOrder = async (idx: number, direction: -1 | 1) => {
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= ads.length) return;
    const first = ads[idx];
    const second = ads[targetIdx];
    setBusyId(first.id);
    try {
      await perform("saveAdBanner", {
        ...first,
        position: second.position === first.position ? targetIdx + 1 : second.position,
      });
      await perform("saveAdBanner", {
        ...second,
        position: first.position === second.position ? idx + 1 : first.position,
      });
      await onRefresh();
      notify("Порядок рекламы в очереди обновлён");
    } catch (e) {
      notify(errorText(e), true);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="stack-form">
      <div className="content-panel ad-upload-constructor-panel">
        <div className="intro-with-action" style={{ marginBottom: showCreateForm ? 16 : 0 }}>
          <div>
            <span className="eyebrow dark-eyebrow">
              <Plus size={13} />
              БЕЗЛИМИТНАЯ ОЧЕРЕДЬ РЕКЛАМНЫХ БАННЕРОВ (1, 5, 20, 100+ СЛОТОВ)
            </span>
            <h3>Загрузить собственную рекламу на сайт</h3>
            <p>
              Количество рекламных слотов <b>не ограничено</b> — добавляйте
              сколько угодно рекламодателей. Каждый баннер висит ровно своё
              выставленное время, после чего по кругу включается следующий.
            </p>
          </div>
          <Button
            secondary={showCreateForm}
            onClick={() => setShowCreateForm(!showCreateForm)}
          >
            <Plus size={16} />
            {showCreateForm ? "Свернуть форму загрузки" : "Добавить ещё рекламу"}
          </Button>
        </div>

        {showCreateForm && (
          <AdFormFields
            editing={null}
            nextPosition={maxPos + 1}
            onSaved={onRefresh}
            notify={notify}
          />
        )}
      </div>

      <div className="content-panel">
        <div className="ad-cycle-head" style={{ marginBottom: 10 }}>
          <strong>
            Бесконечная цепочка показа сейчас ({activeCycleAds.length} активных
            из {ads.length} загруженных):
          </strong>
          <span>
            Полный круг всех баннеров:{" "}
            <b>{formatDurationLabel(fullCycleSec)}</b>
          </span>
        </div>

        {activeCycleAds.length > 0 ? (
          <div className="ad-cycle-chain">
            {activeCycleAds.map((a, idx) => (
              <div className="ad-cycle-step" key={a.id}>
                <span className="ad-step-num">#{idx + 1}</span>
                <div>
                  <b>{a.advertiserName}</b>
                  <small>{formatDurationLabel(a.durationSeconds)}</small>
                </div>
                {idx < activeCycleAds.length - 1 && (
                  <ArrowRight size={14} className="ad-step-arrow" />
                )}
              </div>
            ))}
            <span className="ad-cycle-loop-tag">↺ Повтор круга с #1</span>
          </div>
        ) : (
          <p className="help-text">
            Все баннеры поставлены на паузу или удалены — рекламное окно на
            витрине сейчас скрыто.
          </p>
        )}
      </div>

      {activeCycleAds.length > 0 && (
        <div>
          <small className="muted-caption" style={{ marginBottom: 6 }}>
            КОНТРОЛЬ РОТАЦИИ В РЕАЛЬНОМ ВРЕМЕНИ (ТАЙМЕР И НОМЕРА СЛОТОВ ВИДНЫ
            ТОЛЬКО ВАМ):
          </small>
          <AdRotatorWindow ads={ads} isAdmin />
        </div>
      )}

      <div className="ad-admin-cards">
        {ads.map((a, index) => {
          const ctr =
            a.views > 0 ? ((a.clicks / a.views) * 100).toFixed(1) : "0.0";
          return (
            <article
              key={a.id}
              className={`content-panel ad-admin-card ${!a.active ? "is-paused" : ""}`}
            >
              <img src={a.imageUrl} alt={a.title} className="ad-admin-thumb" />
              <div className="ad-admin-info">
                <div className="order-meta">
                  <span>ОЧЕРЕДЬ №{a.position}</span>
                  <span
                    className={`status ${a.active ? "status-paid" : "status-cancelled"}`}
                  >
                    <i />
                    {a.active ? "Крутится на сайте" : "На паузе"}
                  </span>
                  <span className="chat-count-pill">
                    <Clock3 size={12} />
                    {formatDurationLabel(a.durationSeconds)}
                  </span>
                </div>
                <h3>{a.title}</h3>
                <p>
                  <b>{a.advertiserName}</b>
                  {a.advertiserInn ? ` (ИНН ${a.advertiserInn})` : ""} —{" "}
                  {a.subtitle}
                </p>

                <div className="ad-quick-timers">
                  <small>Время показа:</small>
                  {[
                    [15, "15 сек"],
                    [30, "30 сек"],
                    [60, "1 мин"],
                    [90, "1,5 мин"],
                    [120, "2 мин"],
                    [300, "5 мин"],
                  ].map(([sec, lbl]) => (
                    <button
                      type="button"
                      key={Number(sec)}
                      disabled={busyId === a.id}
                      className={
                        a.durationSeconds === Number(sec) ? "active" : ""
                      }
                      onClick={() =>
                        void quickUpdateAd(
                          a,
                          { durationSeconds: Number(sec) },
                          `«${a.advertiserName}»: время показа изменено на ${lbl}`,
                        )
                      }
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="ad-admin-metrics">
                <div className="ad-metric-pills">
                  <span>
                    <Eye size={13} /> {a.views} показов
                  </span>
                  <span>
                    <MousePointerClick size={13} /> {a.clicks} кликов (CTR {ctr}
                    %)
                  </span>
                </div>
                <div className="table-inline-actions">
                  <button
                    type="button"
                    className="icon-button"
                    title="Поднять выше в очереди"
                    disabled={index === 0 || busyId !== null}
                    onClick={() => void swapOrder(index, -1)}
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    title="Опустить ниже в очереди"
                    disabled={index === ads.length - 1 || busyId !== null}
                    onClick={() => void swapOrder(index, 1)}
                  >
                    <ArrowDown size={14} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={() => setEditingBanner(a)}
                  >
                    <Pencil size={13} />
                    Изменить
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    disabled={busyId === a.id}
                    onClick={async () => {
                      setBusyId(a.id);
                      try {
                        await perform("toggleAdBanner", {
                          id: a.id,
                          active: !a.active,
                        });
                        await onRefresh();
                        notify(
                          !a.active
                            ? "Баннер включён в ротацию"
                            : "Баннер поставлен на паузу",
                        );
                      } catch (e) {
                        notify(errorText(e), true);
                      } finally {
                        setBusyId(null);
                      }
                    }}
                  >
                    {a.active ? <Pause size={13} /> : <Play size={13} />}
                    {a.active ? "Пауза" : "Включить"}
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label="Удалить баннер"
                    disabled={busyId === a.id}
                    onClick={async () => {
                      setBusyId(a.id);
                      try {
                        await perform("deleteAdBanner", { id: a.id });
                        await onRefresh();
                        notify("Рекламный баннер удалён из очереди");
                      } catch (e) {
                        notify(errorText(e), true);
                      } finally {
                        setBusyId(null);
                      }
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {editingBanner && (
        <Modal
          title={`Редактировать рекламу №${editingBanner.position}`}
          subtitle="Замените картинку, текст, ссылку или выставите любое время показа в минутах и секундах."
          onClose={() => setEditingBanner(null)}
          wide
        >
          <AdFormFields
            editing={editingBanner}
            nextPosition={editingBanner.position}
            onSaved={onRefresh}
            onCancel={() => setEditingBanner(null)}
            notify={notify}
          />
        </Modal>
      )}
    </div>
  );
}

export function OwnerHeaderCustomizationCard({
  heroTagline,
  onSaved,
  notify,
}: {
  heroTagline: string;
  onSaved: () => Promise<void>;
  notify: Notify;
}) {
  const [value, setValue] = useState(heroTagline);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setValue(heroTagline);
  }, [heroTagline]);

  const presets = [
    "Агрегатор заказных перевозок",
    "База проверенных перевозчиков России",
    "Заказ автобусов и микроавтобусов напрямую",
    "",
  ];

  return (
    <div className="content-panel">
      <div className="intro-with-action" style={{ marginBottom: 14 }}>
        <div>
          <span className="eyebrow dark-eyebrow">ОФОРМЛЕНИЕ ШАПКИ САЙТА</span>
          <h3>Текст строки в шапке над картой маршрута</h3>
          <p>
            Измените верхнюю подпись рядом с логотипом <b>TP · TRANSPORT</b> на
            главной карте или оставьте поле пустым, чтобы на шапке оставалась
            исключительно карта с названиями городов.
          </p>
        </div>
      </div>

      <form
        className="stack-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await perform("saveHeroTagline", { heroTagline: value });
            await onSaved();
            notify(
              value.trim()
                ? "Надпись в шапке сайта обновлена!"
                : "Надпись скрыта — в шапке отображается только карта и города!",
            );
          } catch (err) {
            notify(errorText(err), true);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field
          label="Надпись в шапке (можно написать свой вариант или очистить поле)"
          hint="Максимум 140 символов. Изменение сразу применяется на главной странице для всех посетителей."
        >
          <input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            maxLength={140}
            placeholder="Оставьте пустым, чтобы показывать только чистую карту"
          />
        </Field>

        <div className="ad-quick-timers" style={{ marginTop: 0 }}>
          <small>Быстрые варианты:</small>
          {presets.map((p) => (
            <button
              type="button"
              key={p || "empty"}
              className={value === p ? "active" : ""}
              onClick={() => setValue(p)}
            >
              {p || "Без надписи (только карта)"}
            </button>
          ))}
        </div>

        <div>
          <Button type="submit" busy={busy}>
            Сохранить оформление шапки
          </Button>
        </div>
      </form>
    </div>
  );
}
