export const SUBSCRIPTION_PRICE = 4990;
export const DEFAULT_HERO_TAGLINE = "Агрегатор заказных перевозок";

export type Carrier = {
  id: number;
  name: string;
  model: string;
  kind: string;
  seats: number;
  fleetSize: number;
  experienceYears: number;
  year: number;
  price: number;
  rating: number;
  reviews: number;
  verified: boolean;
  status: string;
  subscriptionStatus?: string;
  subscriptionUntil?: string | Date | null;
  image: string;
  gallery?: string[];
  phone: string;
  email: string;
  website?: string;
  inn: string;
  ogrn?: string;
  licenseNumber?: string;
  paymentTerms?: string;
  directPaymentUrl?: string;
  paymentRequisites?: string;
  childrenAllowed?: boolean;
  gaiNotificationSupport?: boolean;
  childrenEquipment?: string[];
  cities: string[];
  amenities: string[];
  about: string;
  demo: boolean;
  unavailableDates?: string[];
};

export type CarrierSubscription = {
  id: number;
  accountId?: string;
  carrierId: number | null;
  carrierName?: string;
  months: number;
  amount: number;
  method: string;
  status: string;
  serviceTitle?: string;
  invoiceNumber: string;
  actNumber?: string | null;
  actIssuedAt?: string | Date | null;
  paymentProofDocId?: number | null;
  customInvoiceDocId?: number | null;
  closingActDocId?: number | null;
  payerName: string;
  payerInn: string;
  periodStart: string | Date | null;
  periodEnd: string | Date | null;
  paidAt: string | Date | null;
  createdAt: string | Date;
};

export type AccountingDoc = {
  id: number;
  subscriptionId: number | null;
  carrierId: number | null;
  docType: string; // invoice | act | payment_proof | contract
  docNumber: string;
  counterpartyName: string;
  counterpartyInn: string;
  amount: number;
  fileName: string;
  mime: string;
  createdAt: string | Date;
};

export type AdBanner = {
  id: number;
  position: number;
  title: string;
  subtitle: string;
  advertiserName: string;
  advertiserInn: string;
  ctaText: string;
  targetUrl: string;
  imageUrl: string;
  badgeText: string;
  durationSeconds: number;
  active: boolean;
  views: number;
  clicks: number;
};

export type PlatformAnalytics = {
  onlineNow: number;
  onlineCustomers: number;
  onlineCarriers: number;
  onlineAdmins: number;
  onlineFeed: {
    role: string;
    currentView: string;
    device: string;
    secondsAgo: number;
  }[];
  active24h: number;
  active7d: number;
  totalAccounts: number;
  registeredCustomers: number;
  registeredCarriers: number;
  totalCarriersInDb: number;
  realSubscribedCarriers: number;
  unpaidCarriers: number;
  mrrEstimate: number;
  paidSubscriptionsTotalAmount: number;
  paidSubscriptionsCount: number;
  pendingInvoicesCount: number;
  issuedActsCount: number;
  totalBookings: number;
  totalBroadcasts: number;
  avgOrderValue: number;
  totalAdViews: number;
  totalAdClicks: number;
  topRoutes: { route: string; count: number }[];
};

export type BillingRequisites = {
  recipientName: string;
  inn: string;
  kpp: string;
  bankName: string;
  bik: string;
  settlementAccount: string;
  correspondentAccount: string;
  subscriptionPrice: number;
  heroTagline: string;
  onlinePaymentReady?: boolean;
};

export type Trip = {
  origin: string;
  destination: string;
  date: string;
  passengers: number;
  withChildren?: boolean;
};

export type Account = {
  id: string;
  name: string;
  email: string | null;
  role: string;
  hasPassword?: boolean;
  mfaEnabled?: boolean;
};

export type ChatMessage = {
  id: number;
  senderRole: "customer" | "carrier" | "system";
  senderName: string;
  body: string;
  attachmentId: number | null;
  attachmentName: string | null;
  offerAmount: number | null;
  offerPaymentUrl: string | null;
  offerRequisites: string | null;
  createdAt: string | Date;
};

export type Booking = Trip & {
  id: number;
  carrierId: number;
  carrierName: string;
  carrierImage: string;
  carrierPhone?: string;
  carrierEmail?: string;
  carrierDirectPaymentUrl?: string;
  carrierPaymentRequisites?: string;
  carrierChildrenAllowed?: boolean;
  carrierGaiSupport?: boolean;
  demo: boolean;
  time: string;
  pickup: string;
  contactName: string;
  phone: string;
  email: string;
  organization: string;
  notes: string;
  isChildrenTrip?: boolean;
  childrenUnder7?: boolean;
  chaperonesCount?: number;
  gaiStatus?: string;
  gaiRegNumber?: string | null;
  status: string;
  amount: number;
  notification: string;
  documentId: number | null;
  documentName: string | null;
  reviewId?: number | null;
  messageCount?: number;
  messages?: ChatMessage[];
  createdAt: string;
};

