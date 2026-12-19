import { ensureSchema, json } from "../../lib/util.js";

// Ассортимент для опросника (только активные позиции)
export async function onRequestGet({ env }) {
  await ensureSchema(env);
  const { results } = await env.DB.prepare(
    `SELECT c.name AS category, p.name AS product
       FROM products p JOIN categories c ON c.id = p.category_id
      WHERE p.active = 1
      ORDER BY c.sort, c.id, p.sort, p.id`
  ).all();
  const groups = [];
  for (const r of results) {
    let g = groups[groups.length - 1];
    if (!g || g.category !== r.category) groups.push((g = { category: r.category, items: [] }));
    g.items.push(r.product);
  }
  return json(groups, 200, { "cache-control": "public, max-age=60" });
}
