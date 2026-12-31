/* 휴대폰과 PC 연결. 연결 정보는 QR 속 열쇠로 암호화해서 보내므로 서버는 내용을 읽거나 바꿀 수 없습니다. */
const LOCAL = ['127.0.0.1', 'localhost'].includes(location.hostname);
export const SERVER = LOCAL ? 'ws://127.0.0.1:8787' : 'wss://file-editor-connect.ssamtaek99.workers.dev';
const STUN = [{ urls: 'stun:stun.cloudflare.com:3478' }], te = new TextEncoder(), td = new TextDecoder();
const b64 = u => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), un64 = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
export const fresh = () => ({ id: b64(crypto.getRandomValues(new Uint8Array(16))), key: b64(crypto.getRandomValues(new Uint8Array(16))) });
export const parse = h => { const m = /^#?r=([\w-]{22})\.([\w-]{22})$/.exec(h || ''); return m && { id: m[1], key: m[2] }; };

export async function openRoom({ id, key, role, on }) {
  const k = await crypto.subtle.importKey('raw', un64(key), 'AES-GCM', false, ['encrypt', 'decrypt']), other = role === 'pc' ? 'phone' : 'pc', peers = {}; let line = Promise.resolve(), relayWait = null, done = false;
  /* ws는 끊기면 새로 엽니다. 되돌아올 때는 짝이 될 때 받은 표(back)를 씁니다. cur은 몇 번째로 이은 통로인지입니다. */
  const early = []; let ws, tube = null, back = '', cur = 0, waiting = 0, dialed = 0; // waiting: 답을 못 받은 신호를 보낸 시각
  const send = async o => { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(id + role) }, k, te.encode(JSON.stringify(o)))), all = new Uint8Array(12 + c.length); all.set(iv); all.set(c, 12); if (ws?.readyState === 1) ws.send(JSON.stringify({ t: 'sig', d: b64(all) })); };
  const read = async d => { const u = un64(d); return JSON.parse(td.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.subarray(0, 12), additionalData: te.encode(id + other) }, k, u.subarray(12)))); };
  const dead = (w, e) => { if (w !== ws) return; ws = null; waiting = 0; tube?.end(); tube = null; try { w.close(); } catch {} if (!done) on.close?.(e); };
  const ping = () => { if (ws?.readyState !== 1) return; if (waiting) { if (Date.now() - waiting > 9000) dead(ws, {}); return; } waiting = Date.now(); ws.send('ping'); }, beat = setInterval(ping, 20000);
  const dial = () => { const w = ws = new WebSocket(`${SERVER}/room?id=${id}&role=${role}${back ? '&back=' + back : ''}`); w.binaryType = 'arraybuffer'; dialed = Date.now(); waiting = 0; w.onopen = () => w === ws && on.open?.(); w.onclose = e => dead(w, e); w.onmessage = e => w === ws && heard(e); };
  const heard = e => { if (e.data === 'pong') { waiting = 0; return; } if (typeof e.data !== 'string') { const u = new Uint8Array(e.data); if (u[0] !== (cur & 255)) return; tube ? tube.take(u.subarray(1)) : early.push(u.subarray(1)); return; } const m = JSON.parse(e.data);
    if (m.t === 'join' && typeof m.back === 'string') back = encodeURIComponent(m.back);
    if (m.t === 'again') { if (!(m.g > cur)) return; cur = m.g; tube?.end(); tube = null; early.length = 0; }
    if (m.t === 'relay') { relayWait?.(m); return; }
    if (m.t !== 'sig') { if (m.t === 'left') tube?.end(); on[m.t]?.(m); return; }
    line = line.then(async () => { const s = await read(m.d); if (s.say) return on.say?.(s.say); const o = peers[s.c] ||= wait(); o.line = (o.line || o.ready).then(async () => (await o.ready).take(s)).catch(x => on.error?.(x)); }).catch(x => on.error?.(x)); };
  const wait = () => { const o = {}; o.ready = new Promise(r => o.set = r); return o; };
  /* 직접 연결(c: 'd'). PC가 먼저 제안합니다. */
  function peer(c, iceServers, ms) { const slot = peers[c] ||= wait(), pc = new RTCPeerConnection({ iceServers, iceTransportPolicy: 'all' }), held = []; let clock;
    const out = new Promise((res, rej) => { const fail = slot.quit = w => { clearTimeout(clock); pc.close(); rej(new Error(w)); }; clock = setTimeout(() => fail('시간 초과'), ms);
      const use = ch => { ch.binaryType = 'arraybuffer'; const ok = () => { clearTimeout(clock); slot.quit = null; res({ pc, ch }); }; ch.readyState === 'open' ? ok() : ch.onopen = ok; };
      pc.onconnectionstatechange = () => pc.connectionState === 'failed' && fail('연결되지 않음'); pc.onicecandidate = e => e.candidate && send({ c, ice: e.candidate.toJSON() }); if (role === 'pc') use(pc.createDataChannel('file')); else pc.ondatachannel = e => use(e.channel); });
    const flush = async () => { while (held.length) await pc.addIceCandidate(held.shift()).catch(() => {}); };
    slot.set({ async take(s) { if (pc.signalingState === 'closed') return; if (s.ice) { held.push(s.ice); if (pc.remoteDescription) await flush(); return; } await pc.setRemoteDescription(s.sdp); if (s.sdp.type === 'offer') { await pc.setLocalDescription(); await send({ c, sdp: pc.localDescription.toJSON() }); } await flush(); } });
    if (role === 'pc') (async () => { await pc.setLocalDescription(); await send({ c, sdp: pc.localDescription.toJSON() }); })(); return out; }
  dial();
  return { say: say => send({ say }), cap: n => { if (ws?.readyState === 1) ws.send(JSON.stringify({ t: 'cap', n })); }, quit: () => peers.d?.quit?.('그만둠'), direct: async (ms = 15000, g = 0) => peer('d' + (g || ''), STUN, ms), get up() { return ws?.readyState === 1; }, again() { if (ws?.readyState === 1) ws.send('{"t":"again"}'); },
    /* 화면이 다시 켜졌을 때: 살아 있는지 바로 확인합니다 */
    check() { const w = ws; if (w?.readyState !== 1) return; const at = waiting = Date.now(); w.send('ping'); setTimeout(() => { if (w === ws && waiting === at) dead(w, {}); }, 5000); },
    redial() { if (done || !back) return; if (ws) { if (ws.readyState === 1 || (ws.readyState === 0 && Date.now() - dialed < 9000)) return; const w = ws; ws = null; tube?.end(); tube = null; try { w.close(); } catch {} } dial(); },
    /* 탭을 닫거나 새로 고치거나 뒤로 갈 때: 상대 기기에 끝났다고 알립니다. 소켓이 먼저 닫힐 수 있어 두 길로 보냅니다 */
    leave() { if (done) return; done = true; clearInterval(beat); try { if (ws?.readyState === 1) ws.send('{"t":"bye"}'); } catch {} if (back) try { navigator.sendBeacon(`${SERVER.replace(/^ws/, 'http')}/bye?id=${id}&role=${role}&back=${back}`); } catch {} },
    /* 암호화 중계: 서버를 지나지만 QR 속 열쇠로 암호화해서 서버는 내용을 볼 수 없습니다. 데이터 채널과 똑같이 쓸 수 있는 통로를 돌려줍니다. */
    async relay(ms = 20000, g = 0, salt = '') {
      const box = async who => crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', te.encode(`relay|${id}|${key}|${who}${salt && '|' + salt}`)), 'AES-GCM', false, ['encrypt', 'decrypt']), [mine, its] = [await box(role), await box(other)], iv = n => { const b = new Uint8Array(12); new DataView(b.buffer).setBigUint64(4, BigInt(n)); return b; };
      await new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('서버 응답 없음')), 10000); relayWait = m => { clearTimeout(t); m.ok ? res() : rej(new Error('오늘 중계 한도 도달')); }; if (ws?.readyState !== 1) rej(new Error('서버와 끊김')); else ws.send('{"t":"relay"}'); }); if (g !== cur) throw new Error('지난 연결');
      let out = 0, back = 0, came = 0, told = 0, i = 0, j = 0, push = Promise.resolve(), pull = Promise.resolve(), met; const both = new Promise(r => met = r), pc = { close() {} };
      /* 첫 글자: 0 글, 1 파일 조각, 2 받은 양, 3 인사 */
      const put = (kind, u) => { const n = i++; push = push.then(async () => { const b = new Uint8Array(1 + u.length); b[0] = kind; b.set(u, 1); const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv(n) }, mine, b); const all = new Uint8Array(1 + c.byteLength); all[0] = g & 255; all.set(new Uint8Array(c), 1); if (g === cur && ws?.readyState === 1) ws.send(all); }).catch(() => ch.close()); };
      const ch = Object.assign(new EventTarget(), { part: 1 << 18, readyState: 'open', bufferedAmountLowThreshold: 0, onmessage: null, onclose: null, close() { me.end(); },
        send(d) { if (ch.readyState !== 'open') throw new Error('closed'); const text = typeof d === 'string', u = text ? te.encode(d) : new Uint8Array(d); out += u.length; put(text ? 0 : 1, u); } });
      Object.defineProperty(ch, 'bufferedAmount', { get: () => out - back });
      const me = tube = { end() { if (ch.readyState === 'closed') return; ch.readyState = 'closed'; ch.onclose?.(); ch.dispatchEvent(new Event('bufferedamountlow')); },
        take(d) { const n = j++; pull = pull.then(async () => { const b = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv(n) }, its, d)), u = b.subarray(1); if (b[0] === 3) return met(); if (b[0] === 2) { const low = out - back <= ch.bufferedAmountLowThreshold; back = Number(td.decode(u)); if (!low && out - back <= ch.bufferedAmountLowThreshold) ch.dispatchEvent(new Event('bufferedamountlow')); return; }
          if (b[0] === 0) ch.onmessage?.({ data: td.decode(u) }); else ch.onmessage?.({ data: b.slice(1).buffer }); came += u.length; if (came - told >= 1 << 20) { told = came; put(2, te.encode(String(came))); } }).catch(() => ch.close()); } };
      for (const d of early.splice(0)) me.take(d); put(3, new Uint8Array()); await Promise.race([both, new Promise((_, no) => setTimeout(() => no(new Error('시간 초과')), ms))]); return { pc, ch };
    }, close() { done = true; clearInterval(beat); if (ws?.readyState === 1) ws.send('{"t":"bye"}'); ws?.close(); } };
}
export async function route(pc) { const st = await pc.getStats(); let pair; st.forEach(s => { if (s.type === 'transport' && s.selectedCandidatePairId) pair = st.get(s.selectedCandidatePairId); }); if (!pair) st.forEach(s => { if (s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded') pair = s; }); const l = pair && st.get(pair.localCandidateId), r = pair && st.get(pair.remoteCandidateId); return l ? { from: l.candidateType, to: r?.candidateType, by: l.relayProtocol || l.protocol, ms: pair.currentRoundTripTime * 1000 } : null; }
