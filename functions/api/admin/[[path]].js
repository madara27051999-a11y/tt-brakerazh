import {
  PERMS, ensureSchema, json, fail, readJson, checkOrigin, HttpError, hashPassword, verifyPassword, safeEqual,
  randomToken, sha256, sessionCookie, SESSION_DAYS, currentUser, need, parsePerms,
  isLimited, rateLimit, clientIp, str,
} from "../../../lib/util.js";
import { buildXlsx, excelDate } from "../../../lib/xlsx.js";

const DAY = 86400000;

export async function onRequest(ctx) {
  const { request, env } = ctx;
  try {
    if (!env.DB) throw new HttpError(500, "База данных не подключена (привязка DB)");
    checkOrigin(request);
    await ensureSchema(env);
    const url = new URL(request.url);
    const parts = url.pathname.replace(/^\/api\/admin\/?/, "").split("/").filter(Boolean);
    const route = `${request.method} ${parts[0] || ""}`;
    const id = parts[1] ? Number(parts[1]) : null;

    if (route === "POST login") return await login(request, env);
    if (route === "POST logout") return await logout(request, env);
    if (route === "GET setup") return json({ needed: await setupNeeded(env) });
    if (route === "POST setup") return await setup(request, env);

    const user = await currentUser(env, request);
    need(user);

    switch (route) {
      case "GET me": return json({ ...user, allPerms: PERMS });
      case "POST password": return await changeOwnPassword(request, env, user);

      case "GET checks": need(user, "journal"); return await listChecks(url, env);
      case "GET stats": need(user, "journal"); return await stats(url, env);
      case "DELETE checks": need(user, "delete"); return await delCheck(env, id);
      case "GET export": need(user, "export"); return await exportXlsx(url, env);

      case "GET products": need(user, "products"); return await listProducts(env);
      case "POST products": need(user, "products"); return await addProduct(request, env);
      case "PATCH products": need(user, "products"); return await editProduct(request, env, id);
      case "DELETE products": need(user, "products"); return await delProduct(env, id);
      case "POST categories": need(user, "products"); return await addCategory(request, env);
      case "PATCH categories": need(user, "products"); return await editCategory(request, env, id);
      case "DELETE categories": need(user, "products"); return await delCategory(env, id);

      case "GET users": need(user, "staff"); return await listUsers(env);
      case "POST users": need(user, "staff"); return await addUser(request, env, user);
      case "PATCH users": need(user, "staff"); return await editUser(request, env, user, id);
      case "DELETE users": need(user, "staff"); return await delUser(env, user, id);
    }
    return fail(404, "Не найдено");
  } catch (e) {
    if (e instanceof HttpError) return fail(e.status, e.message);
    if (String(e.message).includes("UNIQUE")) return fail(409, "Такое имя уже есть");
    console.error(e);
    return fail(500, "Ошибка сервера");
  }
}

/* ---------- первый запуск: создание главного администратора ---------- */

async function setupNeeded(env) {
  if (env.ADMIN_LOGIN && env.ADMIN_PASSWORD) return false;
  const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE is_super = 1").first();
  return r.n === 0;
}

async function setup(request, env) {
  if (!(await setupNeeded(env))) throw new HttpError(403, "Главный администратор уже создан");
  const b = await readJson(request);
  const login = str(b.login, 40).toLowerCase();
  if (!LOGIN_RE.test(login)) throw new HttpError(400, "Логин: 3–40 символов, латиница, цифры, точка, дефис");
  const name = str(b.name, 120) || "Главный администратор";
  if (typeof b.password !== "string" || b.password.length < 8) throw new HttpError(400, "Пароль главного администратора — минимум 8 символов");
  const pass = await hashPassword(checkPassword(b.password));
  const res = await env.DB.prepare(
    `INSERT INTO users (login, name, pass, perms, active, is_super, created_at)
     SELECT ?, ?, ?, ?, 1, 1, ? WHERE NOT EXISTS (SELECT 1 FROM users WHERE is_super = 1)`
  ).bind(login, name, pass, JSON.stringify(Object.keys(PERMS)), new Date().toISOString()).run();
  if (!res.meta.changes) throw new HttpError(403, "Главный администратор уже создан");
  const u = await env.DB.prepare("SELECT id FROM users WHERE login = ?").bind(login).first();
  const token = randomToken();
  await env.DB.prepare("INSERT INTO sessions (token, user_id, expires) VALUES (?, ?, ?)")
    .bind(await sha256(token), u.id, Date.now() + SESSION_DAYS * DAY).run();
  return json({ ok: true }, 200, { "set-cookie": sessionCookie(token, SESSION_DAYS * 86400) });
}

