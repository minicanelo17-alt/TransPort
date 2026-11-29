"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BusFront,
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  BarChart3,
  ClipboardList,
  Heart,
  Headphones,
  Search,
  ShieldCheck,
  UserRound,
  X,
} from "lucide-react";
import {
  INITIAL_TRIP,
  type AdBanner,
  type Carrier,
  type Trip,
  type Workspace,
} from "@/lib/types";
import {
  errorText,
  getData,
  perform,
  setSandboxRole,
  type View,
} from "@/lib/client";
import SearchHero from "./SearchHero";
import Catalog from "./Catalog";
import { AdRotatorWindow } from "./AdShowcase";
import { BroadcastModal } from "./BroadcastCenter";
import CarrierDialog from "./CarrierDialog";
import Orders from "./Orders";
import { AccountDialog, SupportDialog } from "./AccountSupport";
import { AdminArea, PartnerArea, type AdminData } from "./PartnerArea";
import PreviewRoleDock from "./PreviewRoleDock";
import SecurityCenter from "./SecurityCenter";
import { Brand } from "./ui";
const navItems = [
  { v: "search" as View, label: "Поиск транспорта", icon: Search },
  { v: "orders" as View, label: "Чаты и заявки", icon: ClipboardList },
  { v: "favorites" as View, label: "Избранное", icon: Heart },
];
const validView = (s: string | null): View =>
  s && ["search", "orders", "favorites", "carrier", "security"].includes(s)
    ? (s as View)
    : "search";

function safePushHistory(url: string, replace = false) {
  try {
    if (replace) window.history.replaceState({}, "", url);
    else window.history.pushState({}, "", url);
  } catch {
    // Ignore SecurityError inside sandboxed srcdoc preview iframes
  }
}

