/* 휴대폰과 PC 연결. 연결 정보는 QR 속 열쇠로 암호화해서 보내므로 서버는 내용을 읽거나 바꿀 수 없습니다. */
const LOCAL = ['127.0.0.1', 'localhost'].includes(location.hostname);
export const SERVER = LOCAL ? 'ws://127.0.0.1:8787' : 'wss://file-editor-connect.ssamtaek99.workers.dev';
const STUN = [{ urls: 'stun:stun.cloudflare.com:3478' }], te = new TextEncoder(), td = new TextDecoder();
const b64 = u => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), un64 = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
export const fresh = () => ({ id: b64(crypto.getRandomValues(new Uint8Array(16))), key: b64(crypto.getRandomValues(new Uint8Array(16))) });
export const parse = h => { const m = /^#?r=([\w-]{22})\.([\w-]{22})$/.exec(h || ''); return m && { id: m[1], key: m[2] }; };

export async function openRoom({ id, key, role, on }) {
  const k = await crypto.subtle.importKey('raw', un64(key), 'AES-GCM', false, ['encrypt', 'decrypt']), other = role === 'pc' ? 'phone' : 'pc', peers = {}; let line = Promise.resolve(), relayWait = null, done = false;
  const ws = new WebSocket(`${SERVER}/room?id=${id}&role=${role}`), early = []; let tube = null; ws.binaryType = 'arraybuffer';
  const send = async o => { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(id + role) }, k, te.encode(JSON.stringify(o)))), all = new Uint8Array(12 + c.length); all.set(iv); all.set(c, 12); if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'sig', d: b64(all) })); };
  const read = async d => { const u = un64(d); return JSON.parse(td.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.subarray(0, 12), additionalData: te.encode(id + other) }, k, u.subarray(12)))); };
  ws.onopen = () => on.open?.(); ws.onclose = e => { tube?.end(); if (!done) on.close?.(e); };
  ws.onmessage = e => { if (typeof e.data !== 'string') { tube ? tube.take(e.data) : early.push(e.data); return; } const m = JSON.parse(e.data);
    if (m.t === 'relay') { relayWait?.(m); return; }
    if (m.t !== 'sig') { if (m.t === 'left') tube?.end(); on[m.t]?.(m); return; }
    line = line.then(async () => { const s = await read(m.d); if (s.say) return on.say?.(s.say); const o = peers[s.c] ||= wait(); o.line = (o.line || o.ready).then(async () => (await o.ready).take(s)).catch(x => on.error?.(x)); }).catch(x => on.error?.(x)); };
  const wait = () => { const o = {}; o.ready = new Promise(r => o.set = r); return o; };
  /* 직접 연결(c: 'd'). PC가 먼저 제안합니다. */
  function peer(c, iceServers, ms) { const slot = peers[c] ||= wait(), pc = new RTCPeerConnection({ iceServers, iceTransportPolicy: 'all' }), held = []; let clock;
    const out = new Promise((res, rej) => { const fail = w => { clearTimeout(clock); pc.close(); rej(new Error(w)); }; clock = setTimeout(() => fail('시간 초과'), ms);
      const use = ch => { ch.binaryType = 'arraybuffer'; const ok = () => { clearTimeout(clock); res({ pc, ch }); }; ch.readyState === 'open' ? ok() : ch.onopen = ok; };
      pc.onconnectionstatechange = () => pc.connectionState === 'failed' && fail('연결되지 않음'); pc.onicecandidate = e => e.candidate && send({ c, ice: e.candidate.toJSON() }); if (role === 'pc') use(pc.createDataChannel('file')); else pc.ondatachannel = e => use(e.channel); });
    const flush = async () => { while (held.length) await pc.addIceCandidate(held.shift()).catch(() => {}); };
    slot.set({ async take(s) { if (pc.signalingState === 'closed') return; if (s.ice) { held.push(s.ice); if (pc.remoteDescription) await flush(); return; } await pc.setRemoteDescription(s.sdp); if (s.sdp.type === 'offer') { await pc.setLocalDescription(); await send({ c, sdp: pc.localDescription.toJSON() }); } await flush(); } });
    if (role === 'pc') (async () => { await pc.setLocalDescription(); await send({ c, sdp: pc.localDescription.toJSON() }); })(); return out; }
  return { say: say => send({ say }), direct: async (ms = 15000) => peer('d', STUN, ms),
    /* 암호화 중계: 서버를 지나지만 QR 속 열쇠로 암호화해서 서버는 내용을 볼 수 없습니다. 데이터 채널과 똑같이 쓸 수 있는 통로를 돌려줍니다. */
    async relay(ms = 20000) {
      const box = async who => crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', te.encode(`relay|${id}|${key}|${who}`)), 'AES-GCM', false, ['encrypt', 'decrypt']), [mine, its] = [await box(role), await box(other)], iv = n => { const b = new Uint8Array(12); new DataView(b.buffer).setBigUint64(4, BigInt(n)); return b; };
      await new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('서버 응답 없음')), 10000); relayWait = m => { clearTimeout(t); m.ok ? res() : rej(new Error('오늘 중계 한도 도달')); }; ws.send('{"t":"relay"}'); });
      let out = 0, back = 0, came = 0, told = 0, i = 0, j = 0, push = Promise.resolve(), pull = Promise.resolve(), met; const both = new Promise(r => met = r), pc = { close() { ws.close(); } };
      /* 첫 글자: 0 글, 1 파일 조각, 2 받은 양, 3 인사 */
      const put = (kind, u) => { const n = i++; push = push.then(async () => { const b = new Uint8Array(1 + u.length); b[0] = kind; b.set(u, 1); const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv(n) }, mine, b); if (ws.readyState === 1) ws.send(c); }).catch(() => ch.close()); };
      const ch = Object.assign(new EventTarget(), { part: 1 << 18, readyState: 'open', bufferedAmountLowThreshold: 0, onmessage: null, onclose: null, close() { ws.close(); tube.end(); },
        send(d) { if (ch.readyState !== 'open') throw new Error('closed'); const text = typeof d === 'string', u = text ? te.encode(d) : new Uint8Array(d); out += u.length; put(text ? 0 : 1, u); } });
      Object.defineProperty(ch, 'bufferedAmount', { get: () => out - back });
      tube = { end() { if (ch.readyState === 'closed') return; ch.readyState = 'closed'; ch.onclose?.(); ch.dispatchEvent(new Event('bufferedamountlow')); },
        take(d) { const n = j++; pull = pull.then(async () => { const b = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv(n) }, its, d)), u = b.subarray(1); if (b[0] === 3) return met(); if (b[0] === 2) { const low = out - back <= ch.bufferedAmountLowThreshold; back = Number(td.decode(u)); if (!low && out - back <= ch.bufferedAmountLowThreshold) ch.dispatchEvent(new Event('bufferedamountlow')); return; }
          if (b[0] === 0) ch.onmessage?.({ data: td.decode(u) }); else ch.onmessage?.({ data: b.slice(1).buffer }); came += u.length; if (came - told >= 1 << 20) { told = came; put(2, te.encode(String(came))); } }).catch(() => ch.close()); } };
      for (const d of early.splice(0)) tube.take(d); put(3, new Uint8Array()); await Promise.race([both, new Promise((_, no) => setTimeout(() => no(new Error('시간 초과')), ms))]); return { pc, ch };
    }, close() { done = true; ws.close(); } };
}
export async function route(pc) { const st = await pc.getStats(); let pair; st.forEach(s => { if (s.type === 'transport' && s.selectedCandidatePairId) pair = st.get(s.selectedCandidatePairId); }); if (!pair) st.forEach(s => { if (s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded') pair = s; }); const l = pair && st.get(pair.localCandidateId), r = pair && st.get(pair.remoteCandidateId); return l ? { from: l.candidateType, to: r?.candidateType, by: l.relayProtocol || l.protocol, ms: pair.currentRoundTripTime * 1000 } : null; }
