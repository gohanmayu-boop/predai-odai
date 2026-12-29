import { getStore } from '@netlify/blobs';

export const config = { path: '/api/:action' };

// true にすると、運営が「OK」を押した話題だけが抽選対象になる
const REQUIRE_APPROVAL = false;
const MAX_TOPICS = 1000;

const json = (data, status = 200) =>
  Response.json(data, { status, headers: { 'cache-control': 'no-store' } });

export default async (req, context) => {
  const { action } = context.params;
  const store = getStore({ name: 'topics', consistency: 'strong' });
  const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
  const all = async () => {
    const { blobs } = await store.list();
    const items = await Promise.all(blobs.map(b => store.get(b.key, { type: 'json' })));
    return items.filter(Boolean).sort((a, b) => b.at - a.at);
  };

  if (action === 'post' && req.method === 'POST') {
    const topic = String(body.topic ?? '').trim().slice(0, 60);
    const name = String(body.name ?? '').trim().slice(0, 20);
    if (!topic) return json({ error: '話題を入力してください' }, 400);
    if ((await store.list()).blobs.length >= MAX_TOPICS) return json({ error: '受付上限に達しました' }, 429);
    const id = crypto.randomUUID();
    await store.setJSON(id, { id, topic, name, at: Date.now(), status: REQUIRE_APPROVAL ? '確認待ち' : 'OK' });
    return json({ ok: true });
  }

  // ここから下は運営だけ
  const key = process.env.HOST_KEY;
  if (!key || req.headers.get('x-host-key') !== key) return json({ error: 'キーが違います' }, 401);

  if (action === 'list') return json(await all());

  if (action === 'status' && req.method === 'POST') {
    if (!['OK', '非表示'].includes(body.status)) return json({ error: '不明な状態' }, 400);
    const item = await store.get(String(body.id), { type: 'json' });
    if (item) await store.setJSON(item.id, { ...item, status: body.status });
    return json({ ok: true });
  }

  if (action === 'draw' && req.method === 'POST') {
    const pool = (await all()).filter(t => t.status === 'OK');
    if (!pool.length) return json({ pick: null });
    const pick = pool[Math.floor(Math.random() * pool.length)];
    await store.setJSON(pick.id, { ...pick, status: '使用済' });
    return json({ pick, others: pool.slice(0, 20).map(t => t.topic) });
  }

  return json({ error: 'not found' }, 404);
};
