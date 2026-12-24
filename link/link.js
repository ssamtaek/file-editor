/* 휴대폰과 PC 연결. 연결 정보는 QR 속 열쇠로 암호화해서 보내므로 서버는 내용을 읽거나 바꿀 수 없습니다. */
const LOCAL = ['127.0.0.1', 'localhost'].includes(location.hostname);
export const SERVER = LOCAL ? 'ws://127.0.0.1:8787' : 'wss://file-editor-connect.ssamtaek99.workers.dev';
const STUN = [{ urls: 'stun:stun.cloudflare.com:3478' }], te = new TextEncoder(), td = new TextDecoder();
const b64 = u => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), un64 = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
export const fresh = () => ({ id: b64(crypto.getRandomValues(new Uint8Array(16))), key: b64(crypto.getRandomValues(new Uint8Array(16))) });
export const parse = h => { const m = /^#?r=([\w-]{22})\.([\w-]{22})$/.exec(h || ''); return m && { id: m[1], key: m[2] }; };

export async function openRoom({ id, key, role, on }) {
  const k = await crypto.subtle.importKey('raw', un64(key), 'AES-GCM', false, ['encrypt', 'decrypt']), other = role === 'pc' ? 'phone' : 'pc', peers = {}; let line = Promise.resolve(), relayWait = null, done = false;
  const ws = new WebSocket(`${SERVER}/room?id=${id}&role=${role}`);
  const send = async o => { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(id + role) }, k, te.encode(JSON.stringify(o)))), all = new Uint8Array(12 + c.length); all.set(iv); all.set(c, 12); if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'sig', d: b64(all) })); };
  const read = async d => { const u = un64(d); return JSON.parse(td.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.subarray(0, 12), additionalData: te.encode(id + other) }, k, u.subarray(12)))); };
  ws.onopen = () => on.open?.(); ws.onclose = e => { if (!done) on.close?.(e); };
  ws.onmessage = e => { const m = JSON.parse(e.data);
    if (m.t === 'relay') { relayWait?.(m); return; }
    if (m.t !== 'sig') { on[m.t]?.(); return; }
    line = line.then(async () => { const s = await read(m.d); if (s.say) return on.say?.(s.say); const p = await (peers[s.c] ||= wait()).ready; await p.take(s); }).catch(x => on.error?.(x)); };
  const wait = () => { const o = {}; o.ready = new Promise(r => o.set = r); return o; };
  /* c: 'd' 직접 연결, 'r' 중계 연결. PC가 먼저 제안합니다. */
  function peer(c, iceServers, ms) { const slot = peers[c] ||= wait(), pc = new RTCPeerConnection({ iceServers, iceTransportPolicy: c === 'r' ? 'relay' : 'all' }), held = []; let clock;
    const out = new Promise((res, rej) => { const fail = w => { clearTimeout(clock); pc.close(); rej(new Error(w)); }; clock = setTimeout(() => fail('시간 초과'), ms);
      const use = ch => { ch.binaryType = 'arraybuffer'; const ok = () => { clearTimeout(clock); res({ pc, ch }); }; ch.readyState === 'open' ? ok() : ch.onopen = ok; };
      pc.onconnectionstatechange = () => pc.connectionState === 'failed' && fail('연결되지 않음'); pc.onicecandidate = e => e.candidate && send({ c, ice: e.candidate.toJSON() }); if (role === 'pc') use(pc.createDataChannel('file')); else pc.ondatachannel = e => use(e.channel); });
    const flush = async () => { while (held.length) await pc.addIceCandidate(held.shift()).catch(() => {}); };
    slot.set({ async take(s) { if (pc.signalingState === 'closed') return; if (s.ice) { held.push(s.ice); if (pc.remoteDescription) await flush(); return; } await pc.setRemoteDescription(s.sdp); if (s.sdp.type === 'offer') { await pc.setLocalDescription(); await send({ c, sdp: pc.localDescription.toJSON() }); } await flush(); } });
    if (role === 'pc') (async () => { await pc.setLocalDescription(); await send({ c, sdp: pc.localDescription.toJSON() }); })(); return out; }
  return { say: say => send({ say }), direct: (ms = 15000) => peer('d', STUN, ms),
    pass: () => new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('서버 응답 없음')), 15000); relayWait = m => { clearTimeout(t); m.ok ? res(m.iceServers) : rej(new Error({ off: '중계 설정 전', month: '이번 달 중계 한도 도달', day: '오늘 중계 한도 도달' }[m.why] || '중계 서버 오류')); }; ws.send('{"t":"relay"}'); }),
    relay: (ice, ms = 20000) => peer('r', ice, ms), close() { done = true; ws.close(); } };
}
export async function route(pc) { const st = await pc.getStats(); let pair; st.forEach(s => { if (s.type === 'transport' && s.selectedCandidatePairId) pair = st.get(s.selectedCandidatePairId); }); if (!pair) st.forEach(s => { if (s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded') pair = s; }); const l = pair && st.get(pair.localCandidateId), r = pair && st.get(pair.remoteCandidateId); return l ? { from: l.candidateType, to: r?.candidateType, by: l.relayProtocol || l.protocol, ms: pair.currentRoundTripTime * 1000 } : null; }
