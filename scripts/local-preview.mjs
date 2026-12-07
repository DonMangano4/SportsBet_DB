// Aperçu local de MatchLens : une commande, aucun compte, aucune donnée en ligne touchée.
//   npm run preview:local        puis ouvrir http://localhost:3000
//
// Ce que fait le script :
//   1. lance le serveur de développement (base D1 simulée, stockée dans .wrangler/, ignorée par git) ;
//   2. crée les tables en appliquant drizzle/*.sql (une seule fois par migration) ;
//   3. ouvre un petit relais qui ajoute l'identité administrateur que la plateforme injecte en ligne ;
//   4. au premier chargement, l'API recharge tout l'historique des tickets depuis le code.
// Fonctionne sous Windows, macOS et Linux (Node >= 22.13).
import { spawn } from "node:child_process";
import { createServer, request as httpRequest } from "node:http";
import { readdirSync, readFileSync, existsSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

const root = resolve(import.meta.dirname, "..");
const VITE_PORT = Number(process.env.VITE_PORT ?? 5173);
const PORT = Number(process.env.PORT ?? 3000);
const EMAIL = process.env.PREVIEW_EMAIL ?? "mangano.anthony4@gmail.com";
const NAME = process.env.PREVIEW_NAME ?? "Aperçu local";
const log = (message) => console.log(`[aperçu] ${message}`);

const vite = spawn("npx", ["vite", "--port", String(VITE_PORT), "--strictPort"], {
  cwd: root, shell: true, stdio: ["ignore", "pipe", "pipe"],
  env: { ...process.env, WRANGLER_WRITE_LOGS: "false", WRANGLER_LOG_PATH: join(root, ".wrangler", "logs") },
});
let viteOutput = "";
for (const stream of [vite.stdout, vite.stderr]) stream.on("data", (chunk) => { viteOutput = (viteOutput + chunk).slice(-4000); });
const stop = () => { vite.kill(); process.exit(0); };
process.on("SIGINT", stop); process.on("SIGTERM", stop);
vite.on("exit", (code) => { if (code) { console.error(viteOutput); log(`le serveur s'est arrêté (code ${code})`); } process.exit(code ?? 0); });

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const identity = { "oai-authenticated-user-email": EMAIL, "oai-authenticated-user-full-name": encodeURIComponent(NAME), "oai-authenticated-user-full-name-encoding": "percent-encoded-utf-8" };

async function waitForVite() {
  for (let i = 0; i < 120; i++) {
    try { await fetch(`http://localhost:${VITE_PORT}/`, { headers: identity, redirect: "manual" }); return; } catch { await sleep(500); }
  }
  throw new Error("Le serveur de développement ne répond pas après 60 s.");
}

function localDatabases() {
  const dir = join(root, ".wrangler", "state", "v3", "d1", "miniflare-D1DatabaseObject");
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((name) => name.endsWith(".sqlite")).map((name) => join(dir, name))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
}

function migrate(file) {
  const db = new DatabaseSync(file);
  db.exec("CREATE TABLE IF NOT EXISTS __local_migrations (name TEXT PRIMARY KEY)");
  const done = new Set(db.prepare("SELECT name FROM __local_migrations").all().map((row) => row.name));
  const files = readdirSync(join(root, "drizzle")).filter((name) => /^\d+_.*\.sql$/.test(name)).sort();
  let applied = 0;
  for (const name of files) {
    if (done.has(name)) continue;
    const statements = readFileSync(join(root, "drizzle", name), "utf8").split("--> statement-breakpoint").map((s) => s.trim()).filter(Boolean);
    db.exec("BEGIN");
    try {
      for (const statement of statements) db.exec(statement);
      db.prepare("INSERT INTO __local_migrations (name) VALUES (?)").run(name);
      db.exec("COMMIT"); applied++;
    } catch (error) { db.exec("ROLLBACK"); db.close(); throw new Error(`Migration ${name} : ${error.message}`); }
  }
  db.close();
  return applied;
}

log("démarrage du serveur…");
await waitForVite();
// Un premier appel force Miniflare à créer le fichier de base locale (il répondra 500 : les tables n'existent pas encore).
await fetch(`http://localhost:${VITE_PORT}/api/tickets`, { headers: identity }).catch(() => {});
let databases = [];
for (let i = 0; i < 20 && !databases.length; i++) { databases = localDatabases(); if (!databases.length) await sleep(500); }
if (!databases.length) throw new Error("Base locale introuvable dans .wrangler/state.");
const applied = migrate(databases[0]);
log(applied ? `${applied} migration(s) appliquée(s) à la base locale.` : "base locale déjà à jour.");

const relay = createServer((req, res) => {
  const upstream = httpRequest({ host: "localhost", port: VITE_PORT, path: req.url, method: req.method, headers: { ...req.headers, ...identity } }, (reply) => {
    res.writeHead(reply.statusCode ?? 502, reply.headers); reply.pipe(res);
  });
  upstream.on("error", () => { res.writeHead(502); res.end("Serveur de développement indisponible"); });
  req.pipe(upstream);
});
relay.listen(PORT, "127.0.0.1", () => {
  log(`prêt : http://localhost:${PORT}  (connecté en tant que ${EMAIL})`);
  log("Premier chargement : l'historique se recharge depuis le code, compte 10 à 20 secondes. Ctrl+C pour arrêter.");
});
