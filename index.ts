import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

const databaseUrl =
  process.env.DATABASE_URL ||
  "postgresql://postgres:postgres@127.0.0.1:5432/app_db";

const isLocalHost = /@(localhost|127\.0\.0\.1|db|postgres)(:|\/)/i.test(
  databaseUrl,
);
const wantsSsl =
  !isLocalHost &&
  (/sslmode=(require|prefer|verify)/i.test(databaseUrl) ||
    process.env.PGSSLMODE === "require" ||
    process.env.DB_SSL === "true");

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
};

export const pool =
  globalForDb.__arenaNextJsPostgresqlPool ??
  new Pool({
    connectionString: databaseUrl,
    ...(wantsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  });

if (process.env.NODE_ENV !== "production") {
  globalForDb.__arenaNextJsPostgresqlPool = pool;
}

export const db = drizzle(pool);
