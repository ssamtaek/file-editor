import { DurableObject } from 'cloudflare:workers';
import { ask, PRIVATE } from './ask.js';

/* 연결 방: 한 방에 PC 한 대와 휴대폰 한 대만 들어옵니다. 연결 정보를 주고받게 하고, 직접 연결이 안 되면 암호화된 조각을 넘겨줍니다. 파일은 저장하지 않습니다. */
const WAIT = 3 * 60e3 + 5e3, LIFE = 2 * 3600e3, MAX_LEN = 16384, MAX_MSG = 3000, MAX_BACK = 300, MAX_PART = 300e3, BASE = 200e6, TOP = 10e9, SLACK = 1.075, STEP = 16e6, ROLES = ['pc', 'phone'];
const originOk = (req, env) => { const o = req.headers.get('Origin') || ''; return env.ORIGINS.split(',').includes(o); };

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/') return new Response('file-editor-connect', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    // 탭을 닫거나 새로 고칠 때 브라우저가 마지막으로 보내는 종료 알림
    if (url.pathname === '/bye' && req.method === 'POST') { const id = url.searchParams.get('id') || ''; if (!originOk(req, env) || !/^[A-Za-z0-9_-]{22}$/.test(id) || !ROLES.includes(url.searchParams.get('role'))) return new Response('forbidden', { status: 403 }); return env.ROOM.get(env.ROOM.idFromName(id)).fetch(req); }
    if (url.pathname === '/ask' && req.method === 'POST') return answer(req, env);
    if (url.pathname !== '/room') return new Response('not found', { status: 404 });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
    if (!originOk(req, env)) return new Response('forbidden', { status: 403 });
    const id = url.searchParams.get('id') || '', role = url.searchParams.get('role');
    if (!/^[A-Za-z0-9_-]{22}$/.test(id) || !ROLES.includes(role)) return new Response('bad request', { status: 400 });
    const { success } = await env.RATE.limit({ key: req.headers.get('CF-Connecting-IP') || 'unknown' }); if (!success) return new Response('slow down', { status: 429 });
    return env.ROOM.get(env.ROOM.idFromName(id)).fetch(req);
  },
};

/* 챗봇 질문 하나에 답합니다. 하루 횟수는 중계와 따로 세고, 질문과 답은 기록하지 않습니다. */
async function answer(req, env) {
  const say = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'access-control-allow-origin': req.headers.get('Origin') || '', vary: 'Origin' } });
  if (!originOk(req, env)) return new Response('forbidden', { status: 403 });
  if (!env.AI) return say({ why: 'off' }, 503); const text = await req.text(); if (text.length > 2000) return say({ why: 'long' }, 413); let m; try { m = JSON.parse(text); } catch { return say({ why: 'bad' }, 400); }
  const q = typeof m?.q === 'string' ? m.q.trim() : ''; if (!q || q.length > 200) return say({ why: 'bad' }, 400); if (PRIVATE.test(q)) return say({ why: 'private' }, 400);
  const ip = req.headers.get('CF-Connecting-IP') || 'unknown', { success } = await env.RATE.limit({ key: 'ask:' + ip }); if (!success) return say({ why: 'slow' }, 429);
  const ok = await env.METER.get(env.METER.idFromName('ask')).take(await digest(ip + new Date().toISOString().slice(0, 10)), +env.ASK_DAY_MAX, +env.ASK_IP_DAY_MAX); if (ok !== 'ok') return say({ why: 'day' }, 429);
  try { const a = await ask(env.AI, { q, last: m.last, lang: m.lang }); return a.r || a.f.length ? say(a) : say({ why: 'empty' }, 502); }
  catch (e) { const t = String(e?.message || e); return say({ why: /neuron|allocation|limit|quota|4006|3036/i.test(t) ? 'day' : 'fail' }, 503); }
}