export default function Marketplace({
  catalog,
  available,
  initialAds = [],
  initialHeroTagline = "",
  initialPreviewSandbox = false,
  sandboxCarrierWorkspace = null,
  sandboxAdminData = null,
}: {
  catalog: Carrier[];
  available: Carrier[];
  initialAds?: AdBanner[];
  initialHeroTagline?: string;
  initialPreviewSandbox?: boolean;
  sandboxCarrierWorkspace?: Workspace | null;
  sandboxAdminData?: AdminData | null;
}) {
  const [view, setView] = useState<View>("search"),
    [previewMode, setPreviewMode] = useState<"customer" | "carrier" | "admin">(
      "customer",
    ),
    [all, setAll] = useState(catalog),
    [results, setResults] = useState(available),
    [trip, setTrip] = useState<Trip>(INITIAL_TRIP),
    [state, setState] = useState<Workspace | null>(null),
    [carrierDemoState, setCarrierDemoState] = useState<Workspace | null>(
      sandboxCarrierWorkspace,
    );
  const [searching, setSearching] = useState(false),
    [dialog, setDialog] = useState<"account" | "support" | null>(null),
    [selected, setSelected] = useState<Carrier | null>(null),
    [broadcastTrip, setBroadcastTrip] = useState<Trip | null>(null),
    [autoOpenOrderId, setAutoOpenOrderId] = useState<number | null>(null),
    [toast, setToast] = useState<{ message: string; error: boolean } | null>(
      null,
    );
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const favoritesBusy = useRef(new Set<number>());
  const initialized = useRef(false);
  const notify = useCallback((message: string, error = false) => {
    setToast({ message, error });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), error ? 7500 : 4200);
  }, []);
  const refresh = useCallback(async () => {
    const s = await getData<Workspace>();
    if (s.account.role === "carrier" || s.fleet.length > 0) {
      setCarrierDemoState(s);
    }
    setState(s);
  }, []);
  const refreshAll = useCallback(async () => {
    await refresh();
    const a = await getData<{ carriers: Carrier[] }>("catalog");
    setAll(a.carriers);
    const r = await perform<{ carriers: Carrier[] }>("search", trip);
    setResults(r.carriers);
  }, [refresh, trip]);
  const navigate = useCallback((v: View) => {
    setView(v);
    setSelected(null);
    setDialog(null);
    if (v !== "admin") {
      safePushHistory(v === "search" ? "/" : `/?view=${v}`);
    }
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);
  useEffect(() => {
    const onPop = () => {
      setView(validView(new URLSearchParams(location.search).get("view")));
      setDialog(null);
      setSelected(null);
    };
    window.addEventListener("popstate", onPop);
    if (!initialized.current) {
      initialized.current = true;
      const params = new URLSearchParams(location.search);
      const invitation =
        new URLSearchParams(location.hash.slice(1)).get("invite") ||
        params.get("invite");
      if (invitation) safePushHistory("/?view=carrier", true);
      setView(validView(params.get("view")));
      (async () => {
        try {
          await refresh();
          if (invitation) {
            await perform("claim", { token: invitation });
            await refresh();
            safePushHistory("/?view=carrier", true);
            notify("Заявка доступна для согласования");
          }
          if (params.get("payment")) {
            await perform("syncPayment", { id: params.get("payment") });
            await refresh();
            safePushHistory("/?view=orders", true);
          }
        } catch (e) {
          notify(errorText(e), true);
        }
      })();
    }
    return () => window.removeEventListener("popstate", onPop);
  }, [refresh, notify]);

  // Live online presence heartbeat for owner analytics
  useEffect(() => {
    const ping = () => {
      perform("pingPresence", { view }).catch(() => {});
    };
    const id = setInterval(ping, 30000);
    if (initialized.current && state?.account.id) {
      ping();
    }
    return () => clearInterval(id);
  }, [view, state?.account.id]);
  const favorite = async (id: number) => {
    if (favoritesBusy.current.has(id)) return;
    favoritesBusy.current.add(id);
    try {
      const s = state || (await getData<Workspace>());
      const saved = !s.favorites.includes(id);
      await perform("favorite", { carrierId: id, saved });
      setState((prev) => {
        const p = prev || s;
        return {
          ...p,
          favorites: saved
            ? [...new Set([...p.favorites, id])]
            : p.favorites.filter((f) => f !== id),
        };
      });
      notify(
        saved
          ? "Перевозчик добавлен в избранное"
          : "Перевозчик удалён из избранного",
      );
    } catch (e) {
      notify(errorText(e), true);
    } finally {
      favoritesBusy.current.delete(id);
    }
  };
  const search = async (t: Trip) => {
    setSearching(true);
    try {
      const r = await perform<{ carriers: Carrier[] }>("search", t);
      setTrip(t);
      setResults(r.carriers);
      notify(
        r.carriers.length
          ? `Поиск завершён. Доступно перевозчиков: ${r.carriers.length}`
          : "По этому запросу перевозчики не найдены",
      );
    } catch (e) {
      notify(errorText(e), true);
    } finally {
      setSearching(false);
    }
  };
  const nav = (mobile = false) => (
    <nav
      aria-label={mobile ? "Мобильная навигация" : "Главная навигация"}
      className={mobile ? "bottom-nav" : "main-nav"}
    >
      {navItems.map(({ v, label, icon: Icon }) => (
        <button
          key={v}
          className={view === v ? "active" : ""}
          aria-current={view === v ? "page" : undefined}
          onClick={() => navigate(v)}
        >
          <Icon size={16} />
          <span>{mobile && v === "search" ? "Поиск" : label}</span>
          {v === "orders" && !!state?.bookings.length && (
            <small>{state.bookings.length}</small>
          )}
          {v === "favorites" && !!state?.favorites.length && (
            <small>{state.favorites.length}</small>
          )}
        </button>
      ))}
      {mobile && (
        <button
          className={view === "carrier" ? "active" : ""}
          onClick={() => {
            if (initialPreviewSandbox) {
              setSandboxRole("carrier");
              setPreviewMode("carrier");
            }
            navigate("carrier");
          }}
        >
          <BusFront size={16} />
          <span>Партнёрам</span>
        </button>
      )}
    </nav>
  );
  return (
    <div className="site-shell">
      <PreviewRoleDock
        visible={Boolean(initialPreviewSandbox || state?.previewOwnerReady)}
        activeMode={
          view === "admin"
            ? "admin"
            : view === "carrier"
              ? "carrier"
              : previewMode === "admin"
                ? "admin"
                : "customer"
        }
        onSelectCustomer={() => {
          setPreviewMode("customer");
          navigate("search");
          void refresh();
        }}
        onSelectCarrier={() => {
          setPreviewMode("carrier");
          navigate("carrier");
          void refresh();
        }}
        onSelectAdmin={() => {
          setPreviewMode("admin");
          navigate("admin");
          void refresh();
        }}
      />
      <header className="site-header">
        <div className="container header-inner">
          <button
            className="brand-button"
            aria-label="TransPort — на главную"
            onClick={() => navigate("search")}
          >
            <Brand />
          </button>
          {nav()}
          <div className="header-actions">
            <button
              className={`tp-security-link ${view === "security" ? "active" : ""}`}
              title="Центр безопасности"
              aria-label="Центр безопасности"
              onClick={() => navigate("security")}
            >
              <ShieldCheck size={15} />
              <span>Защита данных</span>
            </button>
            <button
              className={`partner-link ${view === "carrier" ? "active" : ""}`}
              onClick={() => {
                if (initialPreviewSandbox) {
                  setSandboxRole("carrier");
                  setPreviewMode("carrier");
                }
                navigate("carrier");
              }}
            >
              <ShieldCheck size={15} />
              <span>Перевозчикам</span>
              <ArrowUpRight size={14} />
            </button>
            {(initialPreviewSandbox || state?.account.role === "admin") && (
              <button
                type="button"
                onClick={() => {
                  if (initialPreviewSandbox) {
                    setSandboxRole("admin");
                    setPreviewMode("admin");
                  }
                  navigate("admin");
                }}
                className={`tp-security-link owner-top-link ${view === "admin" ? "active" : ""}`}
                title="Панель управления владельца площадки"
              >
                <BarChart3 size={15} />
                <span>Панель владельца</span>
              </button>
            )}
            <span className="header-divider" />
            <button
              className="profile-button"
              title="Личный кабинет"
              aria-label="Личный кабинет"
              onClick={() => setDialog("account")}
            >
              {state && state.account.role !== "guest" ? (
                <span className="profile-initial">
                  {state.account.name.slice(0, 1)}
                </span>
              ) : (
                <UserRound size={18} />
              )}
              <ChevronDown size={12} />
            </button>
          </div>
        </div>
      </header>
      <main className={`container main-content view-${view}`}>
        {view === "search" ? (
          <>
            <SearchHero
              trip={trip}
              heroTagline={
                state?.billing
                  ? state.billing.heroTagline
                  : initialHeroTagline
              }
              busy={searching}
              onSearch={search}
              onOpenBroadcast={(t) => {
                setTrip(t);
                setBroadcastTrip(t);
              }}
            />
            <AdRotatorWindow
              ads={state?.ads?.length ? state.ads : initialAds}
              isAdmin={
                previewMode === "admin" || state?.account.role === "admin"
              }
              onNavigate={navigate}
            />
            <Catalog
              key={`${trip.origin}-${trip.destination}-${trip.date}-${trip.passengers}`}
              carriers={results}
              trip={trip}
              favorites={state?.favorites || []}
              onFavorite={favorite}
              onOpen={setSelected}
              onOpenBroadcast={() => setBroadcastTrip(trip)}
              onSearchPage={() => navigate("search")}
              busy={searching}
            />
          </>
        ) : view === "favorites" ? (
          <>
            <div className="page-intro">
              <span className="eyebrow dark-eyebrow">
                <span className="tiny-dot" />
                ЛИЧНЫЙ СПИСОК
              </span>
              <h1>Избранное</h1>
              <p>Перевозчики, которых вы сохранили для будущих поездок.</p>
            </div>
            <Catalog
              carriers={all.filter((c) => state?.favorites.includes(c.id))}
              favoriteMode
              trip={trip}
              favorites={state?.favorites || []}
              onFavorite={favorite}
              onOpen={setSelected}
              onSearchPage={() => navigate("search")}
            />
          </>
        ) : view === "security" ? (
          <SecurityCenter
            account={state?.account || null}
            refreshAccount={refresh}
            notify={notify}
            login={() => setDialog("account")}
            support={() => setDialog("support")}
          />
        ) : view === "orders" ? (
          <Orders
            rows={state?.bookings || []}
            broadcasts={state?.broadcasts || []}
            initialOrderId={autoOpenOrderId}
            onClearInitialOrder={() => setAutoOpenOrderId(null)}
            onRefresh={refresh}
            notify={notify}
            toSearch={() => navigate("search")}
          />
        ) : view === "carrier" ? (
          <PartnerArea
            state={
              initialPreviewSandbox
                ? carrierDemoState || sandboxCarrierWorkspace || state
                : state
            }
            refresh={refreshAll}
            notify={notify}
            login={() => setDialog("account")}
            toSearch={() => navigate("search")}
          />
        ) : (
          <AdminArea
            state={state}
            initialData={sandboxAdminData}
            forceOpen={Boolean(initialPreviewSandbox)}
            refresh={refreshAll}
            notify={notify}
            toSearch={() => navigate("search")}
          />
        )}
      </main>
      <footer className="site-footer">
        <div className="container footer-inner">
          <div>
            <button className="brand-button" onClick={() => navigate("search")}>
              <Brand />
            </button>
            <p>Платформа заказных перевозок по России</p>
          </div>
          <div className="footer-links">
            <button onClick={() => navigate("security")}>
              <ShieldCheck size={15} />
              Безопасность и данные
            </button>
            <button onClick={() => setDialog("support")}>
              <Headphones size={15} />
              Помощь и поддержка
            </button>
          </div>
        </div>
        <div className="container footer-base">
          <span>© 2026 TransPort (TP) · Агрегатор заказных перевозок</span>
          <button onClick={() => navigate("carrier")}>
            Размещение перевозчиков · 4 990 ₽/мес
          </button>
        </div>
      </footer>
      {nav(true)}
      {selected && (
        <CarrierDialog
          c={selected}
          trip={trip}
          account={state?.account || null}
          saved={state?.favorites.includes(selected.id) || false}
          onSave={() => favorite(selected.id)}
          onClose={() => setSelected(null)}
          onBooked={async (id) => {
            await refresh();
            setAutoOpenOrderId(id);
            navigate("orders");
            notify(
              `Чат с перевозчиком по сделке № TP-${String(id).padStart(4, "0")} открыт`,
            );
          }}
        />
      )}{" "}
      {broadcastTrip && (
        <BroadcastModal
          trip={broadcastTrip}
          account={state?.account || null}
          onClose={() => setBroadcastTrip(null)}
          onCreated={async (id) => {
            setBroadcastTrip(null);
            await refresh();
            navigate("orders");
            notify(
              `Заявка № ТЗ-${String(id).padStart(4, "0")} отправлена всем перевозчикам!`,
            );
          }}
        />
      )}{" "}
      {dialog === "account" && (
        <AccountDialog
          state={state}
          onClose={() => setDialog(null)}
          refresh={refresh}
          navigate={navigate}
          notify={notify}
        />
      )}{" "}
      {dialog === "support" && (
        <SupportDialog
          onClose={() => setDialog(null)}
          email={state?.account.email}
        />
      )}{" "}
      {toast && (
        <div
          className={`toast ${toast.error ? "error" : ""}`}
          role={toast.error ? "alert" : "status"}
        >
          {toast.error ? <CircleAlert size={18} /> : <CircleCheck size={18} />}
          <span>{toast.message}</span>
          <button
            aria-label="Закрыть уведомление"
            onClick={() => setToast(null)}
          >
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
