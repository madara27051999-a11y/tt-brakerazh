import { ensureSchema, json, fail, readJson, checkOrigin, HttpError, rateLimit, clientIp, str, strList } from "../../lib/util.js";

const DT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

// Приём заполненного опросника — доступно всем без входа
export async function onRequestPost({ request, env }) {
  try {
    checkOrigin(request);
    await ensureSchema(env);
    const b = await readJson(request);
    if (b.website) return json({ ok: true }); // ловушка для ботов

    if (!(await rateLimit(env, "post:" + clientIp(request), 60, 10 * 60 * 1000)))
      return fail(429, "Слишком много отправок. Подождите несколько минут.");

    const product = str(b.product, 150);
    const madeAt = str(b.made_at, 16);
    const checkedAt = str(b.checked_at, 16);
    const score = Number(b.score);
    const weight = Number(b.weight);
    const size = str(b.size, 40);
    const fio = str(b.fio, 120);

    const errors = [];
    const row = product
      ? await env.DB.prepare(
          `SELECT c.name AS category FROM products p JOIN categories c ON c.id = p.category_id
            WHERE p.name = ? AND p.active = 1`
        ).bind(product).first()
      : null;
    if (!row) errors.push("наименование из списка");
    if (!DT.test(madeAt)) errors.push("дату и время изготовления");
    if (!DT.test(checkedAt)) errors.push("дату и время снятия бракеража");
    if (DT.test(madeAt) && DT.test(checkedAt) && checkedAt < madeAt) errors.push("время бракеража позже изготовления");
    if (!Number.isInteger(score) || score < 0 || score > 10) errors.push("балл от 0 до 10");
    if (b.weight === "" || b.weight == null || !isFinite(weight) || weight <= 0 || weight > 100000) errors.push("вес");
    if (!size) errors.push("размер");
    if (!fio) errors.push("ФИО");
    if (errors.length) return fail(400, "Проверьте: " + errors.join(", "));

    await env.DB.prepare(
      `INSERT INTO checks (product, category, made_at, checked_at, score, weight, size, look, taste, smell, comment, fio, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      product, row.category, madeAt, checkedAt, score, weight, size,
      JSON.stringify(strList(b.look)), JSON.stringify(strList(b.taste)), JSON.stringify(strList(b.smell)),
      str(b.comment, 2000), fio, new Date().toISOString()
    ).run();

    return json({ ok: true });
  } catch (e) {
    if (e instanceof HttpError) return fail(e.status, e.message);
    console.error(e);
    return fail(500, "Ошибка сервера");
  }
}
