(() => {
'use strict';
const $ = id => document.getElementById(id);
const L = globalThis.Logic;
const COLORS = ['#f2efe6', '#5cc8ff', '#ffb347', '#8fe388', '#ff8fb1', '#c3a6ff', '#ffe45c', '#4fe0c6', '#ff8a65', '#a8c5ff', '#d4e157'];
const CHUNK_MS = 3000;
const MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';

/* ---------- Kho lưu trong máy ---------- */
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
let dbp;
const db = () => dbp ??= new Promise((ok, no) => {
  const r = indexedDB.open('ghi-am-phong-van', 1);
  r.onupgradeneeded = () => {
    const d = r.result;
    d.createObjectStore('sessions', { keyPath: 'id' });
    for (const s of ['parts', 'tags']) d.createObjectStore(s, { keyPath: 'id' }).createIndex('sid', 'sid');
    d.createObjectStore('chunks', { autoIncrement: true }).createIndex('part', 'part');
  };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function tx(stores, fn) {
  const d = await db();
  return new Promise((ok, no) => {
    const t = d.transaction(stores, 'readwrite', { durability: 'strict' });
    t.oncomplete = () => ok(); t.onabort = t.onerror = () => no(t.error || new Error('Không ghi được'));
    fn(t);
  });
}
const put = (store, v) => tx([store], t => t.objectStore(store).put(v));
const getAll = async (store, sid) => { const s = (await db()).transaction(store).objectStore(store); return req(sid ? s.index('sid').getAll(sid) : s.getAll()); };
const getSession = async id => req((await db()).transaction('sessions').objectStore('sessions').get(id));
const partChunks = async id => (await req((await db()).transaction('chunks').objectStore('chunks').index('part').getAll(id))).map(c => new Uint8Array(c.buf));

/* ---------- Tiện ích giao diện ---------- */
function show(id) { for (const s of ['room', 'list', 'detail']) $(s).hidden = s !== id; if (id === 'room') layoutSeats(); }
const alarms = new Map();
function alarm(key, text) { text ? alarms.set(key, text) : alarms.delete(key); $('banner').hidden = !alarms.size; $('banner').textContent = [...alarms.values()].join(' '); }
function ask(text, yes) {
  $('askText').textContent = text; $('askYes').textContent = yes; $('askDlg').showModal();
  return new Promise(ok => {
    const end = v => { $('askDlg').onclose = null; $('askDlg').close(); ok(v); };
    $('askYes').onclick = () => end(true); $('askNo').onclick = () => end(false); $('askDlg').onclose = () => ok(false);
  });
}
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

/* ---------- Bàn và chỗ ngồi ---------- */
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
let people = [], live = null;
const mk = i => ({ id: 'p' + i, role: i ? 'Đáp viên' : 'Điều phối', name: i ? '' : store.get('mod') || '', color: COLORS[i] });
const fallback = (p, i) => p.name || (i ? `Đáp viên ${i}` : 'Mod');
let count = Math.min(10, Math.max(1, +store.get('count') || 6));
let spare = Array.from({ length: 11 }, (_, i) => mk(i));
function setCount(n) { count = Math.min(10, Math.max(1, n)); store.set('count', count); people = spare.slice(0, count + 1); $('count').textContent = count; $('minus').disabled = count === 1; $('plus').disabled = count === 10; drawSeats(); }
function drawSeats() {
  $('table').replaceChildren(...people.map((p, i) => {
    const b = el('button', 'seat'); b.type = 'button'; b.dataset.i = i; b.style.setProperty('--c', p.color);
    const m = el('span', 'mic'); m.innerHTML = MIC;
    b.append(m, el('b', p.name ? '' : 'blank', fallback(p, i)), el('i', '', i ? '' : 'Điều phối'));
    b.setAttribute('aria-label', 'Mic của ' + fallback(p, i));
    return b;
  }));
  layoutSeats();
}
function layoutSeats() {
  const w = $('area').clientWidth, h = $('area').clientHeight, seats = [...$('table').children]; if (!w || !seats.length) return;
  const size = Math.max(66, Math.min(seats.length > 9 ? 78 : 92, h / 5.2)), rx = Math.min(w / 2 - size / 2, 360), ry = h / 2 - size / 2 - 10;
  // Chia đều theo chiều dài vành bàn (không theo góc) để các mic cách nhau như nhau.
  const N = 720, pts = [], len = [0];
  for (let k = 0; k <= N; k++) { const a = Math.PI / 2 + k / N * 2 * Math.PI; const q = v => Math.sign(v) * Math.abs(v) ** .6; pts.push([q(Math.cos(a)) * rx, q(Math.sin(a)) * ry]); if (k) len.push(len[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1])); }
  seats.forEach((s, i) => {
    const k = len.findIndex(x => x >= len[N] * i / seats.length), [x, y] = pts[k];
    s.style.left = w / 2 + x + 'px'; s.style.top = h / 2 + y + 'px'; s.style.setProperty('--s', size + 'px');
  });
  $('table').style.setProperty('--tx', w / 2 - rx + size * .3 + 'px'); $('table').style.setProperty('--ty', size * .55 + 'px');
}
new ResizeObserver(layoutSeats).observe($('area'));
$('minus').onclick = () => setCount(count - 1); $('plus').onclick = () => setCount(count + 1);

let editing = 0;
function editName(i) {
  editing = i; $('nameLbl').textContent = i ? `Tên đáp viên ${i}` : 'Tên người điều phối';
  $('nameIn').value = people[i].name; $('nameErr').textContent = ''; $('nameNext').textContent = i < people.length - 1 ? 'Người tiếp theo' : 'Xong'; $('nameDone').hidden = i === people.length - 1;
  if (!$('nameDlg').open) $('nameDlg').showModal(); $('nameIn').focus(); $('nameIn').select();
}
function saveName() {
  const v = $('nameIn').value.trim().replace(/\s+/g, ' ');
  if (v && people.some((p, i) => i !== editing && fallback(p, i).toLowerCase() === v.toLowerCase())) { $('nameErr').textContent = 'Tên này đã có. Thêm họ hoặc số để phân biệt, ví dụ "Lan 2".'; return false; }
  people[editing].name = v; if (!editing) store.set('mod', v); drawSeats(); return true;
}
$('nameDlg').querySelector('form').onsubmit = e => { e.preventDefault(); if (saveName()) editing < people.length - 1 ? editName(editing + 1) : $('nameDlg').close(); };
$('nameDone').onclick = () => { if (saveName()) $('nameDlg').close(); };

/* ---------- Đè mic để gán tên ---------- */
const holds = new Map(); // nguồn (ngón tay/phím) -> số ghế
let toggle = store.get('toggle') === '1';
const active = new Map(); // số ghế -> mốc đang mở
function openTag(i) {
  if (!live || live.paused || active.has(i)) return;
  const t = { id: `${live.s.id}:${Date.now()}:${i}`, sid: live.s.id, pid: people[i].id, start: Date.now(), end: null };
  active.set(i, t); live.tags.push(t); save('tags', t); paintSeats();
}
function closeTag(i) {
  const t = active.get(i); if (!t) return; active.delete(i); t.end = Date.now();
  if (t.end - t.start < 200) { live.tags.splice(live.tags.indexOf(t), 1); tx(['tags'], x => x.objectStore('tags').delete(t.id)).catch(storageFail); }
  else { save('tags', t); live.sum[t.pid] = (live.sum[t.pid] || 0) + (t.end - t.start) / 1000; learn(live.tags.slice(-40)); }
  paintSeats();
}
// Ai đã có mẫu giọng (chỉ xét các mốc gần nhất để buổi dài không bị chậm dần).
function learn(tags) {
  if (people.every(p => live.smp[p.id])) return;
  const now = Date.now(); Object.assign(live.smp, L.samples(L.segments(live.parts.map(p => ({ ...p, end: p.end || now })), tags, people), people));
}
function press(src, i) { if (!live || live.paused) return; if (toggle) { active.has(i) ? closeTag(i) : openTag(i); return; } holds.set(src, i); openTag(i); }
function release(src) { const i = holds.get(src); if (i == null) return; holds.delete(src); if (![...holds.values()].includes(i)) closeTag(i); }
function releaseAll() { holds.clear(); for (const i of [...active.keys()]) closeTag(i); }
const fileNo = () => live.parts.at(-1)?.n || 1;
function paintSeats() {
  [...$('table').children].forEach((s, i) => s.classList.toggle('on', active.has(i)));
  $('who').textContent = !live ? '' : live.paused ? `Đã ngắt file ${fileNo()}` : active.size ? [...active.keys()].sort((a, b) => a - b).map(i => people[i].name).join(' + ') : 'Ghi chung';
}
$('table').addEventListener('pointerdown', e => { const s = e.target.closest('.seat'); if (!s || !live || e.button) return; e.preventDefault(); try { s.setPointerCapture(e.pointerId); } catch {} press('t' + e.pointerId, +s.dataset.i); });
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => release('t' + e.pointerId));
$('table').addEventListener('click', e => { const s = e.target.closest('.seat'); if (s && !live) editName(+s.dataset.i); });
$('area').addEventListener('contextmenu', e => { if (live) e.preventDefault(); });
// iPhone: chặn kính lúp / chọn chữ khi đè lâu.
$('area').addEventListener('touchstart', e => { if (live && e.cancelable) e.preventDefault(); }, { passive: false });
const keyIndex = e => /^(Digit|Numpad)\d$/.test(e.code) ? +e.code.slice(-1) : -1;
addEventListener('keydown', e => { const i = keyIndex(e); if (live && !e.repeat && !document.querySelector('dialog[open]') && i >= 0 && i < people.length) press('k' + i, i); });
addEventListener('keyup', e => { const i = keyIndex(e); if (i >= 0) release('k' + i); });
addEventListener('blur', () => { for (const k of [...holds.keys()]) release(k); });
function paintMode() { $('btnMode').textContent = toggle ? 'Chạm bật/tắt' : 'Đè giữ'; }
$('btnMode').onclick = () => { releaseAll(); toggle = !toggle; store.set('toggle', toggle ? '1' : '0'); paintMode(); };

/* ---------- Ghi âm ---------- */
function storageFail(e) { console.error(e); alarm('store', 'KHÔNG LƯU ĐƯỢC dữ liệu, có thể máy đã đầy bộ nhớ. Hãy bật ngay app ghi âm khác để dự phòng.'); }
const save = (s, v) => put(s, v).catch(storageFail);
function note(text) { live.s.events.push({ t: Date.now(), text }); save('sessions', live.s); }
const MIMES = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];
const getMic = () => navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true } });

