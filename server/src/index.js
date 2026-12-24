import { DurableObject } from 'cloudflare:workers';

/* 연결 방: 한 방에 PC 한 대와 휴대폰 한 대만 들어옵니다. 연결 정보를 주고받게 하고, 직접 연결이 안 되면 암호화된 조각을 넘겨줍니다. 파일은 저장하지 않습니다. */
const WAIT = 3 * 60e3 + 5e3, LIFE = 2 * 3600e3, MAX_LEN = 16384, MAX_MSG = 300, MAX_PART = 300e3, MAX_BYTES = 215e6, ROLES = ['pc', 'phone'];
const originOk = (req, env) => { const o = req.headers.get('Origin') || ''; return env.ORIGINS.split(',').includes(o); };

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/') return new Response('file-editor-connect', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    if (url.pathname !== '/room') return new Response('not found', { status: 404 });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
    if (!originOk(req, env)) return new Response('forbidden', { status: 403 });
    const id = url.searchParams.get('id') || '', role = url.searchParams.get('role');
    if (!/^[A-Za-z0-9_-]{22}$/.test(id) || !ROLES.includes(role)) return new Response('bad request', { status: 400 });
    const { success } = await env.RATE.limit({ key: req.headers.get('CF-Connecting-IP') || 'unknown' }); if (!success) return new Response('slow down', { status: 429 });
    return env.ROOM.get(env.ROOM.idFromName(id)).fetch(req);
  },
};

export class Room extends DurableObject {
  async fetch(req) {
    const role = new URL(req.url).searchParams.get('role'), now = Date.now(), st = await this.ctx.storage.get(['until', 'used']);
    if (st.get('until') && now > st.get('until')) return new Response('expired', { status: 410 });
    // PC가 먼저 방을 열어야 휴대폰이 들어올 수 있습니다. 한 번 짝이 된 방에는 다른 휴대폰이 들어오지 못합니다.
    if (role === 'phone' && (!this.ctx.getWebSockets('pc').length || st.get('used'))) return new Response('no room', { status: 409 });
    if (role === 'pc' && (this.ctx.getWebSockets('pc').length || st.get('until'))) return new Response('taken', { status: 409 });
    const pair = new WebSocketPair(), me = pair[1]; this.ctx.acceptWebSocket(me, [role]);
    const ip = req.headers.get('CF-Connecting-IP') || 'unknown'; me.serializeAttachment({ role, n: 0, ip: await digest(ip + new Date().toISOString().slice(0, 10)), relay: false, at: ip.slice(0, 45) });
    if (role === 'pc') { await this.ctx.storage.put('until', now + WAIT); await this.ctx.storage.setAlarm(now + WAIT); }
    else { await this.ctx.storage.put({ used: true, until: now + LIFE }); await this.ctx.storage.setAlarm(now + LIFE); this.tell('pc', { t: 'join', ip: ip.slice(0, 45) }); me.send(JSON.stringify({ t: 'join', ip: this.ctx.getWebSockets('pc')[0]?.deserializeAttachment()?.at || '' })); } // 연결된 두 기기에 서로의 인터넷 주소를 알려 줍니다. 저장하지 않습니다
    this.ctx.waitUntil(this.quota(me)); return new Response(null, { status: 101, webSocket: pair[0] });
  }
  tell(role, o) { for (const w of this.ctx.getWebSockets(role)) try { w.send(typeof o === 'string' ? o : JSON.stringify(o)); } catch {} }
  meter() { return this.env.METER.get(this.env.METER.idFromName('all')); }
  /* 오늘 중계를 얼마나 썼는지 알려 줍니다 */
  async quota(ws) { try { ws.send(JSON.stringify({ t: 'quota', ...await this.meter().peek(ws.deserializeAttachment().ip, +this.env.DAY_MAX, +this.env.IP_DAY_MAX) })); } catch {} }
  async webSocketMessage(ws, msg) {
    const a = ws.deserializeAttachment(), other = a.role === 'pc' ? 'phone' : 'pc';
    if (typeof msg !== 'string') { // 암호화 중계: 열쇠는 두 기기에만 있어 서버는 내용을 볼 수 없습니다. 받은 조각은 저장하지 않고 바로 넘깁니다
      a.bytes = (a.bytes || 0) + msg.byteLength; if (!a.relay || msg.byteLength > MAX_PART || a.bytes > MAX_BYTES) return ws.close(1008, 'limit'); ws.serializeAttachment(a); for (const w of this.ctx.getWebSockets(other)) try { w.send(msg); } catch {} return;
    }
    if (msg.length > MAX_LEN || ++a.n > MAX_MSG) return ws.close(1008, 'limit'); ws.serializeAttachment(a);
    let m; try { m = JSON.parse(msg); } catch { return ws.close(1008, 'json'); }
    if (m.t === 'relay') { // 직접 연결이 안 될 때만 중계를 허락합니다
      if (a.relay || !(await this.ctx.storage.get('used'))) return; const ok = await this.meter().take(a.ip, +this.env.DAY_MAX, +this.env.IP_DAY_MAX); if (ok === 'ok') { const b = ws.deserializeAttachment(); b.relay = true; ws.serializeAttachment(b); } ws.send(JSON.stringify({ t: 'relay', ok: ok === 'ok', why: ok })); return this.quota(ws);
    }
    if (m.t === 'sig') this.tell(other, msg);
  }
  async webSocketClose(ws) { this.left(ws); }
  async webSocketError(ws) { this.left(ws); }
  left(ws) { const a = ws.deserializeAttachment(); this.tell(a?.role === 'pc' ? 'phone' : 'pc', { t: 'left' }); }
  async alarm() { for (const w of this.ctx.getWebSockets()) try { w.close(4000, 'expired'); } catch {} await this.ctx.storage.deleteAll(); }
}

/* 중계 횟수: 하루 전체와, 같은 곳에서 하루에 쓰는 수를 제한합니다. IP는 날짜와 섞어 되돌릴 수 없는 값으로만 셉니다. */
export class Meter extends DurableObject {
  /* 두 기기가 하나씩 쓰므로 둘로 나눠 연결 횟수로 알려 줍니다. 전체 한도와 같은 곳 한도 중 더 많이 찬 쪽을 보냅니다. 날짜는 세계 표준시 0시(한국 오전 9시)에 바뀝니다 */
  async peek(ip, allMax, ipMax) { const s = this.ctx.storage, D = 'd' + new Date().toISOString().slice(0, 10), m = await s.get(D + '*') || 0, n = await s.get(D + ip) || 0, [u, x] = n / ipMax >= m / allMax ? [n, ipMax] : [m, allMax]; return { used: Math.ceil(u / 2), max: Math.floor(x / 2), reset: (Math.floor(Date.now() / 864e5) + 1) * 864e5 - Date.now() }; }
  async take(ip, allMax, ipMax) {
    const s = this.ctx.storage, D = 'd' + new Date().toISOString().slice(0, 10), A = D + '*', k = D + ip, m = await s.get(A) || 0, n = await s.get(k) || 0;
    if (m >= allMax || n >= ipMax) return 'day'; await s.put({ [A]: m + 1, [k]: n + 1 });
    if (!n) { const old = [...(await s.list({ prefix: 'd', end: D, limit: 100 })).keys()]; if (old.length) await s.delete(old); } return 'ok';
  }
}
async function digest(t) { const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))); return btoa(String.fromCharCode(...b.slice(0, 12))); }
