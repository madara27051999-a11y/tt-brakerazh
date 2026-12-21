{
const $ = (i) => document.getElementById(i);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmt = (s) => (s ? `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)} ${s.slice(11, 16)}` : "");
const fmtDay = (s) => `${s.slice(8, 10)}.${s.slice(5, 7)}`;
const color = (n) => (n <= 4 ? "var(--bad)" : n <= 7 ? "var(--mid)" : "var(--ok)");
const say = (el, t, c = "") => { el.textContent = t; el.className = "msg " + c; };

async function api(path, opts = {}) {
  const res = await fetch("/api/admin/" + path, {
    method: opts.method || "GET",
    headers: opts.body ? { "content-type": "application/json" } : {},
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    credentials: "same-origin",
  });
  if (res.status === 401 && path !== "login" && path !== "setup") { showLogin(); throw new Error(t("Нужно войти заново")); }
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.error ? t(d.error) : t("Ошибка") + " " + res.status);
  return d;
}

/* ---------- диалог ---------- */
let dlgResolve = null;
function dialog({ title, body = "", ok = "OK", danger = false, onOk }) {
  $("dlgTitle").textContent = title;
  $("dlgBody").innerHTML = body;
  $("dlgYes").textContent = ok;
  $("dlgYes").style.background = danger ? "var(--bad)" : "";
  say($("dlgMsg"), "", "err");
  $("dlg").classList.add("open");
  setTimeout(() => ($("dlgBody").querySelector("input,select") || $("dlgYes")).focus(), 30);
  return new Promise((r) => (dlgResolve = { r, onOk }));
}
const closeDlg = (v) => { $("dlg").classList.remove("open"); dlgResolve?.r(v); dlgResolve = null; };
$("dlgNo").onclick = () => closeDlg(false);
$("dlg").addEventListener("keydown", (e) => e.key === "Escape" && closeDlg(false));
$("dlgForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!dlgResolve) return;
  if (dlgResolve.onOk) {
    $("dlgYes").disabled = true;
    try { await dlgResolve.onOk(); } catch (err) { say($("dlgMsg"), err.message, "err"); $("dlgYes").disabled = false; return; }
    $("dlgYes").disabled = false;
  }
  closeDlg(true);
});

/* ---------- вход ---------- */
let ME = null;
async function showLogin() {
  $("appView").hidden = true;
  let needed = false;
  try { needed = (await fetch("/api/admin/setup").then((r) => r.json())).needed; } catch {}
  $("setupView").hidden = !needed; $("loginView").hidden = needed;
  setTimeout(() => $(needed ? "sName" : "lLogin").focus(), 30);
}
$("setupForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if ($("sPass").value !== $("sPass2").value) { say($("sMsg"), t("Пароли не совпадают"), "err"); return; }
  $("sBtn").disabled = true; say($("sMsg"), "", "err");
  try {
    await api("setup", { method: "POST", body: { name: $("sName").value, login: $("sLogin").value.trim(), password: $("sPass").value } });
    $("sPass").value = $("sPass2").value = ""; $("setupView").hidden = true;
    await boot();
  } catch (err) { say($("sMsg"), err.message, "err"); }
  $("sBtn").disabled = false;
});
$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("lBtn").disabled = true; say($("lMsg"), "", "err");
  try {
    await api("login", { method: "POST", body: { login: $("lLogin").value.trim(), password: $("lPass").value } });
    $("lPass").value = "";
    await boot();
  } catch (err) { say($("lMsg"), err.message, "err"); }
  $("lBtn").disabled = false;
});
$("logout").onclick = async () => { try { await api("logout", { method: "POST", body: {} }); } catch {} ME = null; showLogin(); };

const TABS = [
  ["journal", "Журнал", "journal"],
  ["products", "Ассортимент", "products"],
  ["staff", "Сотрудники", "staff"],
  ["qr", "QR-код", null],
  ["me", "Мой пароль", null],
];
const can = (p) => ME?.perms.includes(p);

