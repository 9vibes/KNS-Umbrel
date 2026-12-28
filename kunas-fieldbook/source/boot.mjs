import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
process.umask(0o077);
if (process.argv[2] === "init") {
  fs.chownSync("/data", 1000, 1000);
  fs.chmodSync("/data", 0o700);
  process.exit(0);
}
process.chdir("/data");
for (const d of ["uploads", "plugins", "records"])
  fs.mkdirSync(d, { recursive: true });
const names = [
  "POCKETBASE_PROXY_SECRET",
  "POCKETBASE_ENCRYPTION_KEY",
  "MEILI_MASTER_KEY",
];
if (!fs.existsSync("keys.json")) {
  if (fs.readdirSync("records").length)
    throw Error("Restore keys.json with the records backup");
  fs.writeFileSync(
    "keys.tmp",
    JSON.stringify(names.map(() => randomBytes(16).toString("hex"))),
  );
  fs.renameSync("keys.tmp", "keys.json");
}
const keys = JSON.parse(fs.readFileSync("keys.json"));
names.forEach((k, i) => {
  if (!/^[a-f0-9]{32}$/.test(keys[i])) throw Error("Invalid storage keys");
  process.env[k] = keys[i];
});
Object.assign(process.env, {
  MEILI_URL: "http://127.0.0.1:28115",
  PUBLIC_POCKETBASE_URL: "http://127.0.0.1:28116",
  MEILI_NO_ANALYTICS: "true",
  UPLOAD_FOLDER: "/data/uploads",
  HOST: "0.0.0.0",
  PORT: "3000",
  BODY_SIZE_LIMIT: "32M",
  PUBLIC_DISABLE_SIGNUP: "true",
  PUBLIC_PRIVATE_INSTANCE: "false",
  HOME: "/tmp",
});
// Only the loopback database can verify the one-time installation secret.
const installationPassword = process.env.TRAILSPOTR_SETUP_PASSWORD;
delete process.env.TRAILSPOTR_SETUP_PASSWORD;
if (!installationPassword || installationPassword.length < 24) throw Error("Missing Umbrel installation password");
const services = [];
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of services.reverse()) child.kill("SIGTERM");
  setTimeout(() => process.exit(code), 8500).unref();
}
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => stop(0));
async function launch(cmd, args, cwd, url) {
  if (stopping) return;
  const env = cmd === "/app/db/fieldbook-db"
    ? { ...process.env, TRAILSPOTR_SETUP_PASSWORD: installationPassword }
    : process.env;
  const child = spawn(cmd, args, { cwd, env, stdio: "ignore" });
  services.push(child);
  child.once("error", () => stop(1));
  child.once("exit", (code) => {
    if (!stopping) {
      console.error(cmd, "exited", code);
      stop(1);
    }
  });
  for (let i = 0; i < 120 && !stopping; i++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
      await response.body?.cancel();
      if (response.ok) {
        console.log(cmd, "ready");
        return;
      }
    } catch {}
    await wait(500);
  }
  if (!stopping) {
    console.error(cmd, "startup failed");
    stop(1);
  }
}
await launch(
  "/app/meilisearch",
  ["--http-addr", "127.0.0.1:28115", "--db-path", "/data/search"],
  "/data",
  process.env.MEILI_URL + "/health",
);
await launch(
  "/app/db/fieldbook-db",
  ["serve", "--http=127.0.0.1:28116", "--dir=/data/records"],
  "/app/db",
  process.env.PUBLIC_POCKETBASE_URL + "/health",
);
await launch(
  "node",
  ["server.js"],
  "/app/web",
  "http://127.0.0.1:3000/api/v1/health",
);