export type BroadcastOffer = {
  id: number;
  broadcastId: number;
  carrierId: number;
  carrierName: string;
  carrierModel: string;
  carrierImage: string;
  carrierSeats: number;
  carrierFleetSize: number;
  carrierRating: number;
  carrierReviews: number;
  carrierVerified: boolean;
  carrierPhone?: string;
  price: number;
  vehicleProposed: string;
  comment: string;
  status: string;
  createdAt: string | Date;
};

export type RouteBroadcast = {
  id: number;
  origin: string;
  destination: string;
  originCity: string;
  destinationCity: string;
  date: string;
  time: string;
  passengers: number;
  isChildrenTrip?: boolean;
  childrenUnder7?: boolean;
  chaperonesCount?: number;
  targetBudget: number | null;
  notes: string;
  organization: string;
  status: string;
  acceptedOfferId: number | null;
  bookingId: number | null;
  offers: BroadcastOffer[];
  createdAt: string | Date;
};

export type Workspace = {
  account: Account;
  favorites: number[];
  bookings: Booking[];
  incoming: Booking[];
  broadcasts: RouteBroadcast[];
  openBroadcasts: RouteBroadcast[];
  fleet: Carrier[];
  subscriptions: CarrierSubscription[];
  accountingDocs: AccountingDoc[];
  ads: AdBanner[];
  billing: BillingRequisites;
  previewOwnerReady?: boolean;
};

export const INITIAL_TRIP: Trip = {
  origin: "Санкт-Петербург",
  destination: "Ярославль",
  date: "2026-12-02",
  passengers: 20,
};

export const CITIES = [
  "Санкт-Петербург",
  "Москва",
  "Ярославль",
  "Казань",
  "Нижний Новгород",
  "Великий Новгород",
  "Тверь",
  "Псков",
  "Вологда",
  "Кострома",
  "Владимир",
  "Петрозаводск",
  "Выборг",
  "Сочи",
  "Краснодар",
  "Екатеринбург",
];

export const CITY_ALIASES: Record<string, string> = {
  спб: "Санкт-Петербург",
  "с-пб": "Санкт-Петербург",
  питер: "Санкт-Петербург",
  петербург: "Санкт-Петербург",
  "санкт петербург": "Санкт-Петербург",
  "г санкт-петербург": "Санкт-Петербург",
  мск: "Москва",
  "г москва": "Москва",
  ярик: "Ярославль",
  нн: "Нижний Новгород",
  нижний: "Нижний Новгород",
  новгород: "Великий Новгород",
  "в новгород": "Великий Новгород",
  екб: "Екатеринбург",
  петрозаводск: "Петрозаводск",
};

function matchSingleCityToken(token: string): string {
  const cleaned = token.trim().replace(/^(г\.?|город)\s+/i, "");
  if (!cleaned) return "";
  const key = cleaned
    .toLowerCase()
    .replaceAll("ё", "е")
    .replace(/[.,]/g, "")
    .replace(/\s+/g, " ");
  if (CITY_ALIASES[key]) return CITY_ALIASES[key];
  const exact = CITIES.find(
    (c) => c.toLowerCase().replaceAll("ё", "е") === key,
  );
  return exact || cleaned;
}

/**
 * Parses an input like "СПб, площадь Восстания" or "Москва, аэропорт Шереметьево"
 * into { city, address, full } so both intercity and intra-city point-to-point trips work.
 */
export function parseAddressEndpoint(raw: string): {
  city: string;
  address: string;
  full: string;
} {
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (!trimmed) return { city: "", address: "", full: "" };

  const commaIdx = trimmed.indexOf(",");
  if (commaIdx > 0) {
    const city = matchSingleCityToken(trimmed.slice(0, commaIdx));
    const address = trimmed.slice(commaIdx + 1).trim();
    const full = address ? `${city}, ${address}` : city;
    return { city, address, full };
  }

  // Also check if user typed "СПб площадь Восстания" without a comma
  const lower = trimmed.toLowerCase().replaceAll("ё", "е");
  const candidates = [
    ...CITIES.map((c) => [c.toLowerCase().replaceAll("ё", "е"), c] as const),
    ...Object.entries(CITY_ALIASES),
  ].sort((a, b) => b[0].length - a[0].length);

  for (const [prefix, canonicalCity] of candidates) {
    if (lower === prefix) {
      return { city: canonicalCity, address: "", full: canonicalCity };
    }
    if (lower.startsWith(prefix + " ")) {
      const rest = trimmed.slice(prefix.length).replace(/^[\s,-]+/, "").trim();
      if (rest) {
        return {
          city: canonicalCity,
          address: rest,
          full: `${canonicalCity}, ${rest}`,
        };
      }
    }
  }

  const city = matchSingleCityToken(trimmed);
  return { city, address: "", full: city };
}

export function resolveCityName(raw: string): string {
  return parseAddressEndpoint(raw).full;
}