async function boot() {
  try { ME = await api("me"); } catch { showLogin(); return; }
  $("loginView").hidden = true; $("setupView").hidden = true; $("appView").hidden = false;
  $("who").textContent = `${ME.name || ME.login} · ${ME.login}`;
  const tabs = TABS.filter(([id, , p]) => (!p || can(p)) && !(id === "me" && ME.id === 0));
  $("tabs").innerHTML = tabs.map(([id, name]) => `<button role="tab" data-t="${id}" aria-selected="false">${t(name)}</button>`).join("");
  $("fExport").hidden = !can("export");
  $("quick").innerHTML = QUICK.map(([q, d]) => `<button type="button" data-d="${d}">${t(q)}</button>`).join("");
  const want = location.hash.slice(1);
  show(tabs.some((t) => t[0] === want) ? want : tabs[0][0]);
}
$("tabs").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) show(b.dataset.t); });
addEventListener("hashchange", () => { const t = location.hash.slice(1); if (ME && document.querySelector(`[data-t="${t}"]`)) show(t); });

const loaded = {};
function show(id) {
  document.querySelectorAll(".view").forEach((v) => (v.hidden = v.id !== "v-" + id));
  document.querySelectorAll("#tabs button").forEach((b) => b.setAttribute("aria-selected", b.dataset.t === id));
  if (location.hash.slice(1) !== id) history.replaceState(null, "", "#" + id);
  if (id === "journal") loadJournal(true);
  if (id === "products") loadProducts();
  if (id === "staff") loadStaff();
  if (id === "qr" && !loaded.qr) { loaded.qr = 1; drawQr(); }
}

/* ---------- журнал ---------- */
let jRows = [], jTotal = 0, jOpen = null, jTimer = null;
const QUICK = [["Сегодня", 0], ["Вчера", 1], ["7 дней", 7], ["30 дней", 30], ["Всё время", -1]];
$("quick").innerHTML = QUICK.map(([q, d]) => `<button type="button" data-d="${d}">${t(q)}</button>`).join("");
$("quick").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  const d = +b.dataset.d, now = new Date();
  if (d < 0) { $("fFrom").value = ""; $("fTo").value = ""; }
  else if (d === 1) { const y = new Date(now - 864e5); $("fFrom").value = $("fTo").value = ymd(y); }
  else { $("fFrom").value = ymd(new Date(now - (d ? d - 1 : 0) * 864e5)); $("fTo").value = ymd(now); }
  loadJournal(true);
});
["fFrom", "fTo", "fCat", "fBand"].forEach((i) => $(i).addEventListener("change", () => loadJournal(true)));
$("fQ").addEventListener("input", () => { clearTimeout(jTimer); jTimer = setTimeout(() => loadJournal(true), 300); });
$("fReset").onclick = () => { ["fFrom", "fTo", "fCat", "fBand", "fQ"].forEach((i) => ($(i).value = "")); loadJournal(true); };

const qs = () => {
  const p = new URLSearchParams();
  [["from", "fFrom"], ["to", "fTo"], ["category", "fCat"], ["band", "fBand"], ["q", "fQ"]].forEach(([k, i]) => $(i).value.trim() && p.set(k, $(i).value.trim()));
  return p;
};
$("fExport").onclick = () => { const p = qs(); if (I18N.lang === "kk") p.set("lang", "kk"); location.href = "/api/admin/export?" + p; };

async function loadCats() {
  if (loaded.cats) return;
  try {
    const r = await fetch("/api/products").then((x) => x.json());
    const cur = $("fCat").value;
    $("fCat").innerHTML = `<option value="">${t("Все")}</option>` + r.map((g) => `<option>${esc(g.category)}</option>`).join("");
    $("fCat").value = cur; loaded.cats = 1;
  } catch {}
}

async function loadJournal(reset) {
  loadCats();
  const p = qs();
  if (reset) { jRows = []; jOpen = null; }
  p.set("offset", jRows.length); p.set("limit", 50);
  try {
    const [list, st] = await Promise.all([api("checks?" + p), reset ? api("stats?" + qs()) : null]);
    jRows = jRows.concat(list.rows); jTotal = list.total;
    if (st) renderStats(st);
    renderRows();
  } catch (err) { $("jEmpty").hidden = false; $("jEmpty").textContent = err.message; }
}

