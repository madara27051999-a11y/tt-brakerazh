// Общие функции для API: ответы, пароли, сессии, права.

import { CREATE, SEED } from "./schema.js";

let schemaReady = null;
// Один раз на запуск: создаёт таблицы и при самом первом запуске загружает ассортимент
export function ensureSchema(env) {
  if (!schemaReady) schemaReady = (async () => {
    await env.DB.batch(CREATE.map((s) => env.DB.prepare(s)));
    const done = await env.DB.prepare("SELECT value FROM meta WHERE key = 'seeded'").first();
    if (!done) {
      await env.DB.batch([...SEED.map((s) => env.DB.prepare(s)), env.DB.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('seeded', '1')")]);
    }
  })().catch((e) => { schemaReady = null; throw e; });
  return schemaReady;
}

export const PERMS = {
  journal: "Журнал проверок и статистика",
  export: "Выгрузка журнала в Excel (CSV)",
  delete: "Удаление записей журнала",
  products: "Управление ассортиментом",
  staff: "Управление сотрудниками и правами",
};

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });

export const fail = (status, error) => json({ error }, status);

export async function readJson(request) {
  const ct = request.headers.get("content-type") || "";
  if (!ct.includes("application/json")) throw new HttpError(415, "Нужен JSON");
  try { return await request.json(); } catch { throw new HttpError(400, "Неверный JSON"); }
}

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// Защита от подделки запросов с чужих сайтов
export function checkOrigin(request) {
  if (["GET", "HEAD"].includes(request.method)) return;
  const origin = request.headers.get("origin");
  const host = new URL(request.url).host;
  if (origin && new URL(origin).host !== host) throw new HttpError(403, "Чужой источник запроса");
}

const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export function randomToken(bytes = 32) {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return [...a].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export async function sha256(text) {
  const h = await crypto.subtle.digest("SHA-256", enc.encode(text));
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

const ITER = 100000;
async function pbkdf2(password, salt, iter) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, key, 256);
}

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const bits = await pbkdf2(password, salt, ITER);
  return `pbkdf2$${ITER}$${b64(salt)}$${b64(bits)}`;
}

export async function verifyPassword(password, stored) {
  const [kind, iter, salt, hash] = String(stored).split("$");
  if (kind !== "pbkdf2") return false;
  const bits = b64(await pbkdf2(password, unb64(salt), +iter));
  return safeEqual(bits, hash);
}

export function safeEqual(a, b) {
  a = String(a); b = String(b);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export function cookie(request, name) {
  const m = (request.headers.get("cookie") || "").match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)"));
  return m ? m[1] : null;
}

export const SESSION_DAYS = 14;
export const sessionCookie = (token, maxAge) =>
  `tt_session=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;

// Кто вошёл: { id, login, name, perms:[...], super:bool } или null
export async function currentUser(env, request) {
  const token = cookie(request, "tt_session");
  if (!token) return null;
  const row = await env.DB.prepare(
    `SELECT s.user_id, s.expires, u.login, u.name, u.perms, u.active, u.is_super
       FROM sessions s LEFT JOIN users u ON u.id = s.user_id
      WHERE s.token = ?`
  ).bind(await sha256(token)).first();
  if (!row || row.expires < Date.now()) return null;
  if (row.user_id === 0) {
    return { id: 0, login: env.ADMIN_LOGIN, name: "Главный администратор", perms: Object.keys(PERMS), super: true };
  }
  if (!row.active) return null;
  if (row.is_super) return { id: row.user_id, login: row.login, name: row.name, perms: Object.keys(PERMS), super: true };
  return { id: row.user_id, login: row.login, name: row.name, perms: parsePerms(row.perms), super: false };
}

export const parsePerms = (s) => {
  try { return JSON.parse(s || "[]").filter((p) => p in PERMS); } catch { return []; }
};

export function need(user, perm) {
  if (!user) throw new HttpError(401, "Нужно войти");
  if (perm && !user.perms.includes(perm)) throw new HttpError(403, "Нет доступа");
}

// Простое ограничение частоты: не более `max` событий за `windowMs` на ключ
export async function rateLimit(env, key, max, windowMs) {
  const now = Date.now();
  const row = await env.DB.prepare("SELECT fails, until FROM attempts WHERE key = ?").bind(key).first();
  if (row && row.until > now && row.fails >= max) return false;
  if (!row || row.until <= now) {
    await env.DB.prepare("INSERT OR REPLACE INTO attempts (key, fails, until) VALUES (?, 1, ?)").bind(key, now + windowMs).run();
  } else {
    await env.DB.prepare("UPDATE attempts SET fails = fails + 1 WHERE key = ?").bind(key).run();
  }
  return true;
}

export async function isLimited(env, key, max) {
  const row = await env.DB.prepare("SELECT fails, until FROM attempts WHERE key = ?").bind(key).first();
  return !!(row && row.until > Date.now() && row.fails >= max);
}

export const clientIp = (request) => request.headers.get("cf-connecting-ip") || "local";

export const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
export const strList = (v) =>
  Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()).slice(0, 25).map((x) => x.trim().slice(0, 60)) : [];