export class Room extends DurableObject {
  // 조용할 때 끊기지 않도록 기기가 보내는 신호에는 방을 깨우지 않고 바로 답합니다
  constructor(ctx, env) { super(ctx, env); ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); }
  async fetch(req) {
    const q = new URL(req.url).searchParams, role = q.get('role'), back = q.get('back'), now = Date.now(), st = await this.ctx.storage.get(['until', 'used', 'backs', 'k_' + role, 'r_' + role, 'b_' + role, 'cap']);
    if (req.method === 'POST') { if (back && st.get('k_' + role) === back) await this.bye(role); return new Response(null, { status: 204 }); }
    if (st.get('until') && now > st.get('until')) return new Response('expired', { status: 410 });
    // 잠시 끊겼던 기기는 짝이 될 때 받은 표로만 돌아올 수 있습니다. QR 코드만으로는 안 됩니다.
    if (back) {
      const n = (st.get('backs') || 0) + 1; if (!st.get('used') || !st.get('k_' + role) || st.get('k_' + role) !== back || n > MAX_BACK) return new Response('no way back', { status: 403 }); await this.ctx.storage.put('backs', n); let bytes = st.get('b_' + role) || 0;
      for (const w of this.ctx.getWebSockets(role)) { const a = w.deserializeAttachment(); bytes = Math.max(bytes, a.bytes || 0); w.serializeAttachment({ ...a, gone: true }); try { w.close(4001, 'replaced'); } catch {} }
      const pair = new WebSocketPair(), ip = req.headers.get('CF-Connecting-IP') || 'unknown'; this.ctx.acceptWebSocket(pair[1], [role]); pair[1].serializeAttachment({ role, n: 0, ip: await digest(ip + new Date().toISOString().slice(0, 10)), relay: !!st.get('r_' + role), bytes, cap: st.get('cap') || 0, at: ip.slice(0, 45) }); return new Response(null, { status: 101, webSocket: pair[0] });
    }
    // PC가 먼저 방을 열어야 휴대폰이 들어올 수 있습니다. 한 번 짝이 된 방에는 다른 휴대폰이 들어오지 못합니다.
    if (role === 'phone' && (!this.ctx.getWebSockets('pc').length || st.get('used'))) return new Response('no room', { status: 409 });
    if (role === 'pc' && (this.ctx.getWebSockets('pc').length || st.get('until'))) return new Response('taken', { status: 409 });
    const pair = new WebSocketPair(), me = pair[1]; this.ctx.acceptWebSocket(me, [role]);
    const ip = req.headers.get('CF-Connecting-IP') || 'unknown'; me.serializeAttachment({ role, n: 0, ip: await digest(ip + new Date().toISOString().slice(0, 10)), relay: false, at: ip.slice(0, 45) });
    if (role === 'pc') { await this.ctx.storage.put('until', now + WAIT); await this.ctx.storage.setAlarm(now + WAIT); }
    else { const kp = crypto.randomUUID(), kf = crypto.randomUUID(); await this.ctx.storage.put({ used: true, until: now + LIFE, k_pc: kp, k_phone: kf }); await this.ctx.storage.setAlarm(now + LIFE); this.tell('pc', { t: 'join', ip: ip.slice(0, 45), back: kp }); me.send(JSON.stringify({ t: 'join', ip: this.ctx.getWebSockets('pc')[0]?.deserializeAttachment()?.at || '', back: kf })); } // 연결된 두 기기에 서로의 인터넷 주소를 알려 줍니다. 저장하지 않습니다
    this.ctx.waitUntil(this.quota(me)); return new Response(null, { status: 101, webSocket: pair[0] });
  }
  tell(role, o) { for (const w of this.ctx.getWebSockets(role)) try { w.send(typeof o === 'string' ? o : JSON.stringify(o)); } catch {} }
  /* 한쪽이 완전히 닫았습니다. 표를 지워서 다시 들어올 수 없게 합니다 */
  async bye(role) { await this.ctx.storage.delete(['k_pc', 'k_phone']); this.tell(role === 'pc' ? 'phone' : 'pc', { t: 'bye' }); }
  async spend(n, big) { const left = await this.meter().spend(n, big, +this.env.BYTES_DAY_MAX, +this.env.BYTES_ALL_MAX); if (left > 0) return; for (const r of ROLES) this.tell(r, { t: 'full' }); for (const w of this.ctx.getWebSockets()) try { w.close(1008, 'day'); } catch {} }
  meter() { return this.env.METER.get(this.env.METER.idFromName('all')); }
  /* 오늘 중계를 얼마나 썼는지 알려 줍니다 */
  async quota(ws) { try { ws.send(JSON.stringify({ t: 'quota', ...await this.meter().peek(ws.deserializeAttachment().ip, +this.env.DAY_MAX, +this.env.IP_DAY_MAX) })); } catch {} }
  async webSocketMessage(ws, msg) {
    const a = ws.deserializeAttachment(), other = a.role === 'pc' ? 'phone' : 'pc';
    if (typeof msg !== 'string') { // 암호화 중계: 열쇠는 두 기기에만 있어 서버는 내용을 볼 수 없습니다. 받은 조각은 저장하지 않고 바로 넘깁니다
      const was = a.bytes || 0; a.bytes = was + msg.byteLength; if (!a.relay || msg.byteLength > MAX_PART || a.bytes > (a.cap || BASE) * SLACK) return ws.close(1008, 'limit'); ws.serializeAttachment(a);
      if (Math.floor(a.bytes / STEP) > Math.floor(was / STEP)) this.ctx.waitUntil(this.spend(STEP, !!a.cap)); /* 하루 총량을 셉니다. 모든 방을 더한 총량(BYTES_ALL_MAX)과, 한도를 늘린 방만 따로 더한 총량(BYTES_DAY_MAX). 넘으면 방을 닫습니다 */
      for (const w of this.ctx.getWebSockets(other)) try { w.send(msg); } catch {} return;
    }
    if (msg.length > MAX_LEN || ++a.n > MAX_MSG) return ws.close(1008, 'limit'); ws.serializeAttachment(a);
    let m; try { m = JSON.parse(msg); } catch { return ws.close(1008, 'json'); }
    if (m.t === 'relay') { // 직접 연결이 안 될 때만 중계를 허락합니다
      if (a.relay) return ws.send(JSON.stringify({ t: 'relay', ok: true })); if (!(await this.ctx.storage.get('used'))) return; const ok = await this.meter().take(a.ip, +this.env.DAY_MAX, +this.env.IP_DAY_MAX, +this.env.BYTES_ALL_MAX); if (ok === 'ok') { const b = ws.deserializeAttachment(); b.relay = true; ws.serializeAttachment(b); await this.ctx.storage.put('r_' + a.role, true); } ws.send(JSON.stringify({ t: 'relay', ok: ok === 'ok', why: ok })); return this.quota(ws);
    }
    if (m.t === 'again') { // 둘 다 돌아와 있을 때만 다시 이을 차례를 알립니다
      const open = r => this.ctx.getWebSockets(r).some(w => w.readyState === 1 && !w.deserializeAttachment()?.gone); if (!(await this.ctx.storage.get('used')) || !open('pc') || !open('phone')) return; const g = (await this.ctx.storage.get('g') || 0) + 1; await this.ctx.storage.put('g', g); this.tell('pc', { t: 'again', g }); this.tell('phone', { t: 'again', g }); return;
    }
    if (m.t === 'cap') { // 이 방의 중계 한도 조정. 어떤 값을 보내도 TOP을 넘지 못하고, 하루 총량(BYTES_DAY_MAX)은 그대로 적용됩니다
      const n = Math.round(Number(m.n)); if (!(n > 0) || !(await this.ctx.storage.get('used'))) return; const cap = Math.min(TOP, Math.max(BASE, n)); await this.ctx.storage.put('cap', cap);
      for (const w of this.ctx.getWebSockets()) { const b = w.deserializeAttachment(); if (b) w.serializeAttachment({ ...b, cap }); } const left = await this.meter().room(+this.env.BYTES_DAY_MAX); for (const r of ROLES) this.tell(r, { t: 'cap', n: cap, left, all: +this.env.BYTES_DAY_MAX }); return;
    }
    if (m.t === 'bye') return this.bye(a.role);
    if (m.t === 'sig') this.tell(other, msg);
  }
  async webSocketClose(ws) { await this.left(ws); try { ws.close(1000); } catch {} }
  async webSocketError(ws) { await this.left(ws); }
  async left(ws) { const a = ws.deserializeAttachment(); if (!a || a.gone) return; ws.serializeAttachment({ ...a, gone: true }); if (a.bytes && await this.ctx.storage.get('used')) await this.ctx.storage.put('b_' + a.role, a.bytes); this.tell(a?.role === 'pc' ? 'phone' : 'pc', { t: 'left' }); }
  async alarm() { for (const w of this.ctx.getWebSockets()) try { w.close(4000, 'expired'); } catch {} await this.ctx.storage.deleteAll(); }
}

