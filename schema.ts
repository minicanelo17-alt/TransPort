import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  uuid,
  primaryKey,
  index,
} from "drizzle-orm/pg-core";
import { privateText } from "./private-column";

export const accounts = pgTable("accounts", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: privateText("name", "account.name").notNull(),
  email: privateText("email", "account.email").unique(),
  emailKey: text("email_key").unique(),
  passwordHash: text("password_hash"),
  role: text("role").notNull().default("guest"),
  mfaSecret: privateText("mfa_secret", "account.mfa"),
  pendingMfa: privateText("pending_mfa", "account.mfa-pending"),
  pendingMfaUntil: timestamp("pending_mfa_until"),
  lastOtpStep: integer("last_otp_step").notNull().default(0),
  recoveryHashes: text("recovery_hashes").array().notNull().default([]),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const sessions = pgTable(
  "sessions",
  {
    token: text("token").primaryKey(),
    id: uuid("id").defaultRandom().notNull().unique(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    lastSeenAt: timestamp("last_seen_at").defaultNow().notNull(),
    device: text("device").notNull().default("Браузер"),
    ownerAccess: boolean("owner_access").notNull().default(false),
  },
  (t) => [
    index("session_account_idx").on(t.accountId),
    index("session_expires_idx").on(t.expiresAt),
  ],
);

export const carriers = pgTable("carriers", {
  id: serial("id").primaryKey(),
  ownerId: uuid("owner_id").references(() => accounts.id),
  name: text("name").notNull(),
  model: text("model").notNull(),
  kind: text("kind").notNull(),
  seats: integer("seats").notNull(),
  fleetSize: integer("fleet_size").notNull().default(1),
  experienceYears: integer("experience_years").notNull().default(5),
  year: integer("year").notNull().default(2023),
  price: integer("price").notNull(),
  rating: integer("rating").notNull().default(0),
  reviews: integer("reviews").notNull().default(0),
  verified: boolean("verified").notNull().default(false),
  status: text("status").notNull().default("pending"),
  subscriptionStatus: text("subscription_status").notNull().default("unpaid"),
  subscriptionUntil: timestamp("subscription_until"),
  image: text("image").notNull(),
  gallery: text("gallery").array().notNull().default([]),
  phone: text("phone").notNull(),
  email: text("email").notNull(),
  website: text("website").notNull().default(""),
  inn: text("inn").notNull().default(""),
  ogrn: text("ogrn").notNull().default(""),
  licenseNumber: text("license_number").notNull().default(""),
  paymentTerms: text("payment_terms")
    .notNull()
    .default("Безналичный и наличный расчёт, договор"),
  directPaymentUrl: text("direct_payment_url").notNull().default(""),
  paymentRequisites: text("payment_requisites").notNull().default(""),
  childrenAllowed: boolean("children_allowed").notNull().default(false),
  gaiNotificationSupport: boolean("gai_notification_support")
    .notNull()
    .default(false),
  childrenEquipment: text("children_equipment").array().notNull().default([]),
  cities: text("cities").array().notNull(),
  amenities: text("amenities").array().notNull(),
  about: text("about").notNull().default(""),
  demo: boolean("demo").notNull().default(false),
  unavailableDates: text("unavailable_dates").array().notNull().default([]),
  seedKey: text("seed_key").unique(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const carrierMedia = pgTable(
  "carrier_media",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id),
    mime: text("mime").notNull().default("image/webp"),
    bytesBase64: text("bytes_base64").notNull(),
    width: integer("width").notNull().default(960),
    height: integer("height").notNull().default(540),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("carrier_media_account_idx").on(t.accountId)],
);

export const carrierSubscriptions = pgTable(
  "carrier_subscriptions",
  {
    id: serial("id").primaryKey(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id),
    carrierId: integer("carrier_id").references(() => carriers.id),
    months: integer("months").notNull().default(1),
    amount: integer("amount").notNull().default(4990),
    method: text("method").notNull().default("online"),
    status: text("status").notNull().default("pending"),
    invoiceNumber: text("invoice_number").notNull(),
    payerName: privateText("payer_name", "sub.payer").notNull(),
    payerInn: text("payer_inn").notNull().default(""),
    paymentId: text("payment_id"),
    paymentUrl: privateText("payment_url", "sub.payment-link"),
    serviceTitle: text("service_title")
      .notNull()
      .default("Ежемесячная подписка на размещение в базе TransPort (TP)"),
    actNumber: text("act_number"),
    actIssuedAt: timestamp("act_issued_at"),
    paymentProofDocId: integer("payment_proof_doc_id"),
    customInvoiceDocId: integer("custom_invoice_doc_id"),
    closingActDocId: integer("closing_act_doc_id"),
    periodStart: timestamp("period_start"),
    periodEnd: timestamp("period_end"),
    paidAt: timestamp("paid_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("sub_account_idx").on(t.accountId),
    index("sub_status_idx").on(t.status),
  ],
);

export const accountingDocuments = pgTable(
  "accounting_documents",
  {
    id: serial("id").primaryKey(),
    subscriptionId: integer("subscription_id").references(
      () => carrierSubscriptions.id,
    ),
    accountId: uuid("account_id").references(() => accounts.id),
    carrierId: integer("carrier_id").references(() => carriers.id),
    docType: text("doc_type").notNull(), // invoice | act | payment_proof | contract
    docNumber: text("doc_number").notNull(),
    counterpartyName: privateText(
      "counterparty_name",
      "accdoc.party",
    ).notNull(),
    counterpartyInn: text("counterparty_inn").notNull().default(""),
    amount: integer("amount").notNull().default(0),
    fileName: privateText("file_name", "accdoc.fname").notNull(),
    mime: text("mime").notNull(),
    content: privateText("content", "accdoc.content").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("accdoc_sub_idx").on(t.subscriptionId),
    index("accdoc_account_idx").on(t.accountId),
  ],
);

export const adBanners = pgTable(
  "ad_banners",
  {
    id: serial("id").primaryKey(),
    position: integer("position").notNull().default(1),
    title: text("title").notNull(),
    subtitle: text("subtitle").notNull(),
    advertiserName: text("advertiser_name").notNull(),
    advertiserInn: text("advertiser_inn").notNull().default(""),
    ctaText: text("cta_text").notNull().default("Подробнее"),
    targetUrl: text("target_url").notNull().default(""),
    imageUrl: text("image_url").notNull().default("/images/white-coach.jpg"),
    badgeText: text("badge_text").notNull().default("Партнёр TransPort"),
    durationSeconds: integer("duration_seconds").notNull().default(30),
    active: boolean("active").notNull().default(true),
    views: integer("views").notNull().default(0),
    clicks: integer("clicks").notNull().default(0),
    seedKey: text("seed_key").unique(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("ad_banners_pos_idx").on(t.active, t.position)],
);

export const onlinePresence = pgTable(
  "online_presence",
  {
    accountId: uuid("account_id")
      .primaryKey()
      .references(() => accounts.id),
    role: text("role").notNull().default("guest"),
    currentView: text("current_view").notNull().default("search"),
    device: text("device").notNull().default("Браузер"),
    lastPingAt: timestamp("last_ping_at").defaultNow().notNull(),
  },
  (t) => [index("online_presence_ping_idx").on(t.lastPingAt)],
);

export const platformSettings = pgTable("platform_settings", {
  id: text("id").primaryKey(),
  recipientName: privateText("recipient_name", "settings.recipient").notNull(),
  inn: privateText("inn", "settings.inn").notNull(),
  kpp: privateText("kpp", "settings.kpp").notNull(),
  bankName: privateText("bank_name", "settings.bank").notNull(),
  bik: privateText("bik", "settings.bik").notNull(),
  settlementAccount: privateText(
    "settlement_account",
    "settings.account",
  ).notNull(),
  correspondentAccount: privateText(
    "correspondent_account",
    "settings.corr",
  ).notNull(),
  subscriptionPrice: integer("subscription_price").notNull().default(4990),
  heroTagline: text("hero_tagline")
    .notNull()
    .default("Агрегатор заказных перевозок"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const favorites = pgTable(
  "favorites",
  {
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id),
    carrierId: integer("carrier_id")
      .notNull()
      .references(() => carriers.id),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.carrierId] })],
);

export const bookings = pgTable(
  "bookings",
  {
    id: serial("id").primaryKey(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id),
    carrierId: integer("carrier_id")
      .notNull()
      .references(() => carriers.id),
    origin: privateText("origin", "booking.origin").notNull(),
    destination: privateText("destination", "booking.destination").notNull(),
    date: text("date").notNull(),
    passengers: integer("passengers").notNull(),
    time: text("time").notNull().default("09:00"),
    pickup: privateText("pickup", "booking.pickup").notNull(),
    contactName: privateText("contact_name", "booking.contact").notNull(),
    phone: privateText("phone", "booking.phone").notNull(),
    email: privateText("email", "booking.email").notNull(),
    organization: privateText("organization", "booking.organization").notNull(),
    notes: privateText("notes", "booking.notes").notNull(),
    status: text("status").notNull().default("pending"),
    amount: integer("amount").notNull(),
    notification: text("notification").notNull().default("inbox"),
    accessHash: text("access_hash"),
    accessExpiresAt: timestamp("access_expires_at"),
    delegateId: uuid("delegate_id").references(() => accounts.id),
    paymentId: text("payment_id"),
    paymentUrl: privateText("payment_url", "booking.payment-link"),
    paymentAttempt: integer("payment_attempt").notNull().default(1),
    isChildrenTrip: boolean("is_children_trip").notNull().default(false),
    childrenUnder7: boolean("children_under_7").notNull().default(false),
    chaperonesCount: integer("chaperones_count").notNull().default(0),
    gaiStatus: text("gai_status").notNull().default("none"),
    gaiRegNumber: privateText("gai_reg_number", "booking.gaireg"),
    documentsAccepted: boolean("documents_accepted").notNull().default(false),
    consentVersion: text("consent_version"),
    consentAt: timestamp("consent_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("bookings_account_idx").on(t.accountId),
    index("bookings_carrier_date_idx").on(t.carrierId, t.date),
  ],
);

export const documents = pgTable("trip_documents", {
  id: serial("id").primaryKey(),
  bookingId: integer("booking_id")
    .notNull()
    .references(() => bookings.id),
  senderRole: text("sender_role").notNull().default("carrier"),
  name: privateText("name", "document.name").notNull(),
  content: privateText("content", "document.content").notNull(),
  mime: text("mime").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const bookingMessages = pgTable(
  "booking_messages",
  {
    id: serial("id").primaryKey(),
    bookingId: integer("booking_id")
      .notNull()
      .references(() => bookings.id),
    senderRole: text("sender_role").notNull(),
    senderName: privateText("sender_name", "msg.sender").notNull(),
    body: privateText("body", "msg.body").notNull(),
    attachmentId: integer("attachment_id").references(() => documents.id),
    attachmentName: privateText("attachment_name", "msg.attname"),
    offerAmount: integer("offer_amount"),
    offerPaymentUrl: privateText("offer_payment_url", "msg.payurl"),
    offerRequisites: privateText("offer_requisites", "msg.req"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("booking_messages_booking_idx").on(t.bookingId, t.createdAt)],
);

export const routeBroadcasts = pgTable(
  "route_broadcasts",
  {
    id: serial("id").primaryKey(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id),
    origin: privateText("origin", "bcast.origin").notNull(),
    destination: privateText("destination", "bcast.destination").notNull(),
    originCity: text("origin_city").notNull(),
    destinationCity: text("destination_city").notNull(),
    date: text("date").notNull(),
    time: text("time").notNull().default("09:00"),
    passengers: integer("passengers").notNull(),
    isChildrenTrip: boolean("is_children_trip").notNull().default(false),
    childrenUnder7: boolean("children_under_7").notNull().default(false),
    chaperonesCount: integer("chaperones_count").notNull().default(0),
    targetBudget: integer("target_budget"),
    contactName: privateText("contact_name", "bcast.contact").notNull(),
    phone: privateText("phone", "bcast.phone").notNull(),
    email: privateText("email", "bcast.email").notNull(),
    organization: privateText("organization", "bcast.org").notNull(),
    notes: privateText("notes", "bcast.notes").notNull(),
    status: text("status").notNull().default("open"),
    acceptedOfferId: integer("accepted_offer_id"),
    bookingId: integer("booking_id").references(() => bookings.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("bcast_account_idx").on(t.accountId),
    index("bcast_status_date_idx").on(t.status, t.date),
  ],
);

export const broadcastOffers = pgTable(
  "broadcast_offers",
  {
    id: serial("id").primaryKey(),
    broadcastId: integer("broadcast_id")
      .notNull()
      .references(() => routeBroadcasts.id),
    carrierId: integer("carrier_id")
      .notNull()
      .references(() => carriers.id),
    price: integer("price").notNull(),
    vehicleProposed: text("vehicle_proposed").notNull(),
    comment: privateText("comment", "offer.comment").notNull(),
    status: text("status").notNull().default("pending"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("offer_broadcast_idx").on(t.broadcastId)],
);

export const carrierReviews = pgTable("carrier_reviews", {
  id: serial("id").primaryKey(),
  bookingId: integer("booking_id")
    .notNull()
    .unique()
    .references(() => bookings.id),
  carrierId: integer("carrier_id")
    .notNull()
    .references(() => carriers.id),
  author: text("author").notNull(),
  stars: integer("stars").notNull(),
  message: text("message").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const supportTickets = pgTable("support_tickets", {
  id: serial("id").primaryKey(),
  accountId: uuid("account_id")
    .notNull()
    .references(() => accounts.id),
  email: privateText("email", "support.email").notNull(),
  message: privateText("message", "support.message").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const securityEvents = pgTable(
  "security_events",
  {
    id: serial("id").primaryKey(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id),
    event: text("event").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("security_event_account_idx").on(t.accountId, t.createdAt)],
);

export const requestLimits = pgTable(
  "request_limits",
  {
    key: text("key").primaryKey(),
    hits: integer("hits").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
  },
  (t) => [index("request_limit_expiry_idx").on(t.expiresAt)],
);

export const storageManifest = pgTable("private_storage_manifest", {
  id: text("id").primaryKey(),
  cipherProbe: text("cipher_probe").notNull(),
  indexProbe: text("index_probe").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