function renderStats(s) {
  const n = s.total || 0, pct = (x) => (n ? Math.round(((x || 0) / n) * 100) : 0);
  $("stats").innerHTML = [
    ["s-total", n, t("проверок")],
    ["", s.avg ?? "—", t("средний балл")],
    ["", s.good || 0, `${t("хорошо 8–10")} · ${pct(s.good)}%`],
    ["", s.mid || 0, `${t("средне 5–7")} · ${pct(s.mid)}%`],
    ["", s.bad || 0, `${t("плохо 0–4")} · ${pct(s.bad)}%`],
  ].map(([c, b, lbl], i) => `<div class="${c}" style="--c:${["", "var(--tq)", "var(--ok)", "var(--mid)", "var(--bad)"][i]}"><b style="${i > 1 ? "color:" + ["var(--ok)", "var(--mid)", "var(--bad)"][i - 2] : ""}">${esc(b)}</b><span>${esc(lbl)}</span></div>`).join("");
  const maxN = Math.max(1, ...s.byDay.map((d) => d.n));
  $("days").innerHTML = s.byDay.length ? s.byDay.map((d) =>
    `<div class="brow"><span>${esc(fmtDay(d.day))}</span><div class="tr"><i style="width:${(d.n / maxN) * 100}%;background:${color(d.avg)}"></i></div><em>${d.n} · ${esc(d.avg)}</em></div>`).join("")
    : `<p class="empty">${t("Нет данных")}</p>`;
  $("weak").innerHTML = s.byProduct.length ? '<div class="weak">' + s.byProduct.map((r) =>
    `<div class="brow"><span class="nm" title="${esc(r.product)}">${esc(r.product)}</span><em style="color:${color(r.avg)}">${esc(r.avg)}</em><span>${r.n} ${t("пров.")}${r.bad ? ` · <b style="color:var(--bad)">${r.bad} ${t("плох.")}</b>` : ""}</span></div>`).join("") + "</div>"
    : `<p class="empty">${t("Нет данных")}</p>`;
}

function renderRows() {
  $("jCount").textContent = jTotal ? t("показано {a} из {b}", { a: jRows.length, b: jTotal }) : "";
  $("jEmpty").hidden = jRows.length > 0; $("jEmpty").textContent = t("Проверок по этим условиям нет.");
  $("jMore").hidden = jRows.length >= jTotal;
  $("jBody").innerHTML = jRows.map((r) => `<tr class="main" data-id="${r.id}">
    <td>${esc(fmt(r.made_at))}</td><td>${esc(fmt(r.checked_at))}</td>
    <td><b>${esc(r.product)}</b><br><small style="color:var(--mut)">${esc(r.category)}</small></td>
    <td><span class="badge" style="background:${color(r.score)}">${esc(r.score)}</span></td>
    <td>${esc(String(r.weight).replace(".", ","))} ${t("г")} · ${esc(r.size)} ${t("см")}</td><td>${esc(r.fio)}</td>
    <td>${can("delete") ? `<button class="danger" data-del="${r.id}" type="button">${t("удалить")}</button>` : ""}</td></tr>
    ${jOpen === r.id ? `<tr class="det"><td colspan="7">
      <p><b>${t("Внешний вид:")}</b> ${esc(r.look.map((x) => t(x)).join(", ") || "—")}</p>
      <p><b>${t("Вкус:")}</b> ${esc(r.taste.map((x) => t(x)).join(", ") || "—")}</p>
      <p><b>${t("Аромат:")}</b> ${esc(r.smell.map((x) => t(x)).join(", ") || "—")}</p>
      <p><b>${t("Комментарии/предложения:")}</b> ${esc(r.comment || "—")}</p>
      <p style="color:var(--mut)">${t("Запись № {id}, отправлена {d}", { id: r.id, d: esc(new Date(r.created_at).toLocaleString(I18N.lang === "kk" ? "kk-KZ" : "ru-RU")) })}</p></td></tr>` : ""}`).join("");
}
$("jMore").onclick = () => loadJournal(false);
$("jBody").addEventListener("click", async (e) => {
  const del = e.target.closest("[data-del]");
  if (del) {
    const r = jRows.find((x) => x.id === +del.dataset.del);
    await dialog({
      title: t("Удалить запись?"), ok: t("Удалить"), danger: true,
      body: `<p>${esc(r.product)}, ${esc(fmt(r.checked_at))}, ${esc(r.fio)}. ${t("Восстановить будет нельзя.")}</p>`,
      onOk: async () => { await api("checks/" + r.id, { method: "DELETE" }); loadJournal(true); },
    });
    return;
  }
  const tr = e.target.closest("tr.main");
  if (tr) { jOpen = jOpen === +tr.dataset.id ? null : +tr.dataset.id; renderRows(); }
});

