import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { parse } from "dotenv";
if (!process.argv.includes("--new-install")) {
  console.error(
    "For new local installations only. Restore existing keys for an existing database. Pass --new-install to initialize missing local secrets.",
  );
  process.exit(1);
}
const file = ".env";
let content = existsSync(file) ? readFileSync(file, "utf8") : "";
const values = parse(content);
const keys = ["TRANSPACE_DATA_KEY", "TRANSPACE_INDEX_KEY"];
if (keys.filter((k) => values[k] || process.env[k]).length === 1) {
  console.error(
    "A data key is missing. Restore its original value; do not generate a replacement.",
  );
  process.exit(1);
}
for (const name of [...keys, "PLATFORM_ADMIN_KEY"]) {
  if (values[name] || process.env[name]) continue;
  content = content.replace(new RegExp(`^${name}=\\s*$`, "m"), "");
  content += "\n" + name + "=" + randomBytes(32).toString("hex") + "\n";
}
writeFileSync(file, content, { mode: 0o600 });
chmodSync(file, 0o600);
console.log(
  "Local configuration is ready. Existing keys were preserved. No secrets printed.",
);