/* ---------- вход ---------- */

async function login(request, env) {
  const b = await readJson(request);
  const loginName = str(b.login, 60).toLowerCase();
  const password = typeof b.password === "string" ? b.password : "";
  const key = "login:" + loginName;
  const ipKey = "loginip:" + clientIp(request);
  if ((await isLimited(env, key, 5)) || (await isLimited(env, ipKey, 30)))
    return fail(429, "Слишком много неудачных попыток. Попробуйте через 15 минут.");

  let userId = null;
  if (env.ADMIN_LOGIN && env.ADMIN_PASSWORD && safeEqual(loginName, env.ADMIN_LOGIN.toLowerCase())) {
    if (safeEqual(password, env.ADMIN_PASSWORD)) userId = 0;
  } else {
    const u = await env.DB.prepare("SELECT id, pass, active FROM users WHERE login = ?").bind(loginName).first();
    if (u && u.active && (await verifyPassword(password, u.pass))) userId = u.id;
    else if (!u) await verifyPassword(password, "pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA==$x"); // одинаковое время ответа
  }

  if (userId === null) {
    await rateLimit(env, key, 1e9, 15 * 60 * 1000);
    await rateLimit(env, ipKey, 1e9, 15 * 60 * 1000);
    return fail(401, "Неверный логин или пароль");
  }
  await env.DB.prepare("DELETE FROM attempts WHERE key = ?").bind(key).run();
  await env.DB.prepare("DELETE FROM sessions WHERE expires < ?").bind(Date.now()).run();

  const token = randomToken();
  await env.DB.prepare("INSERT INTO sessions (token, user_id, expires) VALUES (?, ?, ?)")
    .bind(await sha256(token), userId, Date.now() + SESSION_DAYS * DAY).run();
  return json({ ok: true }, 200, { "set-cookie": sessionCookie(token, SESSION_DAYS * 86400) });
}

async function logout(request, env) {
  const m = (request.headers.get("cookie") || "").match(/(?:^|;\s*)tt_session=([^;]+)/);
  if (m) await env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(await sha256(m[1])).run();
  return json({ ok: true }, 200, { "set-cookie": sessionCookie("", 0) });
}

function checkPassword(p) {
  if (typeof p !== "string" || p.length < 6) throw new HttpError(400, "Пароль — минимум 6 символов");
  if (p.length > 200) throw new HttpError(400, "Слишком длинный пароль");
  return p;
}

async function changeOwnPassword(request, env, user) {
  if (user.id === 0) throw new HttpError(400, "Пароль главного администратора меняется в настройках Cloudflare");
  const b = await readJson(request);
  const u = await env.DB.prepare("SELECT pass FROM users WHERE id = ?").bind(user.id).first();
  if (!(await verifyPassword(String(b.old || ""), u.pass))) throw new HttpError(400, "Старый пароль неверный");
  await env.DB.prepare("UPDATE users SET pass = ? WHERE id = ?").bind(await hashPassword(checkPassword(b.password)), user.id).run();
  return json({ ok: true });
}

/* ---------- журнал ---------- */