/* ---------- ассортимент ---------- */
let CATS = [], PRODS = [];
async function loadProducts() {
  try { const d = await api("products"); CATS = d.categories; PRODS = d.products; renderProducts(); }
  catch (err) { say($("pMsg"), err.message, "err"); }
}
function renderProducts() {
  const sel = $("pCat").value;
  $("pCat").innerHTML = CATS.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("");
  if (sel) $("pCat").value = sel;
  const q = $("pSearch").value.trim().toLowerCase();
  const catOpts = (id) => CATS.map((c) => `<option value="${c.id}"${c.id === id ? " selected" : ""}>${esc(c.name)}</option>`).join("");
  $("pList").innerHTML = CATS.map((c) => {
    const items = PRODS.filter((p) => p.category_id === c.id && (!q || p.name.toLowerCase().includes(q)));
    if (q && !items.length) return "";
    return `<div class="cat"><div class="catHead"><h3>${esc(c.name)} <small>${items.length}</small></h3>
      <button class="ghost" data-crename="${c.id}" type="button">${t("Переименовать")}</button>
      <button class="danger" data-cdel="${c.id}" type="button">${t("удалить")}</button></div>
      ${items.map((p) => `<div class="prod${p.active ? "" : " off"}">
        <span class="nm">${esc(p.name)}</span>${p.active ? "" : `<span class="tag">${t("скрыто из опросника")}</span>`}
        <select data-pmove="${p.id}" aria-label="${t("Категория")}">${catOpts(p.category_id)}</select>
        <button class="ghost" data-prename="${p.id}" type="button">${t("Изменить")}</button>
        <button class="ghost" data-ptoggle="${p.id}" type="button">${p.active ? t("Скрыть") : t("Показать")}</button>
        <button class="danger" data-pdel="${p.id}" type="button">${t("удалить")}</button></div>`).join("")}</div>`;
  }).join("") || `<p class="empty">${t("Ничего не найдено")}</p>`;
}
$("pSearch").addEventListener("input", renderProducts);
$("pAdd").addEventListener("submit", async (e) => {
  e.preventDefault();
  try { await api("products", { method: "POST", body: { name: $("pName").value, category_id: +$("pCat").value } }); say($("pMsg"), "✓ " + t("Добавлено:") + " " + $("pName").value, "ok"); $("pName").value = ""; loaded.cats = 0; loadProducts(); }
  catch (err) { say($("pMsg"), err.message, "err"); }
});
$("cAdd").addEventListener("submit", async (e) => {
  e.preventDefault();
  try { await api("categories", { method: "POST", body: { name: $("cName").value } }); say($("pMsg"), "✓ " + t("Категория добавлена"), "ok"); $("cName").value = ""; loaded.cats = 0; loadProducts(); }
  catch (err) { say($("pMsg"), err.message, "err"); }
});
$("pList").addEventListener("change", async (e) => {
  const s = e.target.closest("[data-pmove]"); if (!s) return;
  try { await api("products/" + s.dataset.pmove, { method: "PATCH", body: { category_id: +s.value } }); loadProducts(); }
  catch (err) { say($("pMsg"), err.message, "err"); }
});
$("pList").addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b) return;
  const d = b.dataset;
  if (d.ptoggle) {
    const p = PRODS.find((x) => x.id === +d.ptoggle);
    try { await api("products/" + p.id, { method: "PATCH", body: { active: !p.active } }); loadProducts(); } catch (err) { say($("pMsg"), err.message, "err"); }
  }
  if (d.prename) {
    const p = PRODS.find((x) => x.id === +d.prename);
    await dialog({ title: t("Изменить название"), ok: t("Сохранить"), body: `<label class="f"><span>${t("Название")}</span><input id="dIn" value="${esc(p.name)}"></label>`,
      onOk: async () => { await api("products/" + p.id, { method: "PATCH", body: { name: $("dIn").value } }); loadProducts(); } });
  }
  if (d.pdel) {
    const p = PRODS.find((x) => x.id === +d.pdel);
    await dialog({ title: t("Удалить изделие?"), ok: t("Удалить"), danger: true,
      body: `<p>«${esc(p.name)}» ${t("пропадёт из списка. Старые записи журнала сохранятся. Если изделие временно не выпускается, лучше нажать «Скрыть».")}</p>`,
      onOk: async () => { await api("products/" + p.id, { method: "DELETE" }); loadProducts(); } });
  }
  if (d.crename) {
    const c = CATS.find((x) => x.id === +d.crename);
    await dialog({ title: t("Переименовать категорию"), ok: t("Сохранить"), body: `<label class="f"><span>${t("Название")}</span><input id="dIn" value="${esc(c.name)}"></label>`,
      onOk: async () => { await api("categories/" + c.id, { method: "PATCH", body: { name: $("dIn").value } }); loaded.cats = 0; loadProducts(); } });
  }
  if (d.cdel) {
    const c = CATS.find((x) => x.id === +d.cdel);
    await dialog({ title: t("Удалить категорию?"), ok: t("Удалить"), danger: true, body: `<p>«${esc(c.name)}». ${t("Удалить можно только пустую категорию.")}</p>`,
      onOk: async () => { await api("categories/" + c.id, { method: "DELETE" }); loaded.cats = 0; loadProducts(); } });
  }
});