function startPart() {
  const n = live.parts.reduce((a, p) => Math.max(a, p.n), 0) + 1;
  const mime = MIMES.find(m => MediaRecorder.isTypeSupported(m)) || '';
  const rec = new MediaRecorder(live.stream, { ...(mime && { mimeType: mime }), audioBitsPerSecond: 64000 });
  const part = { id: `${live.s.id}:${n}`, sid: live.s.id, n, mime: rec.mimeType || mime, start: 0, end: null, last: 0 };
  const me = live; let queue = Promise.resolve();
  live.parts.push(part);
  rec.ondataavailable = e => {
    if (!e.data.size) return;
    const t = Date.now(); if (rec.state !== 'inactive') part.last = t; me.lastChunk = t;
    queue = queue.then(async () => {
      const buf = await e.data.arrayBuffer();
      // Âm thanh và mốc "đã lưu tới đâu" được ghi cùng một lần: hoặc có cả hai, hoặc không.
      await tx(['chunks', 'parts'], x => { x.objectStore('chunks').add({ part: part.id, t, buf }); x.objectStore('parts').put({ ...part }); });
      alarm('store', '');
    }).catch(storageFail);
  };
  rec.stopPart = when => new Promise(ok => {
    part.end = when || Date.now();
    const fin = async () => { await queue; await save('parts', { ...part }); ok(); };
    if (rec.state === 'inactive') return fin();
    rec.onstop = fin; rec.stop();
  });
  return new Promise((ok, no) => {
    rec.onstart = () => { part.start = part.last = Date.now(); live && (live.lastChunk = Date.now()); ok(rec); };
    rec.onerror = e => { console.error(e.error); no(e.error); };
    rec.start(CHUNK_MS);
  }).then(r => { me.rec = r; save('parts', { ...part }); return r; });
}
let chain = Promise.resolve();
const serial = fn => chain = chain.then(fn, fn);
// Mic bị cuộc gọi/ứng dụng khác chiếm: xin lại mic và mở file mới để mốc thời gian không bị lệch.
const revive = () => serial(async () => {
  if (!live || live.paused || live.ending) return;
  const old = live.rec, last = live.parts.at(-1)?.last;
  await old?.stopPart(last); live.stream.getTracks().forEach(t => t.stop());
  live.stream = await getMic(); hookStream(); await startPart(); note('Ghi trở lại sau gián đoạn'); alarm('mic', '');
}).catch(e => { console.error(e); alarm('mic', 'MIC ĐÃ NGỪNG, máy không ghi được. Bấm Ngắt file rồi bấm Tiếp tục.'); });

