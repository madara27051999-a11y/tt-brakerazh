// Переключение языка: русский (исходный текст) / қазақша (словарь KK из i18n-kk.js)
{
  let lang = "ru";
  try { lang = localStorage.getItem("tt_lang") === "kk" ? "kk" : "ru"; } catch {}
  const subs = [];
  const fill = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? "")) : s);
  const t = (s, v) => fill(lang === "kk" && window.KK && KK[s] != null ? KK[s] : s, v);

  function apply(root = document) {
    root.querySelectorAll("[data-i18n]").forEach((el) => {
      if (el.dataset.ru === undefined) el.dataset.ru = el.textContent.trim();
      el.textContent = t(el.dataset.ru);
    });
    root.querySelectorAll("[data-i18n-ph]").forEach((el) => {
      if (el.dataset.ruPh === undefined) el.dataset.ruPh = el.placeholder;
      el.placeholder = t(el.dataset.ruPh);
    });
    root.querySelectorAll("[data-i18n-label]").forEach((el) => {
      if (el.dataset.ruLabel === undefined) el.dataset.ruLabel = el.getAttribute("aria-label") || "";
      el.setAttribute("aria-label", t(el.dataset.ruLabel));
    });
    if (root === document) {
      const ti = document.querySelector("title");
      if (ti.dataset.ru === undefined) ti.dataset.ru = ti.textContent;
      document.title = t(ti.dataset.ru);
      document.documentElement.lang = lang === "kk" ? "kk" : "ru";
      document.querySelectorAll(".lang button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.lang === lang));
    }
  }

  function set(l) {
    lang = l === "kk" ? "kk" : "ru";
    try { localStorage.setItem("tt_lang", lang); } catch {}
    apply();
    subs.forEach((f) => { try { f(lang); } catch (e) { console.error(e); } });
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest(".lang button[data-lang]");
    if (b) set(b.dataset.lang);
  });

  window.I18N = { t, apply, set, get lang() { return lang; }, onChange: (f) => subs.push(f) };
  window.t = t;
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => apply());
  else apply();
}
