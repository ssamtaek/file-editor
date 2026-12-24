import { DurableObject } from 'cloudflare:workers';

/* 연결 방: 한 방에 PC 한 대와 휴대폰 한 대만 들어옵니다. 연결 정보(글자)만 주고받고 아무것도 저장하지 않습니다. */
const WAIT = 5 * 60e3, LIFE = 2 * 3600e3, MAX_LEN = 16384, MAX_MSG = 300, ROLES = ['pc', 'phone'];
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
    const ip = req.headers.get('CF-Connecting-IP') || 'unknown'; me.serializeAttachment({ role, n: 0, ip: await digest(ip + new Date().toISOString().slice(0, 10)), relay: false });
    if (role === 'pc') { await this.ctx.storage.put('until', now + WAIT); await this.ctx.storage.setAlarm(now + WAIT); }
    else { await this.ctx.storage.put({ used: true, until: now + LIFE }); await this.ctx.storage.setAlarm(now + LIFE); this.tell('pc', { t: 'join' }); me.send('{"t":"join"}'); }
    return new Response(null, { status: 101, webSocket: pair[0] });
  }
  tell(role, o) { for (const w of this.ctx.getWebSockets(role)) try { w.send(typeof o === 'string' ? o : JSON.stringify(o)); } catch {} }
  async webSocketMessage(ws, msg) {
    const a = ws.deserializeAttachment(); if (typeof msg !== 'string' || msg.length > MAX_LEN || ++a.n > MAX_MSG) return ws.close(1008, 'limit'); ws.serializeAttachment(a);
    let m; try { m = JSON.parse(msg); } catch { return ws.close(1008, 'json'); }
    if (m.t === 'relay') { // 직접 연결이 안 될 때만 중계용 임시 출입증을 줍니다
      if (a.relay || !(await this.ctx.storage.get('used'))) return; a.relay = true; ws.serializeAttachment(a); return ws.send(JSON.stringify(await this.pass(a.ip)));
    }
    if (m.t === 'sig') this.tell(a.role === 'pc' ? 'phone' : 'pc', msg);
  }
  async pass(ip) {
    const { TURN_KEY_ID: id, TURN_KEY_SECRET: key } = this.env; if (!id || !key) return { t: 'relay', ok: false, why: 'off' };
    const ok = await this.env.METER.get(this.env.METER.idFromName('all')).take(ip, +this.env.MONTH_MAX, +this.env.IP_DAY_MAX); if (ok !== 'ok') return { t: 'relay', ok: false, why: ok };
    try { const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${id}/credentials/generate-ice-servers`, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: '{"ttl":1800}' }); if (!r.ok) return { t: 'relay', ok: false, why: 'key' }; return { t: 'relay', ok: true, iceServers: (await r.json()).iceServers }; }
    catch { return { t: 'relay', ok: false, why: 'net' }; }
  }
  async webSocketClose(ws) { this.left(ws); }
  async webSocketError(ws) { this.left(ws); }
  left(ws) { const a = ws.deserializeAttachment(); this.tell(a?.role === 'pc' ? 'phone' : 'pc', { t: 'left' }); }
  async alarm() { for (const w of this.ctx.getWebSockets()) try { w.close(4000, 'expired'); } catch {} await this.ctx.storage.deleteAll(); }
}

/* 중계 출입증 개수: 한 달 전체와, 같은 곳에서 하루에 받는 수를 제한합니다. IP는 날짜와 섞어 되돌릴 수 없는 값으로만 셉니다. */
export class Meter extends DurableObject {
  async take(ip, monthMax, dayMax) {
    const s = this.ctx.storage, d = new Date().toISOString(), M = 'm' + d.slice(0, 7), D = 'd' + d.slice(0, 10), k = D + ip, [m, n] = [await s.get(M) || 0, await s.get(k) || 0];
    if (m >= monthMax) return 'month'; if (n >= dayMax) return 'day'; await s.put({ [M]: m + 1, [k]: n + 1 });
    if (!n) { const old = [...(await s.list({ prefix: 'd', end: D, limit: 100 })).keys()]; if (old.length) await s.delete(old); } return 'ok';
  }
}
async function digest(t) { const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))); return btoa(String.fromCharCode(...b.slice(0, 12))); }