export const CITY_LANDMARKS: Record<string, string[]> = {
  "Санкт-Петербург": [
    "площадь Восстания (Московский вокзал)",
    "аэропорт Пулково",
    "Невский проспект, 28",
    "Экспофорум, Петербургское ш., 64/1",
    "Ладожский вокзал",
    "Петергоф, Разводная ул., 2",
  ],
  Москва: [
    "Белорусский вокзал",
    "площадь Трёх вокзалов (Комсомольская пл.)",
    "аэропорт Шереметьево",
    "аэропорт Домодедово",
    "Москва-Сити, Пресненская наб., 12",
    "ВДНХ, проспект Мира, 119",
  ],
  Ярославль: [
    "площадь Богоявления",
    "ж/д вокзал Ярославль-Главный",
    "Советская площадь",
  ],
  Казань: [
    "Казанский Кремль",
    "ул. Баумана, 15",
    "ж/д вокзал Казань-Пасс.",
    "аэропорт Казань",
  ],
  "Нижний Новгород": [
    "площадь Минина и Пожарского",
    "Московский вокзал",
    "Нижегородская ярмарка",
  ],
  "Великий Новгород": [
    "Новгородский Кремль (Детинец)",
    "Софийская площадь",
    "ж/д вокзал",
  ],
  Сочи: [
    "аэропорт Сочи (Адлер)",
    "Красная Поляна, Роза Хутор",
    "Олимпийский парк (Сириус)",
  ],
  Екатеринбург: [
    "площадь 1905 года",
    "аэропорт Кольцово",
    "Екатеринбург-Экспо",
  ],
};

export const POPULAR_ADDRESS_OPTIONS: string[] = [
  "Санкт-Петербург, площадь Восстания",
  "Санкт-Петербург, аэропорт Пулково",
  "Санкт-Петербург, Экспофорум",
  "Москва, Белорусский вокзал",
  "Москва, аэропорт Шереметьево",
  "Москва, Москва-Сити",
  "Ярославль, площадь Богоявления",
  "Казань, Казанский Кремль",
  "Великий Новгород, Новгородский Кремль",
  "Сочи, Красная Поляна",
];

export const QUICK_ROUTES: [string, string, string][] = [
  [
    "Санкт-Петербург, площадь Восстания",
    "Санкт-Петербург, аэропорт Пулково",
    "СПб: пл. Восстания → Пулково",
  ],
  [
    "Санкт-Петербург, площадь Восстания",
    "Ярославль, площадь Богоявления",
    "СПб → Ярославль (до адреса)",
  ],
  ["Санкт-Петербург", "Москва, Москва-Сити", "СПб → Москва-Сити"],
  ["Москва, Белорусский вокзал", "Казань, Казанский Кремль", "Москва → Казань"],
  ["Мурманск, пл. Пять Углов", "Териберка, ул. Школьная, 10", "Редкий маршрут (тест тендера)"],
];

export const KINDS: Record<string, string> = {
  bus: "Автобус",
  minibus: "Микроавтобус",
  van: "Минивэн",
};

export const AMENITIES: Record<string, string> = {
  climate: "Климат-контроль",
  wifi: "Wi-Fi",
  luggage: "Багажное отделение",
  usb: "USB-зарядки",
  recline: "Откидные кресла",
  mic: "Микрофон гида",
  glonass: "Тахограф и ГЛОНАСС",
  safety: "Страховка ОСГОП",
};

export const money = (value: number) =>
  new Intl.NumberFormat("ru-RU").format(value) + " ₽";

export const ratingText = (value: number) =>
  (value / 10).toFixed(1).replace(".", ",");

export const dateText = (value: string, year = false) =>
  new Date(value + "T12:00:00").toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    ...(year ? { year: "numeric" } : {}),
  });

export function plural(n: number, forms: [string, string, string]) {
  const c = n % 100;
  return forms[
    c >= 11 && c <= 14
      ? 2
      : n % 10 === 1
        ? 0
        : n % 10 >= 2 && n % 10 <= 4
          ? 1
          : 2
  ];
}

export const STATUS: Record<string, string> = {
  pending: "В работе · Чат",
  approved: "Выставлен счёт",
  paid: "Оплачено перевозчику",
  demo_paid: "Забронировано · демо",
  cancelled: "Отменена",
  declined: "Отклонена",
};

export const SUB_STATUS: Record<string, string> = {
  pending: "Ожидает оплаты",
  invoice_sent: "Выставлен счёт",
  invoice_reported: "Проверка зачисления на р/с",
  paid: "Оплачена",
  demo_paid: "Активна · демо",
  canceled: "Отменена",
};

export type DeviceSession = {
  id: string;
  device: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  current: boolean;
};

export type SecurityState = {
  registered: boolean;
  mfaEnabled: boolean;
  remainingCodes: number;
  devices: DeviceSession[];
  events: { id: number; event: string; at: string }[];
};