function hookStream() {
  const tr = live.stream.getAudioTracks()[0], me = live;
  tr.onmute = () => { if (live !== me) return; me.muted = true; note('Mic bị ngắt tiếng'); alarm('mic', 'Mic đang bị ngắt (cuộc gọi hoặc app khác). Quay lại app này để ghi tiếp.'); };
  tr.onunmute = () => { if (live === me && me.muted) { me.muted = false; revive(); } };
  tr.onended = () => { if (live !== me || me.ending || me.paused) return; note('Mic bị dừng'); alarm('mic', 'Mic đã bị dừng. Đang thử bật lại.'); if (!document.hidden) revive(); };
  try {
    live.ac ??= new AudioContext(); live.src?.disconnect(); live.src = live.ac.createMediaStreamSource(live.stream);
    live.an ??= live.ac.createAnalyser(); live.an.fftSize = 1024; live.src.connect(live.an);
  } catch (e) { console.warn(e); }
}
let lock;
async function wake() { try { if (live && !document.hidden && 'wakeLock' in navigator) { lock = await navigator.wakeLock.request('screen'); alarm('wake', ''); } else if (live && !('wakeLock' in navigator)) throw 0; } catch { alarm('wake', 'Máy không cho app giữ sáng màn hình. Hãy vào Cài đặt, đặt màn hình không tự tắt trong buổi này.'); } }