/* ---------- сотрудники ---------- */
let USERS = [];
const permBoxes = (prefix, selected = []) => Object.entries(ME.allPerms).map(([k, label]) => {
  const mine = can(k);
  return `<label${mine ? "" : ` title="${t("Этого права нет у вас")}"`}><input type="checkbox" name="${prefix}" value="${k}"${selected.includes(k) ? " checked" : ""}${mine ? "" : " disabled"}> ${esc(t(label))}</label>`;
}).join("");
const genPass = () => {
  const a = "abcdefghjkmnpqrstuvwxyz23456789", r = crypto.getRandomValues(new Uint8Array(8));
  return [...r].map((x) => a[x % a.length]).join("");
};
$("uGen").onclick = () => { $("uPass").value = genPass(); };

async function loadStaff() {
  $("uPerms").innerHTML = `<legend>${t("Права доступа")}</legend>` + permBoxes("np", ["journal"]);
  try { USERS = await api("users"); renderStaff(); } catch (err) { say($("uMsg"), err.message, "err"); }
}
function renderStaff() {
  $("uCount").textContent = USERS.length ? `${USERS.length}` : "";
  $("uList").innerHTML = USERS.length ? USERS.map((u) => `<div class="user${u.active ? "" : " off"}">
    <span class="av" aria-hidden="true">${esc((u.name || u.login).trim().charAt(0).toUpperCase())}</span><div><h3>${esc(u.name)}${u.is_super ? ` <span class="tag">${t("главный администратор")}</span>` : ""}${u.active ? "" : ' <span class="tag">заблокирован</span>'}</h3><div class="lg">логин: ${esc(u.login)}</div>
    <div class="pl">${u.perms.length ? u.perms.map((p) => `<span>${esc(t(ME.allPerms[p]))}</span>`).join("") : `<span style="background:var(--line);color:var(--mut)">${t("без прав")}</span>`}</div></div>
    ${u.is_super ? "" : `<div class="acts"><button class="ghost" data-uedit="${u.id}" type="button">${t("Права и ФИО")}</button>
      <button class="ghost" data-upass="${u.id}" type="button">${t("Новый пароль")}</button>
      <button class="ghost" data-ublock="${u.id}" type="button">${u.active ? t("Заблокировать") : t("Разблокировать")}</button>
      <button class="danger" data-udel="${u.id}" type="button">${t("удалить")}</button></div>`}</div>`).join("")
    : `<p class="empty">${t("Сотрудников пока нет. Создайте первого выше.")}</p>`;
}
$("uAdd").addEventListener("submit", async (e) => {
  e.preventDefault();
  const perms = [...document.querySelectorAll("input[name=np]:checked")].map((x) => x.value);
  const login = $("uLogin").value.trim().toLowerCase(), pass = $("uPass").value;
  try {
    await api("users", { method: "POST", body: { name: $("uName").value, login, password: pass, perms } });
    say($("uMsg"), "✓ " + t("Создан. Передайте сотруднику: логин «{l}», пароль «{p}», ссылка {u}", { l: login, p: pass, u: location.origin + "/admin" }), "ok");
    $("uName").value = $("uLogin").value = $("uPass").value = "";
    loadStaff();
  } catch (err) { say($("uMsg"), err.message, "err"); }
});
$("uList").addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b) return;
  const d = b.dataset, u = USERS.find((x) => x.id === +(d.uedit || d.upass || d.ublock || d.udel));
  if (!u) return;
  if (d.uedit) {
    await dialog({ title: t("Права сотрудника"), ok: t("Сохранить"),
      body: `<label class="f"><span>${t("Ф.И.О.")}</span><input id="dName" value="${esc(u.name)}"></label><fieldset class="perms"><legend>${t("Права доступа")}</legend>${permBoxes("ep", u.perms)}</fieldset>`,
      onOk: async () => {
        const perms = [...document.querySelectorAll("input[name=ep]:checked")].map((x) => x.value);
        await api("users/" + u.id, { method: "PATCH", body: { name: $("dName").value, perms } }); loadStaff();
      } });
  }
  if (d.upass) {
    const np = genPass();
    await dialog({ title: t("Новый пароль для {n}", { n: u.name }), ok: t("Сохранить пароль"),
      body: `<label class="f"><span>${t("Пароль (мин. 6 символов)")}</span><input id="dPass" value="${np}" autocomplete="new-password"></label><p class="hint">${t("Сотрудник выйдет со всех устройств. Передайте ему новый пароль.")}</p>`,
      onOk: async () => { await api("users/" + u.id, { method: "PATCH", body: { password: $("dPass").value } }); say($("uMsg"), "✓ " + t("Новый пароль для «{l}»: {p}", { l: u.login, p: $("dPass").value }), "ok"); loadStaff(); } });
  }
  if (d.ublock) {
    try { await api("users/" + u.id, { method: "PATCH", body: { active: !u.active } }); loadStaff(); } catch (err) { say($("uMsg"), err.message, "err"); }
  }
  if (d.udel) {
    await dialog({ title: t("Удалить сотрудника?"), ok: t("Удалить"), danger: true, body: `<p>${esc(u.name)} (${esc(u.login)}) ${t("больше не сможет войти. Его проверки в журнале останутся.")}</p>`,
      onOk: async () => { await api("users/" + u.id, { method: "DELETE" }); loadStaff(); } });
  }
});

