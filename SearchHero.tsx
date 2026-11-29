"use client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeftRight,
  Baby,
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Headphones,
  Leaf,
  LoaderCircle,
  MapPin,
  Megaphone,
  Minus,
  Navigation,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  UsersRound,
  Zap,
} from "lucide-react";
import { HERO_CITY_MAP_DATA_URI } from "@/lib/hero-map-bg";
import {
  CITIES,
  CITY_LANDMARKS,
  POPULAR_ADDRESS_OPTIONS,
  QUICK_ROUTES,
  dateText,
  parseAddressEndpoint,
  resolveCityName,
  type Trip,
} from "@/lib/types";
import RouteMap from "./RouteMap";

const dateKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function Calendar({
  date,
  onChange,
}: {
  date: string;
  onChange: (v: string) => void;
}) {
  const [month, setMonth] = useState(() => new Date(date + "T12:00:00"));
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7;
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const today = dateKey(new Date());
  return (
    <div className="popover calendar-popover">
      <div className="calendar-title">
        <button
          type="button"
          aria-label="Предыдущий месяц"
          className="icon-button"
          onClick={() =>
            setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))
          }
        >
          <ChevronLeft size={17} />
        </button>
        <b>
          {month
            .toLocaleDateString("ru-RU", { month: "long", year: "numeric" })
            .replace(" г.", "")}
        </b>
        <button
          type="button"
          aria-label="Следующий месяц"
          className="icon-button"
          onClick={() =>
            setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))
          }
        >
          <ChevronRight size={17} />
        </button>
      </div>
      <div className="calendar-grid">
        {["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((d) => (
          <small key={d}>{d}</small>
        ))}
        {Array.from({ length: offset }, (_, i) => (
          <span key={"b" + i} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const key = dateKey(
            new Date(month.getFullYear(), month.getMonth(), i + 1),
          );
          return (
            <button
              type="button"
              key={key}
              disabled={key < today}
              aria-label={dateText(key, true)}
              aria-pressed={date === key}
              className={date === key ? "selected" : ""}
              onClick={() => onChange(key)}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      <div className="calendar-caption">
        <CalendarDays size={13} />
        Дата отправления по местному времени
      </div>
    </div>
  );
}

function buildSuggestions(rawInput: string, typing: boolean) {
  const parsed = parseAddressEndpoint(rawInput);
  const q = rawInput.trim().toLowerCase().replaceAll("ё", "е");

  // Build address suggestions for the currently recognized city
  const activeCity = CITIES.includes(parsed.city) ? parsed.city : null;
  const cityLandmarks = activeCity
    ? (CITY_LANDMARKS[activeCity] || [
        "ж/д вокзал",
        "центральная площадь",
        "аэропорт",
      ]).map((lm) => `${activeCity}, ${lm}`)
    : [];

  if (!typing || !q) {
    return {
      cities: CITIES.slice(0, 6),
      addresses: cityLandmarks.length
        ? cityLandmarks.slice(0, 4)
        : POPULAR_ADDRESS_OPTIONS.slice(0, 4),
    };
  }

  const matchedCities = CITIES.filter((c) => {
    const cl = c.toLowerCase().replaceAll("ё", "е");
    return (
      cl.includes(q) ||
      cl === parsed.city.toLowerCase().replaceAll("ё", "е")
    );
  }).slice(0, 5);

  const allAddrPool = [
    ...cityLandmarks,
    ...Object.entries(CITY_LANDMARKS).flatMap(([city, list]) =>
      list.map((item) => `${city}, ${item}`),
    ),
  ];
  const uniquePool = [...new Set(allAddrPool)];
  const matchedAddresses = uniquePool
    .filter((item) => {
      const il = item.toLowerCase().replaceAll("ё", "е");
      return (
        il.includes(q) ||
        (parsed.address &&
          il.includes(parsed.address.toLowerCase().replaceAll("ё", "е"))) ||
        (activeCity && !parsed.address && item.startsWith(activeCity + ","))
      );
    })
    .slice(0, 5);

  return { cities: matchedCities, addresses: matchedAddresses };
}

export default function SearchHero({
  trip,
  heroTagline,
  busy,
  onSearch,
  onOpenBroadcast,
}: {
  trip: Trip;
  heroTagline?: string;
  busy: boolean;
  onSearch: (t: Trip) => Promise<void>;
  onOpenBroadcast: (t: Trip) => void;
}) {
  const [draft, setDraft] = useState<Trip>(trip);
  const [open, setOpen] = useState<string | null>(null);
  const root = useRef<HTMLFormElement>(null);
  const originInputRef = useRef<HTMLInputElement>(null);
  const destInputRef = useRef<HTMLInputElement>(null);
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    setDraft(trip);
  }, [
    trip.origin,
    trip.destination,
    trip.date,
    trip.passengers,
    trip.withChildren,
  ]);

  useEffect(() => {
    const out = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(null);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
    };
    document.addEventListener("pointerdown", out);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", out);
      document.removeEventListener("keydown", esc);
    };
  }, []);

  const commitTrip = (next: Trip) => {
    const origin = resolveCityName(next.origin);
    const destination = resolveCityName(next.destination);
    const normalized = { ...next, origin, destination };
    setDraft(normalized);
    if (
      origin &&
      destination &&
      origin.trim().toLowerCase() !== destination.trim().toLowerCase()
    ) {
      void onSearch(normalized);
    }
  };

  const liveOrigin = resolveCityName(draft.origin) || trip.origin;
  const liveDestination =
    resolveCityName(draft.destination) || trip.destination;

  const cityField = (key: "origin" | "destination", label: string) => {
    const { cities, addresses } = buildSuggestions(draft[key], typing);
    const parsedCurrent = parseAddressEndpoint(draft[key]);
    const inputRef = key === "origin" ? originInputRef : destInputRef;

    return (
      <div className={`search-field city-field ${key}`}>
        <div className="search-field-icon">
          {key === "origin" ? <CircleDot size={20} /> : <MapPin size={21} />}
        </div>
        <label>
          <span>{label} (город, улица / адрес)</span>
          <input
            ref={inputRef}
            value={draft[key]}
            aria-label={label}
            required
            maxLength={180}
            autoComplete="off"
            onFocus={() => {
              setOpen(key);
              setTyping(false);
            }}
            onChange={(e) => {
              setDraft({ ...draft, [key]: e.target.value });
              setTyping(true);
              setOpen(key);
            }}
            onBlur={() => {
              const resolved = resolveCityName(draft[key]);
              if (resolved && resolved !== draft[key]) {
                setDraft((prev) => ({ ...prev, [key]: resolved }));
              }
            }}
            placeholder="Например: СПб, площадь Восстания"
          />
        </label>
        {open === key && (
          <div className="popover city-list address-popover">
            {parsedCurrent.city && !parsedCurrent.address && (
              <button
                type="button"
                className="specify-street-btn"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  const withComma = `${parsedCurrent.city}, `;
                  setDraft({ ...draft, [key]: withComma });
                  setTyping(true);
                  requestAnimationFrame(() => {
                    inputRef.current?.focus();
                    const len = withComma.length;
                    inputRef.current?.setSelectionRange(len, len);
                  });
                }}
              >
                <Navigation size={14} />
                <span>
                  Указать точный адрес в г. <b>{parsedCurrent.city}</b>…
                </span>
              </button>
            )}

            {addresses.length > 0 && (
              <>
                <small>Адреса, вокзалы и точки подачи</small>
                {addresses.map((addr) => (
                  <button
                    type="button"
                    key={addr}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      const next = { ...draft, [key]: addr };
                      setOpen(null);
                      setTyping(false);
                      commitTrip(next);
                    }}
                  >
                    <Navigation size={14} />
                    <span>{addr}</span>
                    {resolveCityName(draft[key]) === addr && (
                      <Check size={14} />
                    )}
                  </button>
                ))}
              </>
            )}

            {cities.length > 0 && (
              <>
                <small>Города</small>
                {cities.map((c) => (
                  <button
                    type="button"
                    key={c}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      const next = { ...draft, [key]: c };
                      setOpen(null);
                      setTyping(false);
                      commitTrip(next);
                    }}
                  >
                    <Building2 size={14} />
                    <span>{c}</span>
                    {resolveCityName(draft[key]) === c && <Check size={14} />}
                  </button>
                ))}
              </>
            )}

            <div className="address-hint-foot">
              Можно вписать любой город, улицу, дом или ориентир вручную.
            </div>
          </div>
        )}
        {key === "origin" && (
          <button
            type="button"
            className="swap-button"
            title="Поменять адреса местами"
            aria-label="Поменять адреса местами"
            onClick={() => {
              const swapped = {
                ...draft,
                origin: draft.destination,
                destination: draft.origin,
              };
              setOpen(null);
              commitTrip(swapped);
            }}
          >
            <ArrowLeftRight size={14} />
          </button>
        )}
      </div>
    );
  };

  const cleanTagline = (heroTagline ?? "").trim();

  return (
    <>
      <div className="emerald-double-canvas-wrap">
        {/* Нижнее широкое размытое полотно мегаполиса на всю ширину экрана */}
        <div className="emerald-blurred-underlay" aria-hidden="true">
          <img src={HERO_CITY_MAP_DATA_URI} alt="" />
        </div>

        {/* Верхнее чёткое стеклянное полотно мегаполиса в тонкой рамке */}
        <section className="search-hero emerald-map-hero">
          <div className="hero-map-stage">
            <RouteMap origin={liveOrigin} destination={liveDestination} />
            {cleanTagline && (
              <div className="hero-floating-tagline">
                <b>TP · TRANSPORT</b>
                <i />
                <span>{cleanTagline}</span>
              </div>
            )}
          </div>
        <div className="emerald-search-dock">
          <form
            ref={root}
            className="trip-search"
        onSubmit={async (e) => {
          e.preventDefault();
          setOpen(null);
          const origin = resolveCityName(draft.origin);
          const destination = resolveCityName(draft.destination);
          const next = { ...draft, origin, destination };
          setDraft(next);
          await onSearch(next);
        }}
      >
        <div className="search-fields">
          {cityField("origin", "Откуда")}
          {cityField("destination", "Куда")}
          <div className="search-field date-field">
            <button
              type="button"
              className="field-trigger"
              aria-expanded={open === "date"}
              onClick={() => setOpen(open === "date" ? null : "date")}
            >
              <CalendarDays size={20} />
              <span>
                <small>Дата поездки</small>
                <b>
                  {dateText(draft.date)},{" "}
                  <span className="weekday">
                    {new Date(draft.date + "T12:00:00").toLocaleDateString(
                      "ru-RU",
                      { weekday: "short" },
                    )}
                  </span>
                </b>
              </span>
              <ChevronDown size={12} />
            </button>
            {open === "date" && (
              <Calendar
                date={draft.date}
                onChange={(date) => {
                  const next = { ...draft, date };
                  setOpen(null);
                  commitTrip(next);
                }}
              />
            )}
          </div>
          <div className="search-field passengers-field">
            <button
              type="button"
              className="field-trigger"
              aria-expanded={open === "passengers"}
              onClick={() =>
                setOpen(open === "passengers" ? null : "passengers")
              }
            >
              {draft.withChildren ? (
                <Baby size={20} className="children-active-icon" />
              ) : (
                <UsersRound size={20} />
              )}
              <span>
                <small>
                  {draft.withChildren ? "Группа с детьми (ОПГД)" : "Пассажиры"}
                </small>
                <b>
                  {draft.passengers}{" "}
                  {draft.withChildren ? "детей · ГАИ" : "человек"}
                </b>
              </span>
              <ChevronDown size={12} />
            </button>
            {open === "passengers" && (
              <div className="popover passengers-popover opgd-passengers-popover">
                <strong>Количество пассажиров</strong>
                <p>Укажите общее число мест в автобусе</p>
                <div className="stepper">
                  <button
                    type="button"
                    className="icon-button"
                    aria-label="Меньше пассажиров"
                    disabled={draft.passengers <= 1}
                    onClick={() =>
                      setDraft({ ...draft, passengers: draft.passengers - 1 })
                    }
                  >
                    <Minus size={16} />
                  </button>
                  <input
                    type="number"
                    aria-label="Количество пассажиров"
                    min="1"
                    max="100"
                    value={draft.passengers}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        passengers: Math.min(
                          100,
                          Math.max(1, Number(e.target.value)),
                        ),
                      })
                    }
                  />
                  <button
                    type="button"
                    className="icon-button"
                    aria-label="Больше пассажиров"
                    disabled={draft.passengers >= 100}
                    onClick={() =>
                      setDraft({ ...draft, passengers: draft.passengers + 1 })
                    }
                  />
                </div>
                <label className="children-trip-popover-toggle">
                  <input
                    type="checkbox"
                    checked={Boolean(draft.withChildren)}
                    onChange={(e) =>
                      setDraft({ ...draft, withChildren: e.target.checked })
                    }
                  />
                  <div>
                    <b>Рейс с детьми (ОПГД)</b>
                    <small>
                      Знаки «Перевозка детей», маячок 360° и уведомление ГАИ
                    </small>
                  </div>
                </label>
                <button
                  type="button"
                  className="btn btn-primary full-width"
                  onClick={() => {
                    setOpen(null);
                    commitTrip(draft);
                  }}
                >
                  Применить
                </button>
              </div>
            )}
          </div>
        </div>
        <button className="search-cta" disabled={busy} type="submit">
          {busy ? (
            <LoaderCircle size={19} className="spin" />
          ) : (
            <Search size={19} />
          )}
          <span>{busy ? "Ищем…" : "Найти"}</span>
        </button>
      </form>

      <div className="quick-routes-bar">
        <button
          type="button"
          aria-pressed={Boolean(draft.withChildren)}
          className={`quick-route-chip children-hero-toggle ${draft.withChildren ? "active" : ""}`}
          onClick={() =>
            commitTrip({ ...draft, withChildren: !draft.withChildren })
          }
        >
          <Baby size={13} />
          {draft.withChildren
            ? "Рейс с детьми (ОПГД / ГАИ) ✓"
            : "Рейс с детьми"}
        </button>
        <span className="quick-routes-label">
          <Sparkles size={12} />
          Примеры:
        </span>
        {QUICK_ROUTES.map(([orig, dest, label]) => {
          const active = liveOrigin === orig && liveDestination === dest;
          return (
            <button
              type="button"
              key={label}
              className={`quick-route-chip ${active ? "active" : ""}`}
              onClick={() =>
                commitTrip({ ...draft, origin: orig, destination: dest })
              }
            >
              {label}
            </button>
          );
        })}
        <button
          type="button"
          className="quick-route-chip broadcast-hero-chip"
          onClick={() =>
            onOpenBroadcast({
              ...draft,
              origin: liveOrigin,
              destination: liveDestination,
            })
          }
        >
          <Megaphone size={12} />
          Заявка всем перевозчикам
        </button>
      </div>
          </div>
        </section>
      </div>

      <div
        className="emerald-features-row"
        aria-label="Преимущества площадки TransPort"
      >
        {[
          { icon: ShieldCheck, label: "Безопасные\nперевозки" },
          { icon: Zap, label: "Быстрый\nпоиск" },
          { icon: UsersRound, label: "Проверенные\nперевозчики" },
          { icon: Headphones, label: "Поддержка\n24/7" },
          { icon: Leaf, label: "Комфорт\nв пути" },
        ].map(({ icon: Icon, label }) => (
          <div className="emerald-feature-item" key={label}>
            <span className="emerald-feature-orb">
              <Icon size={22} />
            </span>
            <strong>{label}</strong>
          </div>
        ))}
      </div>
    </>
  );
}
