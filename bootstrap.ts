import { pool } from "./index";

let bootstrapping: Promise<void> | undefined;

const BOOTSTRAP_SQL = `
CREATE TABLE IF NOT EXISTS accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text UNIQUE,
  email_key text UNIQUE,
  password_hash text,
  role text NOT NULL DEFAULT 'guest',
  mfa_secret text,
  pending_mfa text,
  pending_mfa_until timestamp,
  last_otp_step integer NOT NULL DEFAULT 0,
  recovery_hashes text[] NOT NULL DEFAULT '{}'::text[],
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  token text PRIMARY KEY,
  id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id),
  expires_at timestamp NOT NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  last_seen_at timestamp NOT NULL DEFAULT now(),
  device text NOT NULL DEFAULT 'Браузер',
  owner_access boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS session_account_idx ON sessions(account_id);
CREATE INDEX IF NOT EXISTS session_expires_idx ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS carriers (
  id serial PRIMARY KEY,
  owner_id uuid REFERENCES accounts(id),
  name text NOT NULL,
  model text NOT NULL,
  kind text NOT NULL,
  seats integer NOT NULL,
  fleet_size integer NOT NULL DEFAULT 1,
  experience_years integer NOT NULL DEFAULT 5,
  year integer NOT NULL DEFAULT 2023,
  price integer NOT NULL,
  rating integer NOT NULL DEFAULT 0,
  reviews integer NOT NULL DEFAULT 0,
  verified boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending',
  subscription_status text NOT NULL DEFAULT 'unpaid',
  subscription_until timestamp,
  image text NOT NULL,
  gallery text[] NOT NULL DEFAULT '{}'::text[],
  phone text NOT NULL,
  email text NOT NULL,
  website text NOT NULL DEFAULT '',
  inn text NOT NULL DEFAULT '',
  ogrn text NOT NULL DEFAULT '',
  license_number text NOT NULL DEFAULT '',
  payment_terms text NOT NULL DEFAULT 'Безналичный и наличный расчёт, договор',
  direct_payment_url text NOT NULL DEFAULT '',
  payment_requisites text NOT NULL DEFAULT '',
  children_allowed boolean NOT NULL DEFAULT false,
  gai_notification_support boolean NOT NULL DEFAULT false,
  children_equipment text[] NOT NULL DEFAULT '{}'::text[],
  cities text[] NOT NULL,
  amenities text[] NOT NULL,
  about text NOT NULL DEFAULT '',
  demo boolean NOT NULL DEFAULT false,
  unavailable_dates text[] NOT NULL DEFAULT '{}'::text[],
  seed_key text UNIQUE,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS carrier_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id),
  mime text NOT NULL DEFAULT 'image/webp',
  bytes_base64 text NOT NULL,
  width integer NOT NULL DEFAULT 960,
  height integer NOT NULL DEFAULT 540,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS carrier_media_account_idx ON carrier_media(account_id);

CREATE TABLE IF NOT EXISTS carrier_subscriptions (
  id serial PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id),
  carrier_id integer REFERENCES carriers(id),
  months integer NOT NULL DEFAULT 1,
  amount integer NOT NULL DEFAULT 4990,
  method text NOT NULL DEFAULT 'online',
  status text NOT NULL DEFAULT 'pending',
  invoice_number text NOT NULL,
  payer_name text NOT NULL,
  payer_inn text NOT NULL DEFAULT '',
  payment_id text,
  payment_url text,
  service_title text NOT NULL DEFAULT 'Ежемесячная подписка на размещение в базе TransPort (TP)',
  act_number text,
  act_issued_at timestamp,
  payment_proof_doc_id integer,
  custom_invoice_doc_id integer,
  closing_act_doc_id integer,
  period_start timestamp,
  period_end timestamp,
  paid_at timestamp,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sub_account_idx ON carrier_subscriptions(account_id);
CREATE INDEX IF NOT EXISTS sub_status_idx ON carrier_subscriptions(status);

CREATE TABLE IF NOT EXISTS accounting_documents (
  id serial PRIMARY KEY,
  subscription_id integer REFERENCES carrier_subscriptions(id),
  account_id uuid REFERENCES accounts(id),
  carrier_id integer REFERENCES carriers(id),
  doc_type text NOT NULL,
  doc_number text NOT NULL,
  counterparty_name text NOT NULL,
  counterparty_inn text NOT NULL DEFAULT '',
  amount integer NOT NULL DEFAULT 0,
  file_name text NOT NULL,
  mime text NOT NULL,
  content text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS accdoc_sub_idx ON accounting_documents(subscription_id);
CREATE INDEX IF NOT EXISTS accdoc_account_idx ON accounting_documents(account_id);

CREATE TABLE IF NOT EXISTS ad_banners (
  id serial PRIMARY KEY,
  position integer NOT NULL DEFAULT 1,
  title text NOT NULL,
  subtitle text NOT NULL,
  advertiser_name text NOT NULL,
  advertiser_inn text NOT NULL DEFAULT '',
  cta_text text NOT NULL DEFAULT 'Подробнее',
  target_url text NOT NULL DEFAULT '',
  image_url text NOT NULL DEFAULT '/images/white-coach.jpg',
  badge_text text NOT NULL DEFAULT 'Партнёр TransPort',
  duration_seconds integer NOT NULL DEFAULT 30,
  active boolean NOT NULL DEFAULT true,
  views integer NOT NULL DEFAULT 0,
  clicks integer NOT NULL DEFAULT 0,
  seed_key text UNIQUE,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ad_banners_pos_idx ON ad_banners(active, position);

CREATE TABLE IF NOT EXISTS online_presence (
  account_id uuid PRIMARY KEY REFERENCES accounts(id),
  role text NOT NULL DEFAULT 'guest',
  current_view text NOT NULL DEFAULT 'search',
  device text NOT NULL DEFAULT 'Браузер',
  last_ping_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS online_presence_ping_idx ON online_presence(last_ping_at);

CREATE TABLE IF NOT EXISTS platform_settings (
  id text PRIMARY KEY,
  recipient_name text NOT NULL,
  inn text NOT NULL,
  kpp text NOT NULL,
  bank_name text NOT NULL,
  bik text NOT NULL,
  settlement_account text NOT NULL,
  correspondent_account text NOT NULL,
  subscription_price integer NOT NULL DEFAULT 4990,
  hero_tagline text NOT NULL DEFAULT 'Агрегатор заказных перевозок',
  updated_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS favorites (
  account_id uuid NOT NULL REFERENCES accounts(id),
  carrier_id integer NOT NULL REFERENCES carriers(id),
  PRIMARY KEY (account_id, carrier_id)
);

CREATE TABLE IF NOT EXISTS bookings (
  id serial PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id),
  carrier_id integer NOT NULL REFERENCES carriers(id),
  origin text NOT NULL,
  destination text NOT NULL,
  date text NOT NULL,
  passengers integer NOT NULL,
  time text NOT NULL DEFAULT '09:00',
  pickup text NOT NULL,
  contact_name text NOT NULL,
  phone text NOT NULL,
  email text NOT NULL,
  organization text NOT NULL,
  notes text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  amount integer NOT NULL,
  notification text NOT NULL DEFAULT 'inbox',
  access_hash text,
  access_expires_at timestamp,
  delegate_id uuid REFERENCES accounts(id),
  payment_id text,
  payment_url text,
  payment_attempt integer NOT NULL DEFAULT 1,
  is_children_trip boolean NOT NULL DEFAULT false,
  children_under_7 boolean NOT NULL DEFAULT false,
  chaperones_count integer NOT NULL DEFAULT 0,
  gai_status text NOT NULL DEFAULT 'none',
  gai_reg_number text,
  documents_accepted boolean NOT NULL DEFAULT false,
  consent_version text,
  consent_at timestamp,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS bookings_account_idx ON bookings(account_id);
CREATE INDEX IF NOT EXISTS bookings_carrier_date_idx ON bookings(carrier_id, date);

CREATE TABLE IF NOT EXISTS trip_documents (
  id serial PRIMARY KEY,
  booking_id integer NOT NULL REFERENCES bookings(id),
  sender_role text NOT NULL DEFAULT 'carrier',
  name text NOT NULL,
  content text NOT NULL,
  mime text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS booking_messages (
  id serial PRIMARY KEY,
  booking_id integer NOT NULL REFERENCES bookings(id),
  sender_role text NOT NULL,
  sender_name text NOT NULL,
  body text NOT NULL,
  attachment_id integer REFERENCES trip_documents(id),
  attachment_name text,
  offer_amount integer,
  offer_payment_url text,
  offer_requisites text,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS booking_messages_booking_idx ON booking_messages(booking_id, created_at);

CREATE TABLE IF NOT EXISTS route_broadcasts (
  id serial PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id),
  origin text NOT NULL,
  destination text NOT NULL,
  origin_city text NOT NULL,
  destination_city text NOT NULL,
  date text NOT NULL,
  time text NOT NULL DEFAULT '09:00',
  passengers integer NOT NULL,
  is_children_trip boolean NOT NULL DEFAULT false,
  children_under_7 boolean NOT NULL DEFAULT false,
  chaperones_count integer NOT NULL DEFAULT 0,
  target_budget integer,
  contact_name text NOT NULL,
  phone text NOT NULL,
  email text NOT NULL,
  organization text NOT NULL,
  notes text NOT NULL,
  status text NOT NULL DEFAULT 'open',
  accepted_offer_id integer,
  booking_id integer REFERENCES bookings(id),
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS bcast_account_idx ON route_broadcasts(account_id);
CREATE INDEX IF NOT EXISTS bcast_status_date_idx ON route_broadcasts(status, date);

CREATE TABLE IF NOT EXISTS broadcast_offers (
  id serial PRIMARY KEY,
  broadcast_id integer NOT NULL REFERENCES route_broadcasts(id),
  carrier_id integer NOT NULL REFERENCES carriers(id),
  price integer NOT NULL,
  vehicle_proposed text NOT NULL,
  comment text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS offer_broadcast_idx ON broadcast_offers(broadcast_id);

CREATE TABLE IF NOT EXISTS carrier_reviews (
  id serial PRIMARY KEY,
  booking_id integer NOT NULL UNIQUE REFERENCES bookings(id),
  carrier_id integer NOT NULL REFERENCES carriers(id),
  author text NOT NULL,
  stars integer NOT NULL,
  message text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS support_tickets (
  id serial PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id),
  email text NOT NULL,
  message text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS security_events (
  id serial PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id),
  event text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS security_event_account_idx ON security_events(account_id, created_at);

CREATE TABLE IF NOT EXISTS request_limits (
  key text PRIMARY KEY,
  hits integer NOT NULL,
  expires_at timestamp NOT NULL
);
CREATE INDEX IF NOT EXISTS request_limit_expiry_idx ON request_limits(expires_at);

CREATE TABLE IF NOT EXISTS private_storage_manifest (
  id text PRIMARY KEY,
  cipher_probe text NOT NULL,
  index_probe text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);
`;

export function ensureDatabaseSchema(): Promise<void> {
  if (!bootstrapping) {
    bootstrapping = pool
      .query(BOOTSTRAP_SQL)
      .then(() => undefined)
      .catch((err) => {
        bootstrapping = undefined;
        throw err;
      });
  }
  return bootstrapping;
}