/* 중계 횟수: 하루 전체와, 같은 곳에서 하루에 쓰는 수를 제한합니다. IP는 날짜와 섞어 되돌릴 수 없는 값으로만 셉니다. */
export class Meter extends DurableObject {
  /* 두 기기가 하나씩 쓰므로 둘로 나눠 연결 횟수로 알려 줍니다. 전체 한도와 같은 곳 한도 중 더 많이 찬 쪽을 보냅니다. 날짜는 세계 표준시 0시(한국 오전 9시)에 바뀝니다 */
  async peek(ip, allMax, ipMax) { const s = this.ctx.storage, D = 'd' + new Date().toISOString().slice(0, 10), m = await s.get(D + '*') || 0, n = await s.get(D + ip) || 0, [u, x] = n / ipMax >= m / allMax ? [n, ipMax] : [m, allMax]; return { used: Math.ceil(u / 2), max: Math.floor(x / 2), reset: (Math.floor(Date.now() / 864e5) + 1) * 864e5 - Date.now() }; }
  /* 한도를 늘린 방들이 오늘 중계한 양 */
  async room(max) { return Math.max(0, max - (await this.ctx.storage.get('d' + new Date().toISOString().slice(0, 10) + '#bytes') || 0)); }
  async spend(n, big, bigMax, allMax) { const D = 'd' + new Date().toISOString().slice(0, 10), b = (await this.ctx.storage.get(D + '#bytes') || 0) + (big ? n : 0), v = (await this.ctx.storage.get(D + '#all') || 0) + n; await this.ctx.storage.put({ [D + '#bytes']: b, [D + '#all']: v }); return big ? Math.min(bigMax - b, allMax - v) : allMax - v; }
  async take(ip, allMax, ipMax, bytesMax) {
    const s = this.ctx.storage, D = 'd' + new Date().toISOString().slice(0, 10), A = D + '*', k = D + ip, m = await s.get(A) || 0, n = await s.get(k) || 0;
    if (m >= allMax || n >= ipMax || (bytesMax && (await s.get(D + '#all') || 0) >= bytesMax)) return 'day'; await s.put({ [A]: m + 1, [k]: n + 1 });
    if (!n) { const old = [...(await s.list({ prefix: 'd', end: D, limit: 100 })).keys()]; if (old.length) await s.delete(old); } return 'ok';
  }
}
async function digest(t) { const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))); return btoa(String.fromCharCode(...b.slice(0, 12))); }