async function begin(session, old) {
  let stream;
  try { if (!navigator.mediaDevices || !globalThis.MediaRecorder) throw { name: 'Unsupported' }; stream = await getMic(); }
  catch (e) {
    const m = { NotAllowedError: 'App chưa được phép dùng mic. Mở cài đặt của trang này trong trình duyệt, cho phép Micrô rồi thử lại.', NotFoundError: 'Không tìm thấy mic trên máy này.', NotReadableError: 'Mic đang bị app khác dùng. Tắt app đó rồi thử lại.', Unsupported: 'Trình duyệt này không ghi âm được. Hãy mở bằng Chrome hoặc Safari bản mới, và địa chỉ phải bắt đầu bằng https.' };
    alarm('start', m[e.name] || 'Không mở được mic: ' + (e.message || e.name)); return;
  }
  alarm('start', '');
  try {
    session.status = 'recording'; session.exported = false; await put('sessions', session);
    live = { s: session, stream, parts: old?.parts || [], tags: old?.tags || [], paused: false, heard: Date.now(), lastChunk: Date.now(), sum: {}, smp: {} };
    // Khóa để thẻ thứ hai của cùng app không tưởng nhầm buổi này đã bị ngắt.
    if (navigator.locks) { const me = live; navigator.locks.request('buoi-' + session.id, () => new Promise(r => me.unlock = r)); }
    hookStream(); await startPart();
  } catch (e) { console.error(e); stream.getTracks().forEach(t => t.stop()); live?.unlock?.(); live = null; alarm('start', 'Không bắt đầu ghi được: ' + (e?.message || 'lỗi lưu trữ')); return; }
  people = session.people; document.body.classList.add('live'); $('room').classList.remove('paused'); $('liveName').textContent = session.name; $('btnPause').textContent = 'Ngắt file';
  for (const g of live.tags) live.sum[g.pid] = (live.sum[g.pid] || 0) + (g.end - g.start) / 1000; learn(live.tags);
  paintMode(); drawSeats(); show('room'); paintSeats(); wake(); history.pushState({ live: 1 }, '');
  live.timer = setInterval(tick, 200); tick();
  navigator.storage?.persist?.().catch(() => {});
  navigator.getBattery?.().then(b => { if (live && !b.charging && b.level < .6) { alarm('bat', `Pin còn ${Math.round(b.level * 100)}%. Nên cắm sạc vì màn hình phải sáng suốt buổi.`); setTimeout(() => alarm('bat', ''), 12000); } }).catch(() => {});
  navigator.storage?.estimate?.().then(q => { if (live && q.quota - q.usage < 3e8) alarm('space', 'Bộ nhớ trống còn ít, có thể không đủ cho buổi 3 tiếng.'); }).catch(() => {});
}
$('btnStart').onclick = async () => {
  $('btnStart').disabled = true;
  const d = new Date(), dflt = `Phỏng vấn ${d.getDate()}-${d.getMonth() + 1}-${d.getFullYear()} ${d.getHours()}h${String(d.getMinutes()).padStart(2, '0')}`;
  await begin({ id: String(Date.now()), name: $('sname').value.trim() || dflt, created: Date.now(), people: people.map((p, i) => ({ ...p, name: fallback(p, i) })), events: [], status: 'recording', exported: false });
  $('btnStart').disabled = false;
};
const buf = new Float32Array(1024);
let ticks = 0;
function tick() {
  if (!live) return; const now = Date.now();
  if (live.an && !live.paused) {
    live.an.getFloatTimeDomainData(buf); let s = 0; for (const x of buf) s += x * x; const db = 10 * Math.log10(s / buf.length + 1e-10);
    $('meter').firstElementChild.style.transform = `scaleX(${Math.max(0, Math.min(1, (db + 65) / 50))})`; if (db > -60) live.heard = now;
  }
  if (live.paused) $('meter').firstElementChild.style.transform = 'scaleX(0)';
  if (ticks++ % 5) return;
  const lay = L.layout(live.parts.map(p => ({ ...p, end: p.end || now })));
  $('timer').textContent = L.clock(lay.reduce((a, p) => a + p.len, 0));
  const smp = live.smp, miss = people.filter(p => !smp[p.id]);
  [...$('table').children].forEach((s, i) => { const t = (live.sum[people[i].id] || 0) + (active.has(i) ? (now - active.get(i).start) / 1000 : 0); s.lastElementChild.textContent = (t ? L.clock(t).replace(/^0:/, '') : '') + (smp[people[i].id] ? ' ✓' : ''); });
  const last = lay.at(-1); $('fileNo').textContent = `File ${fileNo()}: ${L.clock(last && last.n === fileNo() ? last.len : 0)}`;
  $('hint').textContent = live.paused ? 'Không ghi âm lúc này. Bấm Tiếp tục để sang file mới.' : miss.length ? `Đè mic lúc từng người tự giới thiệu để lấy mẫu giọng (${people.length - miss.length}/${people.length})` : 'Đã đủ mẫu giọng';
  if (live.paused) return;
  alarm('quiet', now - live.heard > 20000 ? 'Hơn 20 giây không nghe thấy tiếng. Kiểm tra mic có bị che không.' : '');
  if (now - live.lastChunk > 15000 && !live.reviving && !document.hidden) { live.reviving = true; alarm('mic', 'Máy ngừng ghi, đang thử bật lại.'); note('Không nhận được âm thanh'); revive().finally(() => { if (live) { live.reviving = false; live.lastChunk = Date.now(); } }); }
}
$('btnPause').onclick = async () => {
  $('btnPause').disabled = true;
  await serial(async () => {
    if (!live) return;
    if (!live.paused) { releaseAll(); live.paused = true; await live.rec.stopPart(); live.stream.getTracks().forEach(t => t.stop()); alarm('mic', ''); alarm('quiet', ''); }
    else { live.stream = await getMic(); hookStream(); await startPart(); live.paused = false; live.heard = Date.now(); alarm('mic', ''); }
    $('btnPause').textContent = live.paused ? `Tiếp tục (file ${fileNo() + 1})` : 'Ngắt file'; $('room').classList.toggle('paused', live.paused); paintSeats();
  }).catch(e => { console.error(e); alarm('mic', 'Không mở lại được mic. Kiểm tra app khác có đang dùng mic không rồi bấm Tiếp tục.'); });
  $('btnPause').disabled = false;
};
async function stop() {
  if (!live || live.ending) return; releaseAll(); live.ending = true; const me = live;
  await serial(async () => {
    clearInterval(me.timer); if (!me.paused) await me.rec.stopPart(); me.stream.getTracks().forEach(t => t.stop()); me.ac?.close();
    me.s.status = 'done'; await save('sessions', me.s); me.unlock?.(); live = null; lock?.release().catch(() => {});
  });
  document.body.classList.remove('live'); $('room').classList.remove('paused'); for (const k of ['mic', 'quiet', 'wake', 'bat', 'space']) alarm(k, ''); reset(); openDetail(me.s.id);
}
$('btnStop').onclick = async () => { if (await ask('Kết thúc buổi ghi âm?', 'Kết thúc')) stop(); };
function reset() { spare = Array.from({ length: 11 }, (_, i) => mk(i)); $('sname').value = ''; setCount(count); }

