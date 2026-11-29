import "dotenv/config";
import { pool } from "../src/db";
import { pruneSecurityRecords } from "../src/lib/server-auth";
pruneSecurityRecords()
  .then(() =>
    console.log(
      "Expired sessions, request counters and old audit events removed.",
    ),
  )
  .catch(() => {
    console.error("Scheduled maintenance could not complete.");
    process.exitCode = 1;
  })
  .finally(() => pool.end());