/* ---------- мой пароль ---------- */
$("meForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try { await api("password", { method: "POST", body: { old: $("meOld").value, password: $("meNew").value } }); $("meOld").value = $("meNew").value = ""; say($("meMsg"), "✓ " + t("Пароль изменён"), "ok"); }
  catch (err) { say($("meMsg"), err.message, "err"); }
});

/* ---------- QR ---------- */
const surveyUrl = location.origin + "/";
$("qrLink").href = surveyUrl; $("qrLink").textContent = surveyUrl;
$("adminLink").textContent = location.origin + "/admin";
const logo = new Image(); logo.src = "/assets/logo.png";

function drawQr() {
  const c = $("qrCanvas"), g = c.getContext("2d"), W = c.width, H = c.height;
  const paint = () => {
    g.fillStyle = "#03b2c0"; g.fillRect(0, 0, W, H);
    g.fillStyle = "#ffffff";
    const r = 60, x0 = 90, y0 = 470, w = W - 180, h = 1080;
    g.beginPath(); g.roundRect(x0, y0, w, h, r); g.fill();
    if (logo.complete && logo.naturalWidth) { const lw = 520, lh = lw * logo.naturalHeight / logo.naturalWidth; g.drawImage(logo, (W - lw) / 2, 20, lw, lh); }
    g.fillStyle = "#4a3826"; g.textAlign = "center";
    g.font = "900 78px Nunito, sans-serif"; g.fillText(t("Бракераж продукции"), W / 2, y0 + 120);
    g.font = "700 40px Nunito, sans-serif"; g.fillText(t("Наведите камеру телефона на код"), W / 2, y0 + 185);
    const qr = qrcode(0, "M"); qr.addData(surveyUrl); qr.make();
    const n = qr.getModuleCount(), size = 700, cell = Math.floor(size / n), real = cell * n;
    const qx = (W - real) / 2, qy = y0 + 240;
    g.fillStyle = "#3b2c1e";
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (qr.isDark(i, j)) g.fillRect(qx + j * cell, qy + i * cell, cell, cell);
    g.fillStyle = "#4a3826"; g.font = "700 34px Nunito, sans-serif";
    g.fillText(surveyUrl.replace(/^https?:\/\//, "").replace(/\/$/, ""), W / 2, y0 + h - 50);
    g.fillStyle = "#ffffff"; g.font = "800 44px Nunito, sans-serif";
    g.fillText("Тәп-тәтті · bakery & cafe", W / 2, H - 90);
  };
  paint();
  logo.onload = paint;
  Promise.all(["900 78px Nunito", "700 40px Nunito", "800 44px Nunito"].map((f) => document.fonts?.load(f))).then(paint).catch(() => {});
}
$("qrDl").onclick = () => { const a = document.createElement("a"); a.href = $("qrCanvas").toDataURL("image/png"); a.download = "QR-brakerazh.png"; a.click(); };
$("qrPrint").onclick = () => { $("printArea").innerHTML = `<img src="${$("qrCanvas").toDataURL("image/png")}" alt="">`; setTimeout(() => print(), 100); };
$("qrCopy").onclick = async () => { try { await navigator.clipboard.writeText(surveyUrl); $("qrCopy").textContent = t("Скопировано") + " ✓"; } catch { $("qrCopy").textContent = t("Не удалось"); } setTimeout(() => ($("qrCopy").textContent = t("Копировать ссылку")), 2000); };

// подписи колонок для мобильной таблицы
new MutationObserver(() => {
  for (const c of document.querySelectorAll(".stack td:not([data-l])")) {
    let i = 0, p = c; while ((p = p.previousElementSibling)) i += p.colSpan;
    c.dataset.l = c.closest("table").rows[0].cells[i]?.textContent || "";
  }
}).observe(document.body, { childList: true, subtree: true });

I18N.onChange(() => {
  if (!ME) return;
  const cur = document.querySelector("#tabs [aria-selected=true]")?.dataset.t;
  const tabs = TABS.filter(([id, , p]) => (!p || can(p)) && !(id === "me" && ME.id === 0));
  $("tabs").innerHTML = tabs.map(([id, name]) => `<button role="tab" data-t="${id}" aria-selected="${id === cur}">${t(name)}</button>`).join("");
  $("quick").innerHTML = QUICK.map(([q, d]) => `<button type="button" data-d="${d}">${t(q)}</button>`).join("");
  if (ME.id !== 0 || true) $("who").textContent = `${ME.name || ME.login} · ${ME.login}`;
  loaded.cats = 0; loaded.qr = 0;
  if (cur) show(cur);
});
boot();
}
