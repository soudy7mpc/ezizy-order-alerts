import express from "express";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;
const APP_SECRET = process.env.EZIZY_APP_SECRET || "";
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, "data.json");
const API_BASE = "https://ezizy.com/api/v1/app-bridge";

function loadData() {
  try { return JSON.parse(fs.readFileSync(DATA_FILE, "utf8")); }
  catch { return { installs: {}, alerts: {} }; }
}
function saveData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

function verifyLaunch(query) {
  if (!APP_SECRET) return { ok: false, reason: "missing_secret" };
  const { hmac, ...rest } = query;
  if (!hmac || !rest.timestamp || !rest.shop) return { ok: false, reason: "missing_params" };
  const ts = Number(rest.timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 300) return { ok: false, reason: "stale_timestamp" };
  const message = Object.keys(rest).sort().map(k => `${encodeURIComponent(k)}=${encodeURIComponent(rest[k])}`).join("&");
  const expected = crypto.createHmac("sha256", APP_SECRET).update(message).digest("hex");
  const a = Buffer.from(String(hmac), "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { ok: false, reason: "bad_hmac" };
  return { ok: true };
}

function verifyWebhook(rawBody, headerHmac) {
  if (!APP_SECRET) return false;
  const expected = crypto.createHmac("sha256", APP_SECRET).update(rawBody).digest("hex");
  const a = Buffer.from(String(headerHmac || ""), "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

app.post("/webhooks/ezizy", express.raw({ type: "*/*" }), (req, res) => {
  const hmac = req.header("x-ezizy-hmac-sha256");
  const raw = req.body;
  if (!verifyWebhook(raw, hmac)) return res.status(401).json({ error: "invalid_signature" });
  let payload;
  try { payload = JSON.parse(raw.toString("utf8")); } catch { return res.status(400).json({ error: "invalid_json" }); }
  const shop = String(payload.shop || req.header("x-ezizy-shop-domain") || "");
  const event = String(payload.event || req.header("x-ezizy-topic") || "");
  const data = loadData();
  const key = shop || "unknown";
  data.alerts[key] = data.alerts[key] || [];
  data.alerts[key].unshift({
    id: crypto.randomUUID(),
    event,
    shop,
    store_id: payload.store_id,
    occurred_at: payload.occurred_at || new Date().toISOString(),
    data: payload.data || {},
    received_at: new Date().toISOString(),
    test: req.header("x-ezizy-test") === "1"
  });
  data.alerts[key] = data.alerts[key].slice(0, 100);
  saveData(data);
  res.json({ ok: true });
});

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.get("/launch", (req, res) => {
  const v = verifyLaunch(req.query);
  if (!v.ok) return res.status(401).send(`Launch verification failed: ${v.reason}`);
  const params = new URLSearchParams();
  for (const k of ["shop", "store_id", "timestamp", "user_id"]) if (req.query[k]) params.set(k, String(req.query[k]));
  params.set("hmac", String(req.query.hmac));
  res.redirect(`/?${params.toString()}`);
});

app.get("/api/alerts", async (req, res) => {
  const v = verifyLaunch(req.query);
  if (!v.ok) return res.status(401).json({ error: v.reason });
  const shop = String(req.query.shop || "");
  const data = loadData();
  res.json({ alerts: (data.alerts[shop] || []).slice(0, 50) });
});

app.get("/api/orders", async (req, res) => {
  const v = verifyLaunch(req.query);
  if (!v.ok) return res.status(401).json({ error: v.reason });
  const shop = String(req.query.shop || "");
  const data = loadData();
  const token = data.installs[shop]?.token || process.env.EZIZY_APP_TOKEN || "";
  if (!token) return res.status(400).json({ error: "missing_app_token", message: "No app token stored for this shop. Set EZIZY_APP_TOKEN or store install token." });
  try {
    const r = await fetch(`${API_BASE}/orders?limit=20`, { headers: { "X-Ezizy-App-Token": token, "Accept": "application/json" } });
    const text = await r.text();
    let body; try { body = JSON.parse(text); } catch { body = { raw: text }; }
    return res.status(r.status).json(body);
  } catch (e) {
    return res.status(502).json({ error: "upstream_error", message: String(e) });
  }
});

app.post("/api/install-token", (req, res) => {
  const { shop, token, adminKey } = req.body || {};
  if (!process.env.ADMIN_KEY || adminKey !== process.env.ADMIN_KEY) return res.status(401).json({ error: "unauthorized" });
  if (!shop || !token) return res.status(400).json({ error: "missing_shop_or_token" });
  const data = loadData();
  data.installs[shop] = { token, updated_at: new Date().toISOString() };
  saveData(data);
  res.json({ ok: true });
});

app.get("/healthz", (_req, res) => res.json({ ok: true }));

app.listen(PORT, () => console.log(`ezizy-order-alerts listening on ${PORT}`));
