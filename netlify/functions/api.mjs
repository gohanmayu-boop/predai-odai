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
  const state = getStore({ name: 'state', consistency: 'strong' });
  const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
  const all = async () => {
    const { blobs } = await store.list();
    const items = await Promise.all(blobs.map(b => store.get(b.key, { type: 'json' })));
    return items.filter(Boolean).sort((a, b) => b.at - a.at);
  };

  if (action === 'post' && req.method === 'POST') {
    const topic = String(body.topic ?? '').trim().slice(0, 60);
    const name = String(body.name ?? '').trim().slice(0, 60);
    if (!topic) return json({ error: '話題を入力してください' }, 400);
    if (!name) return json({ error: 'ChatWork名を入力してください' }, 400);
    if ((await store.list()).blobs.length >= MAX_TOPICS) return json({ error: '受付上限に達しました' }, 429);
    const id = crypto.randomUUID();
    await store.setJSON(id, { id, topic, name, at: Date.now(), status: REQUIRE_APPROVAL ? '確認待ち' : 'OK' });
    return json({ ok: true });
  }

  // Zoom表示画面が読む「いま映すお題」(キー不要)
  if (action === 'current') return json((await state.get('current', { type: 'json' })) ?? {});

  // ここから下は運営画面が使う(合言葉なし)
  if (action === 'list') return json(await all());

  if (action === 'status' && req.method === 'POST') {
    if (!['OK', '非表示'].includes(body.status)) return json({ error: '不明な状態' }, 400);
    const item = await store.get(String(body.id), { type: 'json' });
    if (item) await store.setJSON(item.id, { ...item, status: body.status });
    return json({ ok: true });
  }

  if (action === 'draw' && req.method === 'POST') {
    const items = await all();
    const pool = items.filter(t => t.status === 'OK');
    // id があれば運営が選んだ話題、なければランダム
    const pick = body.id
      ? items.find(t => t.id === body.id && ['OK', '使用済'].includes(t.status))
      : pool[Math.floor(Math.random() * pool.length)];
    if (!pick) return json({ pick: null });
    // シャッフル演出に流す候補(非表示・確認待ちは含めない)
    const others = items.filter(t => ['OK', '使用済'].includes(t.status))
      .map(t => t.topic).sort(() => Math.random() - 0.5).slice(0, 20);
    while (others.length < 4) others.push('？？？');
    await store.setJSON(pick.id, { ...pick, status: '使用済' });
    const current = { drawId: crypto.randomUUID(), topic: pick.topic, name: pick.name, others };
    await state.setJSON('current', current);
    return json({ pick: current });
  }

  if (action === 'clear' && req.method === 'POST') {
    await state.setJSON('current', {});
    return json({ ok: true });
  }

  return json({ error: 'not found' }, 404);
};