function filters(url) {
  const p = url.searchParams, where = [], args = [];
  const d = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(s || "") ? s : null);
  if (d(p.get("from"))) { where.push("substr(checked_at,1,10) >= ?"); args.push(p.get("from")); }
  if (d(p.get("to"))) { where.push("substr(checked_at,1,10) <= ?"); args.push(p.get("to")); }
  if (p.get("category")) { where.push("category = ?"); args.push(p.get("category")); }
  if (p.get("product")) { where.push("product = ?"); args.push(p.get("product")); }
  const q = (p.get("q") || "").trim();
  if (q) { where.push("(product LIKE ? OR fio LIKE ? OR comment LIKE ?)"); args.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  const band = p.get("band");
  if (band === "bad") where.push("score <= 4");
  if (band === "mid") where.push("score BETWEEN 5 AND 7");
  if (band === "good") where.push("score >= 8");
  return { sql: where.length ? "WHERE " + where.join(" AND ") : "", args };
}

const parseRow = (r) => ({ ...r, look: JSON.parse(r.look || "[]"), taste: JSON.parse(r.taste || "[]"), smell: JSON.parse(r.smell || "[]") });

async function listChecks(url, env) {
  const f = filters(url);
  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit")) || 50));
  const offset = Math.max(0, Number(url.searchParams.get("offset")) || 0);
  const { results } = await env.DB.prepare(`SELECT * FROM checks ${f.sql} ORDER BY checked_at DESC, id DESC LIMIT ? OFFSET ?`)
    .bind(...f.args, limit, offset).all();
  const total = await env.DB.prepare(`SELECT COUNT(*) AS n FROM checks ${f.sql}`).bind(...f.args).first();
  return json({ rows: results.map(parseRow), total: total.n });
}

async function stats(url, env) {
  const f = filters(url);
  const sum = await env.DB.prepare(
    `SELECT COUNT(*) AS total, ROUND(AVG(score),1) AS avg,
            SUM(score <= 4) AS bad, SUM(score BETWEEN 5 AND 7) AS mid, SUM(score >= 8) AS good
       FROM checks ${f.sql}`
  ).bind(...f.args).first();
  const { results: byProduct } = await env.DB.prepare(
    `SELECT product, COUNT(*) AS n, ROUND(AVG(score),1) AS avg, SUM(score <= 4) AS bad
       FROM checks ${f.sql} GROUP BY product ORDER BY avg ASC, n DESC LIMIT 10`
  ).bind(...f.args).all();
  const { results: byDay } = await env.DB.prepare(
    `SELECT substr(checked_at,1,10) AS day, COUNT(*) AS n, ROUND(AVG(score),1) AS avg
       FROM checks ${f.sql} GROUP BY day ORDER BY day DESC LIMIT 14`
  ).bind(...f.args).all();
  return json({ ...sum, byProduct, byDay: byDay.reverse() });
}

async function delCheck(env, id) {
  if (!id) throw new HttpError(400, "Нет id");
  await env.DB.prepare("DELETE FROM checks WHERE id = ?").bind(id).run();
  return json({ ok: true });
}

async function exportXlsx(url, env) {
  const f = filters(url);
  const kk = url.searchParams.get("lang") === "kk";
  const { results } = await env.DB.prepare(`SELECT * FROM checks ${f.sql} ORDER BY checked_at DESC, id DESC LIMIT 50000`).bind(...f.args).all();
  const head = kk
    ? ["№", "Дайындалды", "Бракераж", "Атауы", "Санат", "Балл", "Салмағы, г", "Өлшемі, см", "Сыртқы түрі", "Дәмі", "Иісі", "Пікірлер/ұсыныстар", "Т.А.Ә."]
    : ["№", "Изготовлено", "Снят бракераж", "Наименование", "Категория", "Балл", "Вес, г", "Размер, см", "Внешний вид", "Вкус", "Аромат", "Комментарии/предложения", "Ф.И.О."];
  const dt = (s) => { const v = excelDate(s); return v === null ? (s || "") : { v, s: 2 }; };
  const rows = [head, ...results.map(parseRow).map((r) => [
    { v: r.id, s: 6 }, dt(r.made_at), dt(r.checked_at), r.product, r.category,
    { v: r.score, s: r.score <= 4 ? 3 : r.score <= 7 ? 4 : 5 },
    { v: typeof r.weight === "number" ? r.weight : Number(r.weight) || null, s: 6 }, r.size,
    { v: r.look.join(", "), s: 7 }, { v: r.taste.join(", "), s: 7 }, { v: r.smell.join(", "), s: 7 },
    { v: r.comment || "", s: 7 }, r.fio,
  ])];
  const file = buildXlsx({ sheetName: kk ? "Бракераж журналы" : "Журнал бракеража", rows, widths: [6, 17, 17, 28, 14, 7, 10, 16, 26, 26, 22, 36, 24] });
  const name = `brakerazh_${new Date().toISOString().slice(0, 10)}.xlsx`;
  return new Response(file, {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${name}"`,
      "cache-control": "no-store",
    },
  });
}