document.addEventListener('visibilitychange', () => {
  if (!live) return;
  if (document.hidden) { releaseAll(); note('Rời khỏi app hoặc tắt màn hình'); return; }
  wake(); live.ac?.resume().catch(() => {}); live.heard = Date.now(); note('Quay lại app');
  const tr = live.stream.getAudioTracks()[0];
  if (!live.paused && (tr.readyState === 'ended' || live.rec.state !== 'recording')) revive();
});
addEventListener('beforeunload', e => { if (live) e.preventDefault(); });
addEventListener('popstate', () => { if (live) { history.pushState({ live: 1 }, ''); $('btnStop').click(); } });
$('btnDim').onclick = () => { $('dim').hidden = false; };
let lastTap = 0; $('dim').addEventListener('pointerdown', e => { e.preventDefault(); if (Date.now() - lastTap < 450) setTimeout(() => $('dim').hidden = true, 350); lastTap = Date.now(); });

/* ---------- Danh sách, khôi phục, xuất file ---------- */
async function recover() {
  let found = null;
  for (const s of await getAll('sessions')) {
    if (s.status !== 'recording') continue;
    const fix = async () => {
      const parts = await getAll('parts', s.id); let last = 0;
      for (const p of parts) { if (p.end == null) { p.end = p.last; await put('parts', p); } last = Math.max(last, p.end); }
      for (const t of await getAll('tags', s.id)) if (t.end == null) { t.end = Math.max(t.start, last); await put('tags', t); }
      s.status = 'interrupted'; s.events.push({ t: last || Date.now(), text: 'App bị đóng đột ngột; đã khôi phục phần đã lưu' }); await put('sessions', s); found = s;
    };
    if (navigator.locks) await navigator.locks.request('buoi-' + s.id, { ifAvailable: true }, async l => { if (l) await fix(); }); else await fix();
  }
  return found;
}
const seconds = parts => L.layout(parts).reduce((a, p) => a + p.len, 0);
async function openList() {
  const ss = (await getAll('sessions')).sort((a, b) => b.created - a.created);
  const rows = await Promise.all(ss.map(async s => {
    const b = el('button', 'item'), d = el('span'); d.append(el('strong', '', s.name), el('small', '', `${new Date(s.created).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}, dài ${L.clock(seconds(await getAll('parts', s.id)))}`));
    b.append(d, el('small', '', s.status === 'recording' ? 'Đang ghi' : s.exported ? 'Đã lưu ra file' : 'Chưa lưu ra file')); b.disabled = s.status === 'recording'; b.onclick = () => openDetail(s.id); return b;
  }));
  $('sessions').replaceChildren(...(rows.length ? rows : [el('p', '', 'Chưa có buổi nào.')])); show('list');
}
let cur = null;
async function openDetail(id) {
  const s = await getSession(id), parts = await getAll('parts', id), tags = await getAll('tags', id), lay = L.layout(parts);
  cur = { s, parts, tags }; $('dName').textContent = s.name;
  $('dInfo').textContent = `Dài ${L.clock(seconds(parts))}, ${lay.length} file. Bản ghi chỉ nằm trong máy này.`;
  const bad = s.events.filter(e => /ngắt|dừng|đột ngột|Không nhận|Rời khỏi/.test(e.text));
  $('dNote').hidden = !bad.length; $('dNote').textContent = bad.length ? `Có ${bad.length} lần gián đoạn: ${bad.slice(0, 5).map(e => `${new Date(e.t).toLocaleTimeString('vi-VN')} ${e.text.toLowerCase()}`).join('; ')}${bad.length > 5 ? '…' : ''}. Hãy nghe lại quanh các lúc này.` : '';
  $('dReady').hidden = true; $('dPrep').hidden = false; $('dPrep').disabled = !lay.length; $('dPrep').textContent = 'Chuẩn bị file để lưu';
  $('dParts').replaceChildren(...lay.map(p => {
    const b = el('button', 'item'); b.append(el('span', '', `File ${p.n}`), el('small', '', L.clock(p.len)));
    b.onclick = async () => { const a = el('audio'); a.controls = true; a.src = URL.createObjectURL(new Blob(await partChunks(p.id), { type: p.mime.split(';')[0] })); const w = el('div', 'item'); w.append(a); b.replaceWith(w); a.play().catch(() => {}); }; return b;
  }));
  const segs = L.segments(parts, tags, s.people), smp = L.samples(segs, s.people);
  $('dPeople').replaceChildren(...s.people.map(p => {
    const d = el('div', 'item'), n = el('span'), dot = el('i', 'dot'); dot.style.setProperty('--c', p.color); n.append(dot, p.name);
    d.append(n, el('small', '', L.clock(segs.filter(x => x.pid === p.id).reduce((a, x) => a + x.ket_thuc - x.bat_dau, 0)) + (smp[p.id] ? ', có mẫu giọng' : ', chưa có mẫu giọng'))); return d;
  }));
  show('detail');
}
$('dPrep').onclick = async () => {
  const c = cur; $('dPrep').disabled = true;
  try {
    const z = new L.Zip(), doc = L.documents(c.s, c.parts, c.tags), enc = new TextEncoder(), lay = L.layout(c.parts);
    for (const [i, p] of lay.entries()) { $('dPrep').textContent = `Đang chuẩn bị ${i + 1}/${lay.length}`; await new Promise(r => setTimeout(r)); z.add(doc.names[p.n], await partChunks(p.id)); }
    z.add('nguoi-noi.csv', [enc.encode(doc.csv)]); z.add('phien.json', [enc.encode(doc.json)]); z.add('moc-cho-AI.txt', [enc.encode(doc.txt)]);
    const d = new Date(c.s.created), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    c.file = new File([z.done()], `${day}_${L.slug(c.s.name)}.zip`, { type: 'application/zip' });
    if (cur !== c) return;
    $('dPrep').hidden = true; $('dReady').hidden = false; $('dSave').textContent = `Lưu file về máy (${(c.file.size / 1048576).toFixed(1)} MB)`; $('dShare').hidden = !navigator.canShare?.({ files: [c.file] });
  } catch (e) { console.error(e); $('dPrep').disabled = false; $('dPrep').textContent = 'Chưa chuẩn bị được, bấm để thử lại'; }
};
const exported = async s => { s.exported = true; await put('sessions', s); };
$('dSave').onclick = () => { const c = cur, a = el('a'); a.href = URL.createObjectURL(c.file); a.download = c.file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); exported(c.s); };
$('dShare').onclick = async () => { const c = cur; try { await navigator.share({ files: [c.file] }); exported(c.s); } catch (e) { if (e.name !== 'AbortError') { $('dNote').hidden = false; $('dNote').textContent = 'Máy không gửi được file này. Hãy dùng nút Lưu file về máy.'; } } };
$('dResume').onclick = async () => { if (live) return; $('dResume').disabled = true; const c = cur; show('room'); c.s.events.push({ t: Date.now(), text: 'Ghi tiếp buổi cũ' }); await begin(c.s, c); if (!live) openDetail(c.s.id); $('dResume').disabled = false; };
$('dDelete').onclick = async () => {
  const c = cur; if (!await ask(`Xóa hẳn "${c.s.name}" khỏi máy này? ${c.s.exported ? '' : 'Buổi này CHƯA được lưu ra file. '}Không khôi phục được.`, 'Xóa hẳn')) return;
  const d = await db(), keys = []; for (const p of c.parts) keys.push(...await req(d.transaction('chunks').objectStore('chunks').index('part').getAllKeys(p.id)));
  await tx(['sessions', 'parts', 'tags', 'chunks'], t => { t.objectStore('sessions').delete(c.s.id); c.parts.forEach(p => t.objectStore('parts').delete(p.id)); c.tags.forEach(g => t.objectStore('tags').delete(g.id)); keys.forEach(k => t.objectStore('chunks').delete(k)); }); openList();
};
$('btnList').onclick = $('dBack').onclick = openList; $('listBack').onclick = () => { show('room'); };

setCount(count); show('room');
recover().then(s => { if (s) openDetail(s.id); }).catch(e => { console.error(e); alarm('start', 'Trình duyệt không cho lưu dữ liệu (có thể đang ở chế độ ẩn danh). Hãy mở bằng cửa sổ thường.'); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn(e));
})();
