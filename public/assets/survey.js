{
const GROUPS = [
  ["look", "Внешний вид (текстура и цвет)", ["Гладкая", "Шершавая", "Ровная", "Неравномерная", "Свежий", "Жирная", "Маслянистая", "Воздушная", "Твёрдая", "Мягкая"]],
  ["taste", "Вкус", ["Кисловатый", "Сладковатый", "Сухой (текстура)", "Маслянистый (жирный вкус)", "Ягодный", "Шоколадный", "Ореховый", "Солёный", "Нейтральный", "Горький"]],
  ["smell", "Аромат", ["Сладкий", "Гнилой", "Кислый", "Лёгкий", "Без запаха", "Молочный", "Резкий", "Свежий", "Фруктовый", "Мясной"]],
];
const $ = (i) => document.getElementById(i);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = (n) => String(n).padStart(2, "0");
const localNow = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };

let PRODUCTS = [];
let cat = "Все", active = -1;

$("score").innerHTML = [...Array(11).keys()].map((n) => `<label><input type="radio" name="score" id="s${n}" value="${n}"><span>${n}</span></label>`).join("");
$("cols").innerHTML = GROUPS.map(([k, title, opts]) => `<div><h3 data-i18n>${esc(title)}</h3><div class="opts">${opts.map((o, j) =>
  `<label class="chk"><input type="checkbox" id="${k}${j}" value="${esc(o)}"><span data-i18n>${esc(o)}</span></label>`).join("")}</div>
  <input class="other" id="${k}Other" placeholder="Другое (свой вариант)" data-i18n-ph></div>`).join("");
I18N.apply($("cols"));

// ФИО запоминается на этом устройстве
try { $("fio").value = localStorage.getItem("tt_fio") || ""; } catch {}
$("checked").value = localNow();

function renderCats() {
  $("cats").innerHTML = ["Все", ...PRODUCTS.map((p) => p.category)].map((c) =>
    `<button type="button" aria-pressed="${c === cat}" data-c="${esc(c)}">${esc(c === "Все" ? t("Все") : c)}</button>`).join("");
}
fetch("/api/products").then((r) => r.json()).then((d) => { PRODUCTS = Array.isArray(d) ? d : []; renderCats(); updatePicked(); })
  .catch(() => { $("msg").textContent = t("Не удалось загрузить ассортимент. Обновите страницу."); $("msg").className = "msg err"; });

const pin = $("product"), plist = $("plist");
const allNames = () => PRODUCTS.flatMap((p) => p.items);
let typing = false; // фильтр по тексту работает, только пока человек печатает
function renderList() {
  const q = typing ? pin.value.trim().toLowerCase() : "";
  let html = "", k = 0;
  for (const { category, items } of PRODUCTS) {
    if (cat !== "Все" && category !== cat) continue;
    const m = items.filter((x) => !q || x.toLowerCase().includes(q));
    if (!m.length) continue;
    html += `<h4>${esc(category)}</h4>` + m.map((x) => `<div role="option" data-v="${esc(x)}" data-k="${k++}" aria-selected="${k - 1 === active}">${esc(x)}</div>`).join("");
  }
  plist.innerHTML = html || `<p style="color:var(--mut);margin:0;padding:12px 14px">${t("Ничего не найдено")}</p>`;
}
const open = (o) => { plist.classList.toggle("open", o); pin.setAttribute("aria-expanded", o); };
// кнопка «×» — очистить поле одним касанием
const clr = $("pclear");
const clearBtn = () => { clr.hidden = !pin.value; };
clr.addEventListener("click", () => { pin.value = ""; typing = false; updatePicked(); clearBtn(); renderList(); open(true); plist.scrollTop = 0; pin.focus(); });
function updatePicked() {
  const ok = allNames().includes(pin.value.trim());
  $("picked").textContent = ok ? "✓ " + t("Выбрано:") + " " + pin.value.trim() : "";
}
pin.addEventListener("focus", () => {
  active = -1; typing = !allNames().includes(pin.value.trim()) && !!pin.value.trim();
  renderList(); open(true);
  if (!typing && pin.value) setTimeout(() => pin.select(), 0); // новый ввод сразу заменит выбранное
});
pin.addEventListener("input", () => { active = -1; typing = true; renderList(); open(true); updatePicked(); clearBtn(); });
pin.addEventListener("keydown", (e) => {
  const opts = [...plist.querySelectorAll("[data-v]")];
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    active = Math.max(0, Math.min(opts.length - 1, active + (e.key === "ArrowDown" ? 1 : -1)));
    renderList(); plist.querySelector(`[data-k="${active}"]`)?.scrollIntoView({ block: "nearest" });
  } else if (e.key === "Enter" && plist.classList.contains("open")) {
    e.preventDefault();
    if (opts[active]) pick(opts[active].dataset.v); else if (opts.length === 1) pick(opts[0].dataset.v);
  } else if (e.key === "Escape" || e.key === "Tab") open(false);
});
// Выбор — только по настоящему нажатию, а не при прокрутке списка пальцем
let down = null;
plist.addEventListener("mousedown", (e) => e.preventDefault()); // мышь: поле не теряет фокус
plist.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY, top: plist.scrollTop, el: e.target.closest("[data-v]") }; });
// click приходит на сам пункт (а не «проваливается» на то, что под списком), и браузер не шлёт его после прокрутки
plist.addEventListener("click", (e) => {
  const d = down; down = null;
  const el = e.target.closest("[data-v]");
  if (!el) return;
  if (d && (Math.abs(e.clientX - d.x) > 10 || Math.abs(e.clientY - d.y) > 10 || Math.abs(plist.scrollTop - d.top) > 4)) return;
  e.preventDefault(); e.stopPropagation();
  pick(el.dataset.v);
});
plist.addEventListener("pointercancel", () => { down = null; }); // браузер начал прокрутку
// Закрываем список только при касании вне поля и списка
document.addEventListener("pointerdown", (e) => { if (!e.target.closest(".combo")) open(false); });
function pick(v) {
  pin.value = v; typing = false; open(false); updatePicked(); clearBtn(); pin.blur(); setShape(shapeFor(v)); // клавиатура прячется, календарь сам не открывается
}
$("cats").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  cat = b.dataset.c; typing = false; active = -1; renderCats(); renderList(); open(true); plist.scrollTop = 0;
});