/* ---------- ассортимент ---------- */

async function listProducts(env) {
  const { results: categories } = await env.DB.prepare("SELECT id, name, sort FROM categories ORDER BY sort, id").all();
  const { results: products } = await env.DB.prepare("SELECT id, category_id, name, active, sort FROM products ORDER BY sort, id").all();
  return json({ categories, products });
}

async function addProduct(request, env) {
  const b = await readJson(request);
  const name = str(b.name, 150);
  if (!name) throw new HttpError(400, "Введите название");
  const cat = await env.DB.prepare("SELECT id FROM categories WHERE id = ?").bind(Number(b.category_id)).first();
  if (!cat) throw new HttpError(400, "Выберите категорию");
  const dup = await env.DB.prepare("SELECT id FROM products WHERE name = ?").bind(name).first();
  if (dup) throw new HttpError(409, "Такое изделие уже есть");
  const max = await env.DB.prepare("SELECT COALESCE(MAX(sort),0)+1 AS s FROM products WHERE category_id = ?").bind(cat.id).first();
  await env.DB.prepare("INSERT INTO products (category_id, name, active, sort) VALUES (?, ?, 1, ?)").bind(cat.id, name, max.s).run();
  return json({ ok: true });
}

async function editProduct(request, env, id) {
  const b = await readJson(request);
  const cur = await env.DB.prepare("SELECT * FROM products WHERE id = ?").bind(id).first();
  if (!cur) throw new HttpError(404, "Изделие не найдено");
  const name = b.name !== undefined ? str(b.name, 150) : cur.name;
  if (!name) throw new HttpError(400, "Введите название");
  const dup = await env.DB.prepare("SELECT id FROM products WHERE name = ? AND id != ?").bind(name, id).first();
  if (dup) throw new HttpError(409, "Такое изделие уже есть");
  const active = b.active !== undefined ? (b.active ? 1 : 0) : cur.active;
  let catId = cur.category_id;
  if (b.category_id !== undefined) {
    const cat = await env.DB.prepare("SELECT id FROM categories WHERE id = ?").bind(Number(b.category_id)).first();
    if (!cat) throw new HttpError(400, "Нет такой категории");
    catId = cat.id;
  }
  await env.DB.prepare("UPDATE products SET name = ?, active = ?, category_id = ? WHERE id = ?").bind(name, active, catId, id).run();
  return json({ ok: true });
}

async function delProduct(env, id) {
  await env.DB.prepare("DELETE FROM products WHERE id = ?").bind(id).run();
  return json({ ok: true });
}

async function addCategory(request, env) {
  const b = await readJson(request);
  const name = str(b.name, 80);
  if (!name) throw new HttpError(400, "Введите название категории");
  const max = await env.DB.prepare("SELECT COALESCE(MAX(sort),0)+1 AS s FROM categories").first();
  await env.DB.prepare("INSERT INTO categories (name, sort) VALUES (?, ?)").bind(name, max.s).run();
  return json({ ok: true });
}

async function editCategory(request, env, id) {
  const b = await readJson(request);
  const name = str(b.name, 80);
  if (!name) throw new HttpError(400, "Введите название категории");
  await env.DB.prepare("UPDATE categories SET name = ? WHERE id = ?").bind(name, id).run();
  return json({ ok: true });
}

