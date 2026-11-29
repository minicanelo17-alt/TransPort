"use client";
import {
  AdminAdsManager,
  OwnerHeaderCustomizationCard,
} from "./AdShowcase";
import { CarrierTenderBoard } from "./BroadcastCenter";
import PublicLaunchPanel from "./PublicLaunchPanel";
import {
  OwnerAccountingCenter,
  OwnerAnalyticsDashboard,
} from "./OwnerAnalyticsDocs";
import { Availability } from "./TripExtras";
import {
  AdminBillingPanel,
  CarrierSubscriptionsList,
  SubscriptionModal,
} from "./SubscriptionBilling";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  BusFront,
  Check,
  ClipboardList,
  CreditCard,
  Download,
  FileSpreadsheet,
  ImagePlus,
  Landmark,
  LockKeyhole,
  Mail,
  Megaphone,
  Pencil,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import {
  ALL_CHILDREN_EQUIPMENT_KEYS,
  CHILDREN_EQUIPMENT,
} from "@/lib/children-opgd";
import {
  AMENITIES,
  KINDS,
  SUBSCRIPTION_PRICE,
  money,
  plural,
  type AccountingDoc,
  type AdBanner,
  type BillingRequisites,
  type Carrier,
  type CarrierSubscription,
  type Booking,
  type PlatformAnalytics,
  type Workspace,
} from "@/lib/types";
import {
  errorText,
  getData,
  perform,
  readCsv,
  uploadPhotoFile,
  type Notify,
} from "@/lib/client";
import { Button, EmptyState, Field, Honeypot, Modal, Notice } from "./ui";
import Orders from "./Orders";

function isCarrierSubActive(c: Carrier) {
  if (c.subscriptionStatus !== "active") return false;
  if (!c.subscriptionUntil) return true;
  return new Date(c.subscriptionUntil).getTime() > Date.now();
}

