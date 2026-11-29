import { db } from "@/db";
import { ensureDatabaseSchema } from "@/db/bootstrap";
import { carriers, bookings } from "@/db/schema";
import { eq, and, inArray } from "drizzle-orm";
import { ALL_CHILDREN_EQUIPMENT_KEYS } from "./children-opgd";
import {
  CITIES,
  parseAddressEndpoint,
  type Trip,
  type Carrier,
} from "./types";

const examples: [
  string,
  string,
  string,
  number,
  number,
  number,
  number,
  string,
  number,
  number,
  number,
][] = [
  [
    "СеверТранс",
    "Yutong ZK6122",
    "bus",
    51,
    45000,
    49,
    128,
    "white-coach",
    2023,
    18,
    12,
  ],
  [
    "Балтик Бас",
    "Mercedes-Benz Sprinter",
    "minibus",
    20,
    32500,
    49,
    96,
    "silver-minibus",
    2024,
    14,
    9,
  ],
  [
    "АвтоЛиния",
    "Setra S 516 HD",
    "bus",
    49,
    48000,
    48,
    84,
    "touring-coach",
    2022,
    22,
    15,
  ],
  [
    "Невский экспресс",
    "Mercedes-Benz Tourismo",
    "bus",
    53,
    52000,
    48,
    72,
    "blue-coach",
    2024,
    16,
    11,
  ],
  [
    "Волга Тревел",
    "Mercedes-Benz Sprinter",
    "minibus",
    21,
    35000,
    47,
    63,
    "silver-minibus",
    2023,
    9,
    7,
  ],
  [
    "Горизонт",
    "Higer KLQ 6128",
    "bus",
    47,
    42000,
    47,
    52,
    "touring-coach",
    2022,
    11,
    10,
  ],
  [
    "Межгород",
    "Yutong TC12",
    "bus",
    55,
    49500,
    46,
    41,
    "white-coach",
    2023,
    15,
    8,
  ],
  [
    "Петербург Трансфер",
    "Volkswagen Crafter",
    "minibus",
    22,
    36000,
    46,
    35,
    "silver-minibus",
    2024,
    7,
    6,
  ],
  [
    "Ладога Трансфер",
    "Mercedes-Benz V-Class",
    "van",
    7,
    24000,
    48,
    39,
    "silver-minibus",
    2023,
    6,
    8,
  ],
];

let seeding: Promise<void> | undefined;

export function ensureCatalog() {
  if (!seeding) {
    seeding = (async () => {
      await ensureDatabaseSchema();
      const [present] = await db
        .select({ id: carriers.id })
        .from(carriers)
        .where(eq(carriers.seedKey, "demo-1"))
        .limit(1);
      if (present) return;
      await db
        .insert(carriers)
        .values(
          examples.map(
            (
              [
                name,
                model,
                kind,
                seats,
                price,
                rating,
                reviews,
                image,
                year,
                fleetSize,
                experienceYears,
              ],
              i,
            ) => ({
              seedKey: `demo-${i + 1}`,
              name,
              model,
              kind,
              seats,
              fleetSize,
              experienceYears,
              price,
              rating,
              reviews,
              image: `/images/${image}.jpg`,
              gallery: [
                `/images/${image}.jpg`,
                i % 2 === 0
                  ? "/images/touring-coach.jpg"
                  : "/images/white-coach.jpg",
              ],
              year,
              verified: true,
              status: "active",
              subscriptionStatus: "active",
              inn: `78${String(10452310 + i * 137).slice(0, 8)}`,
              licenseNumber: `АК-78-00${1420 + i}`,
              paymentTerms:
                "Безналичный расчёт (с НДС / без НДС), СБП, ЭДО, договор фрахтования",
              paymentRequisites: `ООО «${name}» · ИНН 78${String(10452310 + i * 137).slice(0, 8)} · Р/с 4070281040000000${1100 + i} в АО «ТБанк» (БИК 044525974) / СБП по номеру диспетчерской`,
              childrenAllowed: i % 3 !== 2 && kind !== "van",
              gaiNotificationSupport: i % 2 === 0 && kind !== "van",
              childrenEquipment:
                i % 3 !== 2 && kind !== "van"
                  ? ALL_CHILDREN_EQUIPMENT_KEYS
                  : [],
              phone: `+7 (812) 000-00-${String(i + 1).padStart(2, "0")}`,
              email: `carrier-${i + 1}@example.invalid`,
              cities: i < 6 ? CITIES : CITIES.slice(0, 12),
              amenities:
                i % 3 === 0
                  ? [
                      "climate",
                      "wifi",
                      "luggage",
                      "usb",
                      "recline",
                      "glonass",
                      "safety",
                    ]
                  : i % 3 === 1
                    ? ["climate", "usb", "luggage", "glonass", "safety"]
                    : ["climate", "luggage", "recline", "mic", "safety"],
              about: `${name} — лицензированная транспортная компания (${fleetSize} ед. техники в собственном парке, ${experienceYears} лет на рынке). Выполняем междугородние заказные перевозки, корпоративные выезды, трансферы и экскурсионное обслуживание. Весь транспорт оснащён ГЛОНАСС и застрахован по ОСГОП.`,
              demo: true,
            }),
          ),
        )
        .onConflictDoNothing({ target: carriers.seedKey });
    })().catch((e) => {
      seeding = undefined;
      throw e;
    });
  }
  return seeding;
}

export const normalizeCity = (x: string) =>
  parseAddressEndpoint(x).city.trim().toLowerCase().replaceAll("ё", "е");

export function isSubscriptionLive(c: {
  demo: boolean;
  ownerId?: string | null;
  subscriptionStatus?: string;
  subscriptionUntil?: Date | string | null;
}) {
  if (c.demo || !c.ownerId) {
    return c.subscriptionStatus !== "expired";
  }
  if (c.subscriptionStatus !== "active") return false;
  if (!c.subscriptionUntil) return true;
  const until =
    c.subscriptionUntil instanceof Date
      ? c.subscriptionUntil.getTime()
      : new Date(c.subscriptionUntil).getTime();
  return Number.isFinite(until) && until > Date.now();
}

export function fitsTrip(c: Carrier, t: Trip) {
  const served = c.cities.map(normalizeCity);
  return (
    (!t.withChildren || Boolean(c.childrenAllowed)) &&
    !c.unavailableDates?.includes(t.date) &&
    c.seats >= t.passengers &&
    served.includes(normalizeCity(t.origin)) &&
    served.includes(normalizeCity(t.destination))
  );
}

export async function searchCatalog(trip?: Trip): Promise<Carrier[]> {
  await ensureCatalog();
  const rows = await db
    .select()
    .from(carriers)
    .where(eq(carriers.status, "active"));
  const occupied = trip
    ? await db
        .select({ id: bookings.carrierId })
        .from(bookings)
        .where(
          and(
            eq(bookings.date, trip.date),
            inArray(bookings.status, ["approved", "paid"]),
          ),
        )
    : [];
  return rows
    .filter(
      (c) =>
        isSubscriptionLive(c) &&
        (!trip || (fitsTrip(c, trip) && !occupied.some((b) => b.id === c.id))),
    )
    .sort(
      (a, b) =>
        Number(!a.demo) - Number(!b.demo)
          ? Number(!b.demo) - Number(!a.demo)
          : b.rating - a.rating || b.reviews - a.reviews,
    )
    .map(({ ownerId: _o, seedKey: _s, createdAt: _t, ...c }) => ({
      ...c,
      subscriptionUntil: c.subscriptionUntil
        ? c.subscriptionUntil.toISOString()
        : null,
    }));
}