async function delCategory(env, id) {
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM products WHERE category_id = ?").bind(id).first();
  if (n.n) throw new HttpError(400, "Сначала уберите или перенесите изделия из этой категории");
  await env.DB.prepare("DELETE FROM categories WHERE id = ?").bind(id).run();
  return json({ ok: true });
}

/* ---------- сотрудники ---------- */

const LOGIN_RE = /^[a-z0-9._-]{3,40}$/;

async function listUsers(env) {
  const { results } = await env.DB.prepare("SELECT id, login, name, perms, active, is_super, created_at FROM users ORDER BY is_super DESC, name, login").all();
  return json(results.map((u) => ({ ...u, perms: parsePerms(u.perms), active: !!u.active, is_super: !!u.is_super })));
}

// Сотрудник не может выдать права, которых нет у него самого
const allowedPerms = (actor, list) => parsePerms(JSON.stringify(Array.isArray(list) ? list : [])).filter((p) => actor.perms.includes(p));

// Нельзя менять сотрудника, у которого есть права, которых нет у вас
function guardTarget(actor, target) {
  if (target.is_super && target.id !== actor.id) throw new HttpError(403, "Главного администратора изменить нельзя");
  if (actor.super || target.id === actor.id) return;
  if (parsePerms(target.perms).some((p) => !actor.perms.includes(p)))
    throw new HttpError(403, "У этого сотрудника больше прав, чем у вас — изменить может только главный администратор");
}

async function addUser(request, env, actor) {
  const b = await readJson(request);
  const login = str(b.login, 40).toLowerCase();
  if (!LOGIN_RE.test(login)) throw new HttpError(400, "Логин: 3–40 символов, латиница, цифры, точка, дефис");
  if (env.ADMIN_LOGIN && login === env.ADMIN_LOGIN.toLowerCase()) throw new HttpError(409, "Этот логин занят");
  const name = str(b.name, 120);
  if (!name) throw new HttpError(400, "Введите ФИО");
  const pass = await hashPassword(checkPassword(b.password));
  await env.DB.prepare("INSERT INTO users (login, name, pass, perms, active, created_at) VALUES (?, ?, ?, ?, 1, ?)")
    .bind(login, name, pass, JSON.stringify(allowedPerms(actor, b.perms)), new Date().toISOString()).run();
  return json({ ok: true });
}

async function editUser(request, env, actor, id) {
  const b = await readJson(request);
  const cur = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first();
  if (!cur) throw new HttpError(404, "Сотрудник не найден");
  guardTarget(actor, cur);
  if (!actor.super && id === actor.id && (b.perms !== undefined || b.active === false))
    throw new HttpError(400, "Свои права и доступ меняет другой администратор");

  const name = b.name !== undefined ? str(b.name, 120) : cur.name;
  if (!name) throw new HttpError(400, "Введите ФИО");
  let perms = cur.perms;
  if (b.perms !== undefined) {
    // права, которых нет у действующего, сохраняются как были
    const keep = parsePerms(cur.perms).filter((p) => !actor.perms.includes(p));
    perms = JSON.stringify([...new Set([...keep, ...allowedPerms(actor, b.perms)])]);
  }
  let active = b.active !== undefined ? (b.active ? 1 : 0) : cur.active;
  if (cur.is_super) { active = 1; perms = cur.perms; }
  let pass = cur.pass;
  if (b.password) pass = await hashPassword(checkPassword(b.password));

  await env.DB.prepare("UPDATE users SET name = ?, perms = ?, active = ?, pass = ? WHERE id = ?").bind(name, perms, active, pass, id).run();
  // при смене пароля или блокировке — выход со всех устройств
  if (b.password || !active) await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id).run();
  return json({ ok: true });
}

async function delUser(env, actor, id) {
  if (id === actor.id) throw new HttpError(400, "Нельзя удалить самого себя");
  const cur = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first();
  if (!cur) return json({ ok: true });
  guardTarget(actor, cur);
  await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id).run();
  await env.DB.prepare("DELETE FROM users WHERE id = ?").bind(id).run();
  return json({ ok: true });
}