const msg = (t, c) => { $("msg").textContent = t; $("msg").className = "msg " + (c || ""); };

// числа: принимаем и запятую, и точку (на iPhone в русской раскладке — запятая)
const num = (v) => { const n = parseFloat(String(v).replace(",", ".").replace(/[^\d.]/g, "")); return isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null; };
const fmtN = (n) => String(n).replace(".", ",");
const shape = () => (document.querySelector("input[name=shape]:checked") || {}).value || "lw";
function setShape(v) { $(v === "d" ? "shapeD" : "shapeLW").checked = true; document.querySelector(".sizeBox").dataset.shape = v; }
// размер сохраняется строкой: «Ø 18 · h 6» или «10 × 25 · h 6»
function sizeText() {
  const h = num($("hei").value), tail = h ? ` · h ${fmtN(h)}` : "";
  if (shape() === "d") { const d = num($("dia").value); return d ? `Ø ${fmtN(d)}${tail}` : ""; }
  const l = num($("len").value), w = num($("wid").value);
  return l && w ? `${fmtN(l)} × ${fmtN(w)}${tail}` : "";
}
document.querySelectorAll("input[name=shape]").forEach((r) => r.addEventListener("change", () => {
  setShape(r.value); try { localStorage.setItem("tt_shape", r.value); } catch {}
}));
// торты обычно меряют по диаметру — подставляем это автоматически
const shapeFor = (product) => {
  const g = PRODUCTS.find((x) => x.items.includes(product));
  if (g && /торт/i.test(g.category)) return "d";
  try { return localStorage.getItem("tt_shape") || "lw"; } catch { return "lw"; }
};
// введённые запятые/точки — только цифры и один разделитель
["weight", "dia", "len", "wid", "hei"].forEach((id) => $(id).addEventListener("input", (e) => {
  const v = e.target.value.replace(/[^\d.,]/g, "").replace(/([.,].*)[.,]/g, "$1");
  if (v !== e.target.value) e.target.value = v;
}));
setShape(shapeFor(""));

function collect() {
  const g = {};
  for (const [k] of GROUPS) {
    g[k] = [...document.querySelectorAll(`#cols input[id^=${k}]:checked`)].map((x) => x.value);
    const o = $(k + "Other").value.trim(); if (o) g[k].push(o);
  }
  const sc = document.querySelector("input[name=score]:checked");
  return {
    product: pin.value.trim(), made_at: $("made").value, checked_at: $("checked").value,
    score: sc ? +sc.value : null, weight: num($("weight").value), size: sizeText(),
    look: g.look, taste: g.taste, smell: g.smell, comment: $("comment").value.trim(), fio: $("fio").value.trim(),
    website: $("website").value,
  };
}
function problems(r) {
  const p = [];
  if (!allNames().includes(r.product)) p.push("наименование из списка");
  if (!r.made_at) p.push("время изготовления");
  if (!r.checked_at) p.push("время снятия бракеража");
  if (r.made_at && r.checked_at && r.checked_at < r.made_at) p.push("бракераж не может быть раньше изготовления");
  if (r.score === null) p.push("балл");
  if (!(r.weight > 0)) p.push("вес");
  if (!r.size) p.push("размер");
  if (!r.fio) p.push("Ф.И.О.");
  return p.map((x) => t(x));
}

function resetForm() {
  const fio = $("fio").value;
  const sh = shape();
  $("form").reset(); $("fio").value = fio; $("checked").value = localNow(); setShape(sh);
  cat = "Все"; typing = false; renderCats(); updatePicked(); clearBtn(); msg("");
}
$("clear").onclick = resetForm;

$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const r = collect(), p = problems(r);
  if (p.length) { msg(t("Заполните:") + " " + p.join(", "), "err"); return; }
  msg(t("Сохраняю…")); $("save").disabled = true;
  try {
    const res = await fetch("/api/checks", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(r) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(t(d.error || "Ошибка сохранения"));
    try { localStorage.setItem("tt_fio", r.fio); } catch {}
    $("doneText").textContent = `${r.product} · ${t("балл")} ${r.score}`;
    $("form").style.display = "none"; $("done").classList.add("show"); window.scrollTo({ top: 0 });
  } catch (err) {
    msg(err.message === "Failed to fetch" || err.message === "Load failed" ? t("Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.") : err.message, "err");
  } finally { $("save").disabled = false; }
});
I18N.onChange(() => { renderCats(); updatePicked(); if (plist.classList.contains("open")) renderList(); msg(""); });
$("again").onclick = () => { resetForm(); $("done").classList.remove("show"); $("form").style.display = ""; pin.focus(); };
}
