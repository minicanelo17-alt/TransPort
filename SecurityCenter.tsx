"use client";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCheck,
  ChevronRight,
  CircleCheck,
  Clock3,
  Copy,
  Database,
  Download,
  Eye,
  FileLock2,
  Fingerprint,
  History,
  KeyRound,
  LockKeyhole,
  LogOut,
  Monitor,
  RefreshCw,
  Shield,
  ShieldCheck,
  Smartphone,
  UsersRound,
  WalletCards,
  X,
} from "lucide-react";
import type { Account, SecurityState, DeviceSession } from "@/lib/types";
import { errorText, getData, perform, type Notify } from "@/lib/client";
import { Button, Field, Modal, Notice } from "./ui";
type Tab = "account" | "devices" | "privacy" | "events";
type Setting = "enable" | "disable" | "password";
const stamp = (v: string) =>
  new Date(v).toLocaleString("ru-RU", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
const eventNames: Record<string, string> = {
  login: "Вход в аккаунт",
  logout: "Выход из аккаунта",
  account_updated: "Регистрация или обновление профиля",
  carrier_profile_updated: "Обновлена анкета и фото перевозчика",
  subscription_paid: "Подписка перевозчика оплачена",
  subscription_demo_activated: "Активирована тестовая подписка перевозчика",
  subscription_invoice_created: "Сформирован счёт на оплату подписки",
  invoice_payment_reported: "Отмечена оплата счёта перевозчиком",
  admin_confirmed_subscription: "Владелец подтвердил поступление на р/с",
  admin_subscription_adjusted: "Обновлён срок подписки администратором",
  billing_updated: "Обновлены реквизиты расчётного счёта",
  accounting_doc_uploaded: "Загружен бухгалтерский документ",
  admin_invoice_issued: "Владелец выставил счёт контрагенту",
  closing_act_issued: "Сформирован закрывающий Акт / УПД",
  ad_banner_saved: "Обновлён рекламный баннер и таймер",
  hero_tagline_updated: "Обновлена надпись в шапке сайта",
  mfa_enabled: "Двухэтапный вход включён",
  mfa_disabled: "Двухэтапный вход отключён",
  sessions_revoked: "Завершены другие сеансы",
  password_changed: "Пароль изменён",
  recovery_used: "Использован резервный код",
  owner_session: "Открыт кабинет владельца",
  document_opened: "Скачан документ поездки",
};
function SettingDialog({
  kind,
  mfa,
  changed,
  onClose,
  notify,
}: {
  kind: Setting;
  mfa: boolean;
  changed: () => Promise<void>;
  onClose: () => void;
  notify: Notify;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null),
    [codes, setCodes] = useState<string[] | null>(null);
  const title = codes
    ? "Сохраните резервные коды"
    : kind === "password"
      ? "Изменить пароль"
      : kind === "disable"
        ? "Отключить второй шаг"
        : setup
          ? "Подтвердите подключение"
          : "Двухэтапный вход";
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.currentTarget).entries());
    setBusy(true);
    setError("");
    try {
      if (kind === "enable" && !setup) {
        setSetup(
          await perform<{ secret: string; qr: string }>("mfaBegin", form),
        );
      } else if (kind === "enable") {
        const r = await perform<{ recovery: string[] }>("mfaConfirm", {
          code: form.code,
        });
        setSetup(null);
        setCodes(r.recovery);
        await changed();
      } else {
        if (kind === "password" && form.newPassword !== form.repeat)
          throw new Error("Новые пароли не совпадают.");
        await perform(
          kind === "password" ? "changePassword" : "mfaDisable",
          form,
        );
        await changed();
        notify(
          kind === "password"
            ? "Пароль изменён. Другие сеансы завершены."
            : "Двухэтапный вход отключён. Другие сеансы завершены.",
        );
        onClose();
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={title}
      onClose={() => !busy && onClose()}
      subtitle={
        codes
          ? "Они помогут войти, если телефон с приложением будет недоступен."
          : kind === "enable"
            ? "Пароль и одноразовый код из вашего приложения."
            : undefined
      }
    >
      {codes ? (
        <>
          <div className="security-success">
            <CircleCheck size={18} />
            Двухэтапный вход включён
          </div>
          <div className="recovery-grid">
            {codes.map((c) => (
              <code key={c}>{c}</code>
            ))}
          </div>
          <p className="security-caption">
            Каждый код действует один раз. Сохраните их отдельно от пароля:
            после закрытия окна посмотреть эти коды снова нельзя.
          </p>
          <div className="secure-dialog-actions">
            <Button
              secondary
              onClick={() => {
                const blob = new Blob(
                  [
                    `TransPort (TP) — резервные коды входа\nЛичные данные. Не пересылайте другим людям.\n\n${codes.join("\n")}\n`,
                  ],
                  { type: "text/plain;charset=utf-8" },
                );
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = "transport-recovery-codes.txt";
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              }}
            >
              <Download size={15} />
              Скачать коды
            </Button>
            <Button onClick={onClose}>
              Коды сохранены
              <Check size={15} />
            </Button>
          </div>
        </>
      ) : (
        <form
          className="stack-form"
          key={setup ? "confirm" : "settings"}
          onSubmit={submit}
        >
          {setup ? (
            <>
              <div className="qr-onboarding">
                <img
                  src={setup.qr}
                  alt="QR-код для подключения вашего приложения-аутентификатора"
                  width="172"
                  height="172"
                />
                <div>
                  <span className="security-kicker">ШАГ 2 ИЗ 2</span>
                  <h3>Добавьте TransPort</h3>
                  <p>
                    Отсканируйте код в приложении-аутентификаторе. QR-код создан
                    локально на сервере TransPort, без сторонних сервисов.
                  </p>
                </div>
              </div>
              <details className="manual-secret">
                <summary>Ввести ключ вручную</summary>
                <code>{setup.secret}</code>
              </details>
              <Field
                label="Код из приложения"
                hint="6 цифр. Настройка действительна 10 минут."
              >
                <input
                  autoComplete="one-time-code"
                  autoFocus
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  name="code"
                  required
                  placeholder="000000"
                  className="otp-input"
                />
              </Field>
            </>
          ) : (
            <>
              {kind === "enable" && (
                <div className="setup-intro">
                  <span className="security-icon">
                    <Smartphone size={22} />
                  </span>
                  <div>
                    <strong>Приложение-аутентификатор</strong>
                    <p>
                      Подойдёт Google Authenticator, Microsoft Authenticator или
                      другой клиент TOTP.
                    </p>
                  </div>
                </div>
              )}
              {kind === "disable" && (
                <Notice>
                  После отключения для входа будет достаточно пароля. Резервные
                  коды перестанут действовать.
                </Notice>
              )}
              <Field label="Текущий пароль">
                <input
                  name="currentPassword"
                  type="password"
                  autoComplete="current-password"
                  maxLength={200}
                  required
                />
              </Field>
              {kind === "password" && (
                <>
                  <Field
                    label="Новый пароль"
                    hint="От 12 до 200 символов. Лучше использовать уникальную длинную фразу."
                  >
                    <input
                      name="newPassword"
                      type="password"
                      autoComplete="new-password"
                      minLength={12}
                      maxLength={200}
                      required
                    />
                  </Field>
                  <Field label="Повторите новый пароль">
                    <input
                      name="repeat"
                      type="password"
                      autoComplete="new-password"
                      minLength={12}
                      maxLength={200}
                      required
                    />
                  </Field>
                </>
              )}
              {mfa && kind !== "enable" && (
                <Field label="Код приложения или резервный код">
                  <input
                    name="code"
                    autoComplete="one-time-code"
                    maxLength={40}
                    required
                    placeholder="Код подтверждения"
                  />
                </Field>
              )}
            </>
          )}
          {error && <Notice error>{error}</Notice>}
          <Button type="submit" busy={busy}>
            {kind === "enable"
              ? setup
                ? "Включить двухэтапный вход"
                : "Получить QR-код"
              : kind === "disable"
                ? "Подтвердить отключение"
                : "Сохранить пароль"}
            <ArrowRight size={15} />
          </Button>
          {kind !== "enable" && (
            <small className="security-caption">
              После изменения настроек все остальные устройства будут отключены.
            </small>
          )}
        </form>
      )}
    </Modal>
  );
}
function ShieldArt() {
  return (
    <svg
      className="security-art"
      viewBox="0 0 400 180"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <pattern
          id="secgrid"
          width="23"
          height="23"
          patternUnits="userSpaceOnUse"
        >
          <path d="M23 0H0v23" stroke="#d5ecb4" strokeOpacity=".12" />
        </pattern>
      </defs>
      <rect width="400" height="180" fill="url(#secgrid)" />
      <g transform="translate(191 -5) rotate(13)">
        <path
          d="M0 18 73-8l73 26v52c0 45-38 79-73 96C38 149 0 115 0 70Z"
          stroke="#98cda6"
          strokeOpacity=".2"
        />
        <path
          d="m13 27 60-22 60 22v43c0 36-32 66-60 81-28-15-60-45-60-81Z"
          stroke="#a5d4aa"
          strokeOpacity=".4"
        />
        <path
          d="m26 37 47-18 47 18v33c0 27-25 52-47 66-22-14-47-39-47-66Z"
          fill="#d5ef9d"
        />
        <path
          d="m40 47 33-13 33 13v24c0 20-19 39-33 49-14-10-33-29-33-49Z"
          stroke="#647f43"
          strokeWidth="1.5"
        />
        <path
          d="m56 74 12 12 24-27"
          stroke="#244832"
          strokeWidth="8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
      <path
        d="M10 144h98l28-29h40M310 134h28l23 23h39"
        stroke="#afd4a8"
        strokeDasharray="3 5"
        strokeOpacity=".55"
      />
      <circle cx="108" cy="144" r="3" fill="#b4cb94" />
    </svg>
  );
}
export default function SecurityCenter({
  account,
  login,
  support,
  refreshAccount,
  notify,
}: {
  account: Account | null;
  login: () => void;
  support: () => void;
  refreshAccount: () => Promise<void>;
  notify: Notify;
}) {
  const [tab, setTab] = useState<Tab>("account"),
    [state, setState] = useState<SecurityState | null>(null),
    [setting, setSetting] = useState<Setting | null>(null),
    [revoke, setRevoke] = useState<DeviceSession | "others" | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const reload = useCallback(async () => {
    setError("");
    try {
      setState(await getData<SecurityState>("security"));
    } catch (e) {
      setError(errorText(e));
    }
  }, []);
  useEffect(() => {
    if (account?.id) void reload();
  }, [
    account?.id,
    account?.hasPassword,
    account?.role,
    account?.mfaEnabled,
    tab,
    reload,
  ]);
  const changed = async () => {
    await refreshAccount();
    await reload();
  };
  const menu = [
    { key: "account" as Tab, icon: Fingerprint, label: "Защита аккаунта" },
    { key: "devices" as Tab, icon: Monitor, label: "Устройства и сеансы" },
    { key: "privacy" as Tab, icon: FileLock2, label: "Мои данные" },
    { key: "events" as Tab, icon: History, label: "История действий" },
  ];
  return (
    <section className="security-center">
      <div className="security-hero">
        <ShieldArt />
        <div className="security-hero-copy">
          <span className="security-eyebrow">
            <ShieldCheck size={13} />
            TRANSPACE SECURITY
          </span>
          <h1>Безопасность и данные</h1>
          <p>
            Контролируйте доступ к аккаунту и узнайте, как защищена ваша
            поездка.
          </p>
        </div>
      </div>
      <div className="security-layout">
        <aside className="security-side">
          <span className="security-kicker">ЦЕНТР БЕЗОПАСНОСТИ</span>
          <nav aria-label="Разделы безопасности">
            {menu.map(({ key, icon: Icon, label }) => (
              <button
                key={key}
                className={tab === key ? "selected" : ""}
                onClick={() => setTab(key)}
                aria-current={tab === key ? "page" : undefined}
              >
                <Icon size={17} />
                {label}
                <ChevronRight size={13} />
              </button>
            ))}
          </nav>
          <div className="security-side-note">
            <LockKeyhole size={16} />
            <p>
              Не передавайте пароли и одноразовые коды. Сотрудники TransPace их
              не запрашивают.
            </p>
          </div>
        </aside>
        <div className="security-main">
          {error && (
            <Notice error>
              {error}{" "}
              <button className="text-link" onClick={reload}>
                Повторить
              </button>
            </Notice>
          )}
          {tab === "account" ? (
            <>
              <div className="security-section-title">
                <span className="security-kicker">НАСТРОЙКИ ВХОДА</span>
                <h2>Защита аккаунта</h2>
              </div>
              {!state?.registered ? (
                <div className="security-login-card">
                  <div className="security-icon">
                    <Fingerprint size={25} />
                  </div>
                  <div>
                    <h3>
                      {account?.role === "admin"
                        ? "Временный сеанс владельца"
                        : "Личная защита начинается со входа"}
                    </h3>
                    <p>
                      {account?.role === "admin"
                        ? "Доступ владельца ограничен 30 минутами и не переносится на другие устройства."
                        : "Войдите в аккаунт, чтобы включить двухэтапный вход, менять пароль и управлять устройствами."}
                    </p>
                    {account?.role !== "admin" && (
                      <Button onClick={login}>
                        Войти в аккаунт
                        <ArrowRight size={15} />
                      </Button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="security-panel settings-panel">
                  <div className="setting-row">
                    <span className="security-icon">
                      <KeyRound size={22} />
                    </span>
                    <div>
                      <h3>Пароль</h3>
                      <p>Для входа в личный кабинет TransPace</p>
                    </div>
                    <Button secondary onClick={() => setSetting("password")}>
                      Изменить
                    </Button>
                  </div>
                  <div className="setting-row">
                    <span className="security-icon">
                      <Smartphone size={22} />
                    </span>
                    <div>
                      <h3>Двухэтапный вход</h3>
                      <p>
                        {state.mfaEnabled
                          ? `Включён · резервных кодов: ${state.remainingCodes}`
                          : "Добавьте подтверждение через приложение"}
                      </p>
                    </div>
                    <Button
                      secondary
                      onClick={() =>
                        setSetting(state.mfaEnabled ? "disable" : "enable")
                      }
                    >
                      {state.mfaEnabled ? "Отключить" : "Подключить"}
                    </Button>
                  </div>
                </div>
              )}
              <div className="security-section-title secondary">
                <span className="security-kicker">ЗАЩИТА НА ПЛОЩАДКЕ</span>
                <h2>Работает для каждой заявки</h2>
              </div>
              <div className="protection-grid">
                {[
                  {
                    icon: Database,
                    title: "Шифрование БД",
                    name: "AES-256-GCM",
                    desc: "Контакты клиентов, договоры, секреты 2FA и банковские реквизиты шифруются в БД.",
                  },
                  {
                    icon: FileLock2,
                    title: "Защита файлов и форм",
                    name: "Анти-спам и очистка фото",
                    desc: "Фото автопарков перекодируются без EXIF-данных, а формы защищены CSRF и антибот-фильтрами.",
                  },
                  {
                    icon: WalletCards,
                    title: "Подписки и платежи",
                    name: "Прямое зачисление",
                    desc: "Карточные платежи проходят на стороне ЮKassa, а безналичные счета — напрямую на р/с владельца.",
                  },
                ].map(({ icon: Icon, title, name, desc }) => (
                  <article className="protection-card" key={title}>
                    <Icon size={23} />
                    <span>{title}</span>
                    <h3>{name}</h3>
                    <p>{desc}</p>
                  </article>
                ))}
              </div>
              <button
                className="security-more"
                onClick={() => setTab("privacy")}
              >
                <ShieldCheck size={15} />
                Подробнее об обработке данных
                <ArrowRight size={14} />
              </button>
            </>
          ) : tab === "devices" ? (
            <>
              <div className="security-section-title">
                <span className="security-kicker">КОНТРОЛЬ ДОСТУПА</span>
                <h2>
                  Устройства и сеансы{" "}
                  <small>{state?.devices.length || 0}</small>
                </h2>
                <p>
                  Здесь перечислены действующие сеансы вашего аккаунта.
                  Завершите незнакомый сеанс, чтобы отозвать доступ.
                </p>
              </div>
              <div className="security-panel device-panel">
                {(state?.devices || []).map((d) => (
                  <div className="device-row" key={d.id}>
                    <span className="security-icon">
                      {/Android|iOS/.test(d.device) ? (
                        <Smartphone size={22} />
                      ) : (
                        <Monitor size={22} />
                      )}
                    </span>
                    <div>
                      <h3>
                        {d.device} {d.current && <small>Этот сеанс</small>}
                      </h3>
                      <p>Активность: {stamp(d.lastSeenAt)}</p>
                      <span>Вход: {stamp(d.createdAt)}</span>
                    </div>
                    {!d.current && (
                      <button
                        className="device-revoke"
                        onClick={() => setRevoke(d)}
                        aria-label={`Завершить сеанс ${d.device}`}
                      >
                        <LogOut size={15} />
                        Завершить
                      </button>
                    )}
                  </div>
                ))}
                {!state && (
                  <p className="security-caption">Загрузка сеансов…</p>
                )}
              </div>
              {state?.registered && state.devices.some((d) => !d.current) && (
                <Button
                  secondary
                  className="security-revoke-all"
                  onClick={() => setRevoke("others")}
                >
                  <LogOut size={15} />
                  Завершить остальные сеансы
                </Button>
              )}
              <Notice>
                Мы показываем только семейство браузера и устройства. IP-адреса
                не выводятся в этом разделе.
              </Notice>
            </>
          ) : tab === "privacy" ? (
            <>
              <div className="security-section-title">
                <span className="security-kicker">ПРОЗРАЧНОСТЬ</span>
                <h2>Как используются мои данные</h2>
                <p>
                  Личные данные пассажира не публикуются в каталоге
                  перевозчиков.
                </p>
              </div>
              <div className="security-panel privacy-list">
                {[
                  [
                    "Контакты и маршрут",
                    "Имя, телефон, email, адрес подачи, города маршрута, организация и комментарий нужны для согласования поездки. Эти поля шифруются при записи в PostgreSQL.",
                  ],
                  [
                    "Кабинет и документы",
                    "Договоры хранятся в зашифрованном виде. Перед скачиванием сервер проверяет связь пользователя с заявкой. Диспетчер получает доступ только к переданной ему поездке.",
                  ],
                  [
                    "Уведомления и оплата",
                    "В письме диспетчеру нет телефона или email пассажира. Одноразовая ссылка действует 24 часа. Банковские карты площадка не хранит.",
                  ],
                  [
                    "Что не является закрытым",
                    "Карточки компаний, опубликованные ими контакты и отзывы видны в каталоге. Дата, статус и стоимость заявки остаются служебными полями базы; в интерфейсе они доступны только уполномоченным пользователям.",
                  ],
                  [
                    "Сеансы и журнал",
                    "Для входа используется необходимый HttpOnly-cookie. Срок действия обычного сеанса — до 30 дней. Журнал хранит тип действия и время, без паролей и кодов; события старше 90 дней не показываются и очищаются при обслуживании.",
                  ],
                ].map(([t, d], i) => (
                  <div key={t}>
                    <span className="privacy-number">0{i + 1}</span>
                    <section>
                      <h3>{t}</h3>
                      <p>{d}</p>
                    </section>
                  </div>
                ))}
              </div>
              <div className="privacy-help">
                <div>
                  <h3>Вопрос об обработке данных?</h3>
                  <p>
                    Запросите уточнение, исправление или удаление данных через
                    поддержку.
                  </p>
                </div>
                <Button secondary onClick={support}>
                  Обратиться
                  <ArrowUpRight size={14} />
                </Button>
              </div>
            </>
          ) : (
            <>
              <div className="security-section-title">
                <span className="security-kicker">ЖУРНАЛ БЕЗОПАСНОСТИ</span>
                <h2>Последние действия</h2>
                <p>
                  Входы в аккаунт, изменения защиты и скачивания документов. До
                  20 последних событий за 90 дней.
                </p>
              </div>
              <div className="security-panel">
                {state?.events.length ? (
                  state.events.map((e) => (
                    <div className="event-row" key={e.id}>
                      <span className="event-icon">
                        <ShieldCheck size={15} />
                      </span>
                      <strong>
                        {eventNames[e.event] ||
                          "Обновлены настройки безопасности"}
                      </strong>
                      <time dateTime={e.at}>{stamp(e.at)}</time>
                    </div>
                  ))
                ) : (
                  <div className="security-no-events">
                    <History size={28} />
                    <h3>Пока нет событий</h3>
                    <p>
                      История появится после входа или первого действия с
                      документами.
                    </p>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
      {setting && (
        <SettingDialog
          kind={setting}
          mfa={state?.mfaEnabled || false}
          changed={changed}
          onClose={() => setSetting(null)}
          notify={notify}
        />
      )}{" "}
      {revoke && (
        <Modal
          title="Завершить сеанс?"
          onClose={() => !busy && setRevoke(null)}
        >
          <p className="security-caption">
            {revoke === "others"
              ? "На всех других устройствах потребуется повторный вход."
              : `На устройстве «${revoke.device}» потребуется повторный вход.`}{" "}
            Текущий сеанс останется активным.
          </p>
          <div className="secure-dialog-actions">
            <Button secondary onClick={() => setRevoke(null)}>
              Отмена
            </Button>
            <Button
              busy={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await perform("revokeSessions", {
                    sessionId: revoke === "others" ? "others" : revoke.id,
                  });
                  setRevoke(null);
                  await reload();
                  notify("Доступ отозван");
                } catch (e) {
                  notify(errorText(e), true);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Завершить
            </Button>
          </div>
        </Modal>
      )}
    </section>
  );
}