function CarrierProfileModal({
  state,
  editing,
  onClose,
  refresh,
  onOpenPay,
  notify,
}: {
  state: Workspace | null;
  editing: Carrier | null;
  onClose: () => void;
  refresh: () => Promise<void>;
  onOpenPay: () => void;
  notify: Notify;
}) {
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [photos, setPhotos] = useState<string[]>(
    editing
      ? editing.gallery && editing.gallery.length
        ? editing.gallery
        : [editing.image]
      : [],
  );
  const [childrenAllowed, setChildrenAllowed] = useState<boolean>(
    editing ? Boolean(editing.childrenAllowed) : false,
  );
  const [gaiSupport, setGaiSupport] = useState<boolean>(
    editing ? Boolean(editing.gaiNotificationSupport) : true,
  );
  const guest = !state || state.account.role === "guest";

  async function handleFiles(files: FileList | null) {
    if (!files || !files.length) return;
    setUploading(true);
    setError("");
    try {
      const next = [...photos];
      for (const file of Array.from(files).slice(0, 5 - next.length)) {
        const uploadedUrl = await uploadPhotoFile(file);
        next.push(uploadedUrl);
      }
      setPhotos(next);
      notify("Фотография проверена, очищена от метаданных и загружена");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setUploading(false);
    }
  }

  return (
    <Modal
      title={
        editing
          ? "Редактировать карточку компании"
          : state?.fleet.length
            ? "Добавить транспорт в автопарк"
            : "Регистрация перевозчика в TransPort"
      }
      subtitle="Загрузите фотографии автобусов, укажите размер автопарка, лицензию и контакты компании."
      onClose={() => !busy && !uploading && onClose()}
      wide
    >
      <form
        className="stack-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          const f = new FormData(e.currentTarget);
          const entries = Object.fromEntries(f.entries());
          const manualUrl = String(entries.image_url || "").trim();
          const allPhotos = [
            ...photos,
            ...(manualUrl ? [manualUrl] : []),
          ].filter(Boolean);
          try {
            if (editing) {
              await perform("updateCarrier", {
                ...entries,
                carrierId: editing.id,
                image: allPhotos[0] || editing.image,
                gallery: allPhotos,
                amenities: f.getAll("amenities"),
                childrenAllowed,
                gaiNotificationSupport: childrenAllowed && gaiSupport,
                childrenEquipment: f.getAll("childrenEquipment"),
              });
              await refresh();
              notify("Информация о компании и транспорте обновлена");
              onClose();
            } else {
              const res = await perform<{ needsSubscription?: boolean }>(
                "registerCarrier",
                {
                  ...entries,
                  image: allPhotos[0] || "",
                  gallery: allPhotos,
                  amenities: f.getAll("amenities"),
                  childrenAllowed,
                  gaiNotificationSupport: childrenAllowed && gaiSupport,
                  childrenEquipment: f.getAll("childrenEquipment"),
                },
              );
              await refresh();
              onClose();
              if (res.needsSubscription) {
                notify(
                  "Анкета сохранена! Оплатите подписку 4 990 ₽/мес для публикации в каталоге.",
                );
                onOpenPay();
              } else {
                notify("Транспорт добавлен и опубликован в каталоге!");
              }
            }
          } catch (err) {
            setError(errorText(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Honeypot />
        <h3 className="form-section-title">
          <Building2 size={17} />О компании и реквизитах
        </h3>
        <div className="form-grid">
          <Field label="Название компании / ИП">
            <input
              name="company"
              defaultValue={editing?.name || ""}
              placeholder="ООО «СеверАвтобус»"
              required
              maxLength={100}
            />
          </Field>
          <Field label="ИНН организации или ИП">
            <input
              name="inn"
              required
              defaultValue={editing?.inn || ""}
              inputMode="numeric"
              pattern="[0-9]{10}([0-9]{2})?"
              maxLength={12}
              placeholder="10 или 12 цифр"
            />
          </Field>
          <Field label="ОГРН / ОГРНИП (необязательно)">
            <input
              name="ogrn"
              defaultValue={editing?.ogrn || ""}
              inputMode="numeric"
              maxLength={15}
              placeholder="13 или 15 цифр"
            />
          </Field>
          <Field label="Лицензия Минтранса / Ространснадзора">
            <input
              name="licenseNumber"
              defaultValue={editing?.licenseNumber || ""}
              maxLength={80}
              placeholder="Например, АК-78-001425"
            />
          </Field>
          <Field
            label="Количество автобусов / машин в парке"
            hint="Общий размер вашего автопарка"
          >
            <input
              type="number"
              name="fleetSize"
              min="1"
              max="5000"
              required
              defaultValue={editing?.fleetSize || 5}
            />
          </Field>
          <Field label="Стаж работы на рынке, лет">
            <input
              type="number"
              name="experienceYears"
              min="0"
              max="80"
              required
              defaultValue={editing?.experienceYears ?? 7}
            />
          </Field>
          {!editing && (
            <Field label="Контактное лицо">
              <input
                name="contactName"
                required
                defaultValue={guest ? "" : state?.account.name}
                placeholder="Имя и фамилия руководителя / диспетчера"
              />
            </Field>
          )}
          <Field label="Телефон диспетчерской (для клиентов)">
            <input
              name="phone"
              type="tel"
              required
              defaultValue={editing?.phone || ""}
              placeholder="+7 (999) 000-00-00"
            />
          </Field>
          <Field label="Email для заявок">
            <input
              type="email"
              name="email"
              required
              defaultValue={editing?.email || state?.account.email || ""}
              placeholder="dispatch@company.ru"
            />
          </Field>
          <Field label="Сайт или Telegram (@username)">
            <input
              name="website"
              defaultValue={editing?.website || ""}
              placeholder="https://... или @company_bus"
            />
          </Field>
          {guest && !editing && (
            <Field
              label="Пароль для входа в кабинет перевозчика"
              hint="Минимум 12 символов"
              full
            >
              <input
                type="password"
                name="password"
                required
                minLength={12}
                maxLength={200}
                autoComplete="new-password"
                placeholder="Надёжный пароль от 12 символов"
              />
            </Field>
          )}
        </div>

        <h3 className="form-section-title">
          <ImagePlus size={17} />
          Фотографии транспорта (до 5 фото)
        </h3>
        <div className="photo-uploader-block">
          {photos.length > 0 && (
            <div className="uploaded-photos-grid">
              {photos.map((src, idx) => (
                <div className="uploaded-photo-item" key={src + idx}>
                  <img src={src} alt={`Фото ${idx + 1}`} />
                  {idx === 0 ? (
                    <span className="cover-pill">Главное фото</span>
                  ) : (
                    <button
                      type="button"
                      className="make-cover-btn"
                      onClick={() =>
                        setPhotos([src, ...photos.filter((_, i) => i !== idx)])
                      }
                    >
                      Сделать главным
                    </button>
                  )}
                  <button
                    type="button"
                    className="remove-photo-btn"
                    aria-label="Удалить фото"
                    onClick={() =>
                      setPhotos(photos.filter((_, i) => i !== idx))
                    }
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
          {photos.length < 5 && (
            <label className="upload-zone compact-upload-zone">
              <ImagePlus size={22} />
              <strong>
                {uploading
                  ? "Проверяем и загружаем фото…"
                  : "Загрузить фото автобуса с компьютера или телефона"}
              </strong>
              <span>JPG, PNG или WebP до 2,5 МБ · автоматическая очистка метаданных</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                disabled={uploading}
                onChange={(e) => handleFiles(e.target.files)}
              />
            </label>
          )}
          <Field
            label="Или прямая HTTPS-ссылка на фото (необязательно)"
            full
          >
            <input type="url" name="image_url" placeholder="https://…" />
          </Field>
        </div>

        <h3 className="form-section-title">
          <BusFront size={17} />
          Транспорт, города и условия
        </h3>
        <div className="form-grid">
          <Field label="Тип транспорта">
            <select name="kind" defaultValue={editing?.kind || "bus"}>
              {Object.entries(KINDS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Марка и модель флагманского автобуса">
            <input
              name="model"
              required
              defaultValue={editing?.model || ""}
              placeholder="Например, Yutong ZK6122 / Mercedes Sprinter"
            />
          </Field>
          <Field label="Пассажирских мест в салоне">
            <input
              type="number"
              name="seats"
              min="1"
              max="100"
              required
              defaultValue={editing?.seats || 51}
            />
          </Field>
          <Field label="Год выпуска">
            <input
              type="number"
              name="year"
              min="1995"
              max="2030"
              required
              defaultValue={editing?.year || 2023}
            />
          </Field>
          <Field label="Стоимость заказа от, ₽">
            <input
              type="number"
              name="price"
              min="100"
              max="5000000"
              required
              defaultValue={editing?.price || 35000}
            />
          </Field>
          <Field label="Условия расчёта с заказчиками">
            <input
              name="paymentTerms"
              defaultValue={
                editing?.paymentTerms ||
                "Безналичный расчёт (с НДС / без НДС), СБП, ЭДО"
              }
              maxLength={240}
            />
          </Field>
          <Field
            label="Прямая ссылка вашего банка / СБП на оплату (необязательно)"
            hint="Будет подставляться в карточку оплаты в чате с заказчиком"
          >
            <input
              type="url"
              name="directPaymentUrl"
              defaultValue={editing?.directPaymentUrl || ""}
              placeholder="https://pay.tbank.ru/... или ссылка СБП"
            />
          </Field>
          <Field
            label="Реквизиты вашей компании для прямой оплаты от клиентов"
            hint="Р/с ООО/ИП или номер СБП — заказчик сможет скопировать их в чате в 1 клик"
          >
            <input
              name="paymentRequisites"
              defaultValue={editing?.paymentRequisites || ""}
              maxLength={450}
              placeholder="ООО «...», ИНН ..., Р/с ..., Банк ... / СБП +7..."
            />
          </Field>
          <Field
            label="Города и регионы выезда"
            hint="Через запятую. Заказчики найдут вас по маршрутам между этими городами."
            full
          >
            <input
              name="cities"
              required
              defaultValue={
                editing?.cities.join(", ") ||
                "Санкт-Петербург, Ярославль, Москва, Великий Новгород"
              }
            />
          </Field>
          <Field
            label="Подробная информация о перевозчике и автопарке"
            full
          >
            <textarea
              name="about"
              rows={3}
              maxLength={2500}
              defaultValue={editing?.about || ""}
              placeholder="Расскажите о моделях автобусов в вашем парке, опыте водителей, детских и корпоративных перевозках, наличии лицензий и страхования."
            />
          </Field>
        </div>

        <div className="registration-amenities">
          {Object.entries(AMENITIES).map(([v, l]) => (
            <label className="check-row" key={v}>
              <input
                type="checkbox"
                name="amenities"
                value={v}
                defaultChecked={
                  editing
                    ? editing.amenities.includes(v)
                    : ["climate", "luggage", "glonass", "safety"].includes(v)
                }
              />
              {l}
            </label>
          ))}
        </div>

        <div className="carrier-opgd-reg-box">
          <label className="check-row opgd-master-check">
            <input
              type="checkbox"
              checked={childrenAllowed}
              onChange={(e) => setChildrenAllowed(e.target.checked)}
            />
            <span>
              <b>
                Выполняем организованные перевозки групп детей (ОПГД по
                Постановлению Правительства РФ № 1527)
              </b>
            </span>
          </label>
          <p className="opgd-reg-sub">
            Школьные экскурсии, выезды детских секций, лагерей и классов (группы
            от 8 детей). Ваша карточка получит специальную отметку «Дети · ГАИ».
          </p>

          {childrenAllowed && (
            <div className="carrier-opgd-expanded">
              <label className="check-row opgd-gai-support-check">
                <input
                  type="checkbox"
                  checked={gaiSupport}
                  onChange={(e) => setGaiSupport(e.target.checked)}
                />
                <span>
                  <b>
                    Подаём уведомление / заявку в Госавтоинспекцию (ГИБДД) под
                    ключ за заказчика
                  </b>{" "}
                  (за 24 ч по городу / за 48 ч межгород)
                </span>
              </label>

              <small className="opgd-eq-heading">
                Подтвердите наличие знаков, проблескового маячка и допуска
                водителей:
              </small>
              <div className="opgd-eq-checks">
                {Object.entries(CHILDREN_EQUIPMENT).map(([eqKey, eqLabel]) => (
                  <label className="check-row" key={eqKey}>
                    <input
                      type="checkbox"
                      name="childrenEquipment"
                      value={eqKey}
                      defaultChecked={
                        editing?.childrenEquipment?.length
                          ? editing.childrenEquipment.includes(eqKey)
                          : ALL_CHILDREN_EQUIPMENT_KEYS.includes(eqKey)
                      }
                    />
                    <span>{eqLabel}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        {!editing && (
          <label className="consent">
            <input type="checkbox" required />
            <span>
              Подтверждаю достоверность реквизитов и согласен на размещение
              информации о компании в базе TransPort по подписке.
            </span>
          </label>
        )}

        {error && <Notice error>{error}</Notice>}
        <Button type="submit" busy={busy} disabled={uploading}>
          {editing
            ? "Сохранить изменения"
            : "Сохранить и перейти к подписке"}
          <ArrowRight size={16} />
        </Button>
      </form>
    </Modal>
  );
}

export function PartnerArea({
  state,
  refresh,
  notify,
  login,
  toSearch,
}: {
  state: Workspace | null;
  refresh: () => Promise<void>;
  notify: Notify;
  login: () => void;
  toSearch: () => void;
}) {
  const [profileModal, setProfileModal] = useState<
    "create" | Carrier | null
  >(null);
  const [subModal, setSubModal] = useState(false);
  const [showLandingPreview, setShowLandingPreview] = useState(false);
  const [tab, setTab] = useState<
    "fleet" | "tenders" | "subscription" | "orders"
  >("fleet");

  const hasCabinet =
    !showLandingPreview &&
    !!state &&
    (state.fleet.length > 0 ||
      state.incoming.length > 0 ||
      state.account.role === "carrier");

  const tariffPrice =
    state?.billing?.subscriptionPrice || SUBSCRIPTION_PRICE;

  const activeCarrier = state?.fleet.find((c) => isCarrierSubActive(c));
  const subUntilText = activeCarrier?.subscriptionUntil
    ? new Date(activeCarrier.subscriptionUntil).toLocaleDateString("ru-RU", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : null;

  return (
    <>
      {hasCabinet ? (
        <>
          <div className="page-intro intro-with-action">
            <div>
              <span className="eyebrow dark-eyebrow">
                <span className="tiny-dot" />
                КАБИНЕТ ПАРТНЁРА · TP
              </span>
              <h1>Кабинет перевозчика</h1>
              <p>
                Управляйте анкетой компании, фотографиями автобусов, подпиской и
                входящими заявками.
              </p>
            </div>
            <div className="partner-header-buttons">
              {state?.previewOwnerReady && (
                <Button
                  secondary
                  onClick={() => setShowLandingPreview(true)}
                >
                  Витрина до регистрации
                </Button>
              )}
              <Button secondary onClick={() => setSubModal(true)}>
                <CreditCard size={16} />
                Подписка · {money(tariffPrice)}/мес
              </Button>
              <Button onClick={() => setProfileModal("create")}>
                <Plus size={16} />
                Добавить транспорт
              </Button>
            </div>
          </div>

          <div
            className={`subscription-status-banner ${activeCarrier ? "is-active" : "is-unpaid"}`}
          >
            <div>
              <strong>
                {activeCarrier
                  ? `Подписка активна${subUntilText ? ` до ${subUntilText}` : ""} · Ваша компания размещена в базе заказчиков`
                  : `Подписка не активирована · Тариф размещения ${money(tariffPrice)} / месяц`}
              </strong>
              <p>
                {activeCarrier
                  ? "Заказчики видят ваш автопарк, фотографии, прямые контакты и могут отправлять заявки без комиссии."
                  : "Оплатите ежемесячную подписку картой, по СБП или по счёту для ООО/ИП, чтобы опубликовать карточку компании в поиске."}
              </p>
            </div>
            <Button onClick={() => setSubModal(true)}>
              {activeCarrier
                ? "Продлить подписку"
                : `Оплатить ${money(tariffPrice)}`}
              <ArrowRight size={15} />
            </Button>
          </div>

          <div className="tabs partner-tabs">
            <button
              className={tab === "fleet" ? "active" : ""}
              onClick={() => setTab("fleet")}
            >
              <BusFront size={16} />
              Мой автопарк и профиль <small>{state?.fleet.length}</small>
            </button>
            <button
              className={tab === "subscription" ? "active" : ""}
              onClick={() => setTab("subscription")}
            >
              <CreditCard size={16} />
              Подписка и счета <small>{state?.subscriptions.length || 0}</small>
            </button>
            <button
              className={tab === "tenders" ? "active" : ""}
              onClick={() => setTab("tenders")}
            >
              <Megaphone size={16} />
              Биржа заказов (Тендеры){" "}
              <small>{state?.openBroadcasts?.length || 0}</small>
            </button>
            <button
              className={tab === "orders" ? "active" : ""}
              onClick={() => setTab("orders")}
            >
              <ClipboardList size={16} />
              Входящие чаты <small>{state?.incoming.length}</small>
            </button>
          </div>

          {tab === "tenders" ? (
            <CarrierTenderBoard
              openBroadcasts={state?.openBroadcasts || []}
              fleet={state?.fleet || []}
              onRefresh={refresh}
              notify={notify}
            />
          ) : tab === "orders" ? (
            <Orders
              rows={state?.incoming || []}
              provider
              compact
              toSearch={toSearch}
              onRefresh={refresh}
              notify={notify}
            />
          ) : tab === "subscription" && state?.billing ? (
            <CarrierSubscriptionsList
              subscriptions={state.subscriptions}
              accountingDocs={state.accountingDocs || []}
              billing={state.billing}
              onOpenPay={() => setSubModal(true)}
              onRefresh={refresh}
              notify={notify}
            />
          ) : (
            <div className="fleet-list">
              {state?.fleet.map((c) => {
                const live = c.status === "active" && isCarrierSubActive(c);
                return (
                  <div className="fleet-card" key={c.id}>
                    <img src={c.image} alt={c.model} />
                    <div>
                      <span
                        className={`status ${live ? "status-paid" : c.status === "rejected" ? "status-cancelled" : "status-pending"}`}
                      >
                        <i />
                        {live
                          ? "Опубликован в каталоге"
                          : c.status === "rejected"
                            ? "Скрыт модератором"
                            : "Ожидает оплаты подписки"}
                      </span>
                      <h3>{c.name}</h3>
                      <p>
                        {c.model} · {c.seats} мест · {c.year} г. · Автопарк:{" "}
                        <b>
                          {c.fleetSize || 1}{" "}
                          {plural(c.fleetSize || 1, [
                            "автобус",
                            "автобуса",
                            "автобусов",
                          ])}
                        </b>
                      </p>
                      <strong>от {money(c.price)}</strong>
                      {c.childrenAllowed && (
                        <p className="fleet-children-line">
                          ✓ Допуск к перевозке детей (ОПГД по ПП № 1527)
                          {c.gaiNotificationSupport
                            ? " · Подача уведомления в ГАИ под ключ"
                            : ""}
                        </p>
                      )}
                      <p>{c.cities.join(" · ")}</p>
                    </div>
                    <div className="fleet-card-buttons">
                      <Button
                        secondary
                        onClick={() => setProfileModal(c)}
                      >
                        <Pencil size={14} />
                        Редактировать
                      </Button>
                      <Availability c={c} refresh={refresh} notify={notify} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <>
          <section className="partner-hero">
            <div>
              <div className="eyebrow hero-eyebrow">
                <span />
                TP · ПОДПИСКА ДЛЯ ПЕРЕВОЗЧИКОВ
              </div>
              <h1>
                Ваш автопарк в базе TransPort.
                <br />
                Прямые заказы без комиссий.
              </h1>
              <p>
                Разместите компанию, фотографии автобусов и прямые контакты за
                фиксированную подписку <b>{money(tariffPrice)} / мес</b>. Все
                деньги за рейсы вы получаете напрямую от заказчиков.
              </p>
              <div className="partner-actions">
                <button
                  className="btn btn-lime"
                  onClick={() => setProfileModal("create")}
                >
                  Разместить компанию · {money(tariffPrice)}/мес
                  <ArrowUpRight size={16} />
                </button>
                {state?.previewOwnerReady && (
                  <button
                    type="button"
                    className="btn btn-secondary demo-carrier-preview-btn"
                    onClick={async () => {
                      try {
                        await perform("sandboxSwitchRole", { role: "carrier" });
                        await refresh();
                        notify(
                          "Открыт пример кабинета зарегистрированного перевозчика!",
                        );
                      } catch (e) {
                        notify(errorText(e), true);
                      }
                    }}
                  >
                    <Sparkles size={15} />
                    Демо: посмотреть кабинет после регистрации
                  </button>
                )}
                <button className="white-link" onClick={login}>
                  Войти в кабинет перевозчика
                </button>
              </div>
            </div>
            <img
              src="/images/white-coach.jpg"
              alt="Туристический автобус на маршруте"
            />
          </section>

          <div className="partner-pricing-showcase">
            <div className="pricing-highlight-card">
              <span className="eyebrow dark-eyebrow">
                <Sparkles size={13} />
                ЕДИНЫЙ ТАРИФ ПАРТНЁРА
              </span>
              <div className="pricing-big-row">
                <strong>{money(tariffPrice)}</strong>
                <span>/ месяц за компанию</span>
              </div>
              <ul className="pricing-perks">
                <li>
                  <Check size={15} />
                  Загрузка фотографий автобусов, лицензии, стажа и описания
                  компании
                </li>
                <li>
                  <Check size={15} />
                  Указание общего количества автобусов и направлений работы
                </li>
                <li>
                  <Check size={15} />
                  Открытый телефон, email и сайт/Telegram для прямых обращений
                </li>
                <li>
                  <Check size={15} />
                  <b>0% комиссии с заказов</b> — прямые расчёты с пассажирами и
                  юрлицами
                </li>
                <li>
                  <Check size={15} />
                  Оплата бизнес-картой, через СБП или по счёту для ООО / ИП
                </li>
              </ul>
              <Button onClick={() => setProfileModal("create")}>
                Заполнить анкету компании
                <ArrowRight size={16} />
              </Button>
            </div>

            <div className="benefit-grid partner-steps-column">
              {[
                [
                  <BusFront key="b" />,
                  "01",
                  "Загрузите данные и фото автопарка",
                  "Укажите количество автобусов, вместимость, города выезда, реквизиты и реальные снимки техники.",
                ],
                [
                  <CreditCard key="c" />,
                  "02",
                  `Оплатите подписку ${money(tariffPrice)}/мес`,
                  "Оплата онлайн или безналичным переводом по счёту. Карточка сразу публикуется в каталоге.",
                ],
                [
                  <ShieldCheck key="s" />,
                  "03",
                  "Принимайте прямые заказы",
                  "Пассажиры и организации звонят вам напрямую или оставляют онлайн-заявки в защищённом кабинете.",
                ],
              ].map(([icon, n, title, desc]) => (
                <article className="benefit-card" key={String(n)}>
                  <div>
                    {icon}
                    <small>{n}</small>
                  </div>
                  <h3>{title}</h3>
                  <p>{desc}</p>
                </article>
              ))}
            </div>
          </div>
        </>
      )}

      {profileModal && (
        <CarrierProfileModal
          state={state}
          editing={profileModal === "create" ? null : profileModal}
          onClose={() => setProfileModal(null)}
          refresh={refresh}
          onOpenPay={() => setSubModal(true)}
          notify={notify}
        />
      )}

      {subModal && state?.billing && (
        <SubscriptionModal
          billing={state.billing}
          primaryCarrier={state.fleet[0]}
          onClose={() => setSubModal(false)}
          onSuccess={refresh}
          notify={notify}
        />
      )}
    </>
  );
}

export type AdminData = {
  fleet: Carrier[];
  orders: Booking[];
  tickets: { id: number; email: string; message: string; createdAt: string }[];
  subscriptions: CarrierSubscription[];
  accountingDocs: AccountingDoc[];
  ads: AdBanner[];
  analytics: PlatformAnalytics;
  billing: BillingRequisites;
};

function ImportPanel({
  allowed,
  onImport,
  notify,
}: {
  allowed: boolean;
  onImport: () => Promise<void>;
  notify: Notify;
}) {
  const [rows, setRows] = useState<Record<string, string>[]>([]),
    [name, setName] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <div className="content-panel import-panel">
      <div className="panel-title">
        <div className="panel-icon">
          <FileSpreadsheet size={22} />
        </div>
        <div>
          <h3>Импорт стартовой базы перевозчиков</h3>
          <p>Загрузите свою базу из CSV-файла в кодировке UTF-8.</p>
        </div>
      </div>
      <a
        className="text-link template-link"
        href="/templates/carriers.csv"
        download
      >
        <Download size={15} />
        Скачать шаблон CSV
      </a>
      <label className="upload-zone">
        <Upload size={24} />
        <strong>{name || "Выберите файл с перевозчиками"}</strong>
        <span>CSV · до 200 строк и 1 МБ</span>
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            setError("");
            setRows([]);
            setName(f?.name || "");
            if (!f) return;
            try {
              if (f.size > 1024 * 1024)
                throw new Error("Размер файла не должен превышать 1 МБ.");
              setRows(readCsv(await f.text()));
            } catch (e) {
              setError(errorText(e));
            }
          }}
        />
      </label>
      {rows.length > 0 && (
        <>
          <h4>Предварительный просмотр · {rows.length}</h4>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Компания</th>
                  <th>Транспорт</th>
                  <th>Места</th>
                  <th>Цена от</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 5).map((r, i) => (
                  <tr key={i}>
                    <td>{r.company}</td>
                    <td>{r.model}</td>
                    <td>{r.seats}</td>
                    <td>{money(Number(r.price))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!allowed && (
            <Notice>
              Предпросмотр доступен без входа. Для публикации в каталоге войдите
              с ключом владельца.
            </Notice>
          )}
          <Button
            disabled={!allowed}
            busy={busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                const r = await perform<{ count: number; skipped: number }>(
                  "adminImport",
                  { rows },
                );
                notify(
                  `Добавлено: ${r.count}. Пропущено дубликатов: ${r.skipped}.`,
                );
                setRows([]);
                setName("");
                await onImport();
              } catch (e) {
                setError(errorText(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            <Upload size={15} />
            Опубликовать в каталоге
          </Button>
        </>
      )}
      {error && <Notice error>{error}</Notice>}
      <p className="help-text">
        Типы транспорта: bus — автобус, minibus — микроавтобус, van — минивэн.
        Города указываются через запятую. Совпадающие записи не дублируются.
      </p>
    </div>
  );
}

export function AdminArea({
  state,
  initialData = null,
  forceOpen = false,
  refresh,
  notify,
  toSearch,
}: {
  state: Workspace | null;
  initialData?: AdminData | null;
  forceOpen?: boolean;
  refresh: () => Promise<void>;
  notify: Notify;
  toSearch: () => void;
}) {
  const allowed = forceOpen || state?.account.role === "admin";
  const [data, setData] = useState<AdminData | null>(initialData),
    [tab, setTab] = useState("analytics"),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);

  const reload = async () => {
    if (allowed) {
      const fresh = await getData<AdminData>("admin");
      setData(fresh);
    }
  };
  useEffect(() => {
    if (!allowed) return;
    getData<AdminData>("admin")
      .then(setData)
      .catch(() => {});
    const poll = setInterval(() => {
      getData<AdminData>("admin")
        .then(setData)
        .catch(() => {});
    }, 15000);
    return () => clearInterval(poll);
  }, [allowed]);

  const paidRevenue = (data?.subscriptions || [])
    .filter((s) => s.status === "paid" || s.status === "demo_paid")
    .reduce((acc, s) => acc + s.amount, 0);

  return (
    <>
      <div className="page-intro">
        <span className="eyebrow dark-eyebrow">
          <span className="tiny-dot" />
          ЛИЧНЫЙ КАБИНЕТ ВЛАДЕЛЬЦА · TRANSPORT (TP)
        </span>
        <h1>Управление площадкой, аналитика и бухгалтерия</h1>
        <p>
          Онлайн-мониторинг посетителей, аналитика клиентов и подписок, счета и
          закрывающие акты для бухгалтерии перевозчиков, ротация рекламы.
        </p>
      </div>
      {!allowed ? (
        <div className="admin-entry-grid">
          <div className="content-panel">
            <span className="panel-icon">
              <LockKeyhole size={24} />
            </span>
            <h3>Вход в кабинет владельца</h3>
            <p>
              Откройте панель аналитики, бухгалтерии, закрывающих актов и
              управления рекламными слотами.
            </p>
            {state?.previewOwnerReady && (
              <div className="owner-demo-entry-box">
                <strong>Режим предпросмотра площадки</strong>
                <p>
                  Нажмите кнопку ниже, чтобы сразу открыть ваш полный кабинет
                  администратора без ввода ключа. На боевом домене вход будет
                  доступен только по вашему секретному ключу.
                </p>
                <Button
                  type="button"
                  busy={busy}
                  onClick={async () => {
                    setBusy(true);
                    setError("");
                    try {
                      await perform("ownerLogin", { previewDemo: true });
                      await refresh();
                      notify("Добро пожаловать в кабинет владельца TransPort!");
                    } catch (e) {
                      setError(errorText(e));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <Sparkles size={15} />
                  Войти в кабинет владельца (1 клик)
                  <ArrowRight size={15} />
                </Button>
              </div>
            )}
            <form
              className="stack-form"
              onSubmit={async (e) => {
                e.preventDefault();
                const key = new FormData(e.currentTarget).get("key");
                setBusy(true);
                setError("");
                try {
                  await perform("ownerLogin", { key });
                  await refresh();
                  notify("Кабинет владельца открыт (защищённый сеанс 30 мин)");
                } catch (e) {
                  setError(errorText(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Field label="Вход по секретному ключу (PLATFORM_ADMIN_KEY)">
                <input
                  type="password"
                  name="key"
                  required
                  placeholder="Секретный ключ владельца"
                  autoComplete="off"
                />
              </Field>
              <Button secondary={Boolean(state?.previewOwnerReady)} type="submit" busy={busy}>
                Открыть по ключу
                <ArrowRight size={15} />
              </Button>
            </form>
            {error && <Notice error>{error}</Notice>}
          </div>
          <ImportPanel allowed={false} onImport={reload} notify={notify} />
        </div>
      ) : (
        <>
          <div className="admin-stats admin-stats-four">
            <div>
              <ShieldCheck size={18} />
              <strong>{data?.analytics?.onlineNow ?? 1} онлайн</strong>
              <span>Прямо сейчас на сайте</span>
            </div>
            <div>
              <BusFront size={18} />
              <strong>
                {data?.fleet.filter((c) => c.status === "active").length ?? "—"}
              </strong>
              <span>Активных в каталоге</span>
            </div>
            <div>
              <Landmark size={18} />
              <strong>{data ? money(paidRevenue) : "—"}</strong>
              <span>Оплачено по счетам</span>
            </div>
            <div>
              <Megaphone size={18} />
              <strong>
                {data?.ads.filter((a) => a.active).length ?? "—"} слота
              </strong>
              <span>Активной рекламы</span>
            </div>
          </div>

          <div className="section-tabs">
            {[
              ["launch", "Публичная ссылка"],
              ["analytics", "Аналитика и Онлайн"],
              ["accounting", "Бухгалтерия и Акты"],
              ["ads", `Реклама и загрузка (${data?.ads.length ?? 0})`],
              ["header", "Шапка сайта"],
              ["billing", "Реквизиты р/с"],
              ["fleet", "Перевозчики"],
              ["import", "Импорт CSV"],
              ["orders", "Заявки и чаты"],
              ["support", "Поддержка"],
            ].map(([v, l]) => (
              <button
                className={tab === v ? "active" : ""}
                key={v}
                onClick={() => setTab(v)}
              >
                {l}
              </button>
            ))}
          </div>

          {error && <Notice error>{error}</Notice>}

          {tab === "launch" ? (
            <PublicLaunchPanel fleet={data?.fleet || []} notify={notify} />
          ) : tab === "analytics" && data?.analytics ? (
            <OwnerAnalyticsDashboard
              analytics={data.analytics}
              fleet={data.fleet}
              subscriptions={data.subscriptions}
              onOpenAccounting={() => setTab("accounting")}
            />
          ) : tab === "accounting" && data ? (
            <OwnerAccountingCenter
              fleet={data.fleet}
              subscriptions={data.subscriptions}
              accountingDocs={data.accountingDocs}
              subscriptionPrice={data.billing.subscriptionPrice}
              onRefresh={async () => {
                await reload();
                await refresh();
              }}
              notify={notify}
            />
          ) : tab === "ads" && data ? (
            <div className="stack-form">
              <OwnerHeaderCustomizationCard
                heroTagline={data.billing.heroTagline ?? ""}
                onSaved={async () => {
                  await reload();
                  await refresh();
                }}
                notify={notify}
              />
              <AdminAdsManager
                ads={data.ads}
                onRefresh={async () => {
                  await reload();
                  await refresh();
                }}
                notify={notify}
              />
            </div>
          ) : tab === "header" && data ? (
            <OwnerHeaderCustomizationCard
              heroTagline={data.billing.heroTagline ?? ""}
              onSaved={async () => {
                await reload();
                await refresh();
              }}
              notify={notify}
            />
          ) : tab === "billing" && data ? (
            <AdminBillingPanel
              billing={data.billing}
              subscriptions={data.subscriptions}
              onRefresh={async () => {
                await reload();
                await refresh();
              }}
              notify={notify}
            />
          ) : tab === "import" ? (
            <ImportPanel
              allowed
              onImport={async () => {
                await reload();
                await refresh();
              }}
              notify={notify}
            />
          ) : tab === "orders" ? (
            <Orders
              provider
              compact
              rows={data?.orders || []}
              onRefresh={async () => {
                await reload();
                await refresh();
              }}
              notify={notify}
              toSearch={toSearch}
            />
          ) : tab === "support" ? (
            data?.tickets.length ? (
              <div className="ticket-list">
                {data.tickets.map((t) => (
                  <SupportTicketRow key={t.id} ticket={t} />
                ))}
              </div>
            ) : (
              <EmptyState
                icon={<Mail size={30} />}
                heading="Обращений пока нет"
                text="Здесь появятся сообщения из формы поддержки."
              />
            )
          ) : (
            <div className="content-panel table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Компания и автопарк</th>
                    <th>Контакты / ИНН</th>
                    <th>Подписка</th>
                    <th>Управление</th>
                  </tr>
                </thead>
                <tbody>
                  {data?.fleet.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <b>{c.name}</b>
                        <small>
                          {c.model} · парк {c.fleetSize || 1} ед.
                          {c.demo ? " · демо" : ""}
                        </small>
                      </td>
                      <td>
                        {c.phone}
                        <small>
                          {c.email}
                          {c.inn ? ` · ИНН ${c.inn}` : ""}
                        </small>
                      </td>
                      <td>
                        {c.demo
                          ? "Демо-каталог"
                          : c.subscriptionUntil
                            ? `Активна до ${new Date(c.subscriptionUntil).toLocaleDateString("ru-RU")}`
                            : c.subscriptionStatus === "active"
                              ? "База площадки"
                              : "Не оплачена"}
                      </td>
                      <td>
                        <div className="table-inline-actions">
                          {!c.demo && (
                            <button
                              className="btn btn-secondary btn-small"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  await perform("adminGrantDays", {
                                    carrierId: c.id,
                                    days: 30,
                                  });
                                  await reload();
                                  await refresh();
                                  notify("Начислено +30 дней подписки");
                                } catch (e) {
                                  setError(errorText(e));
                                } finally {
                                  setBusy(false);
                                }
                              }}
                            >
                              +30 дн.
                            </button>
                          )}
                          <button
                            className="btn btn-secondary btn-small"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await perform("moderate", {
                                  carrierId: c.id,
                                  approve: c.status !== "active",
                                });
                                await reload();
                                await refresh();
                                notify("Статус компании обновлён");
                              } catch (e) {
                                setError(errorText(e));
                              } finally {
                                setBusy(false);
                              }
                            }}
                          >
                            {c.status === "active" ? "Скрыть" : "Одобрить ✓"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </>
  );
}

function SupportTicketRow({
  ticket,
}: {
  ticket: { id: number; createdAt: string };
}) {
  const [opened, setOpened] = useState<{
      email: string;
      message: string;
    } | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <article className="content-panel">
      <small>ОБРАЩЕНИЕ №{ticket.id}</small>
      <h3>Обращение в поддержку</h3>
      <p>{new Date(ticket.createdAt).toLocaleString("ru-RU")}</p>
      <button
        className="text-link"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            setOpened(
              await getData<{ email: string; message: string }>(
                "supportTicket",
                { id: String(ticket.id) },
              ),
            );
          } catch (e) {
            setError(errorText(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Открываем…" : "Открыть обращение"}
        <ArrowRight size={14} />
      </button>
      {error && <Notice error>{error}</Notice>}
      {opened && (
        <Modal
          title={`Обращение №${ticket.id}`}
          onClose={() => setOpened(null)}
        >
          <p className="security-caption">{opened.email}</p>
          <p className="availability-description">{opened.message}</p>
          <a
            className="btn btn-primary"
            href={`mailto:${opened.email}?subject=${encodeURIComponent(`Ответ на обращение №${ticket.id} · TransPort`)}`}
          >
            <Mail size={15} />
            Ответить по email
          </a>
        </Modal>
      )}
    </article>
  );
}
