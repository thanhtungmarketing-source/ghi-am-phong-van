// Phần tính toán thuần (không đụng giao diện): mốc thời gian, bảng xuất, file zip.
(() => {
'use strict';
const pad = (n, w = 2) => String(n).padStart(w, '0');
const clock = s => { s = Math.max(0, s); const t = Math.floor(s); return `${Math.floor(t / 3600)}:${pad(Math.floor(t / 60) % 60)}:${pad(t % 60)}`; };
const clockMs = s => { const ms = Math.round(Math.max(0, s) * 1000); return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}.${pad(ms % 1000, 3)}`; };
const slug = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'khong-ten';
const r3 = x => Math.round(x * 1000) / 1000;

// Mỗi lần ngắt rồi tiếp tục là một file. Nếu hai file lỡ gối nhau thì file sau bắt đầu ở đâu, file trước tính tới đó.
function layout(parts) {
  const ps = parts.filter(p => p.start && p.end > p.start).sort((a, b) => a.start - b.start);
  let total = 0;
  return ps.map((p, i) => {
    const end = i + 1 < ps.length ? Math.min(p.end, ps[i + 1].start) : p.end;
    const o = { ...p, effEnd: end, len: (end - p.start) / 1000, offset: total };
    total += o.len; return o;
  });
}
function segments(parts, tags, people) {
  const out = [], byId = Object.fromEntries(people.map(p => [p.id, p]));
  for (const p of layout(parts)) for (const t of tags) {
    const a = Math.max(t.start, p.start), b = Math.min(t.end ?? p.effEnd, p.effEnd);
    if (b <= a) continue;
    const others = [...new Set(tags.filter(o => o.pid !== t.pid && Math.min(o.end ?? p.effEnd, b) > Math.max(o.start, a)).map(o => byId[o.pid].name))];
    out.push({ pid: t.pid, nguoi: byId[t.pid].name, vai_tro: byId[t.pid].role, doan: p.n, bat_dau: r3((a - p.start) / 1000), ket_thuc: r3((b - p.start) / 1000),
      bat_dau_toan_buoi: r3(p.offset + (a - p.start) / 1000), ket_thuc_toan_buoi: r3(p.offset + (b - p.start) / 1000), noi_cung: others, gio_thuc: new Date(a).toISOString() });
  }
  return out.sort((a, b) => a.bat_dau_toan_buoi - b.bat_dau_toan_buoi);
}
// Mẫu giọng = lần đầu tiên người đó được gán MỘT MÌNH từ 4 giây trở lên (lấy tối đa 15 giây).
function samples(segs, people) {
  const res = {};
  for (const p of people) {
    for (const s of segs.filter(x => x.pid === p.id)) {
      let free = [[s.bat_dau, s.ket_thuc]];
      for (const o of segs) if (o.pid !== p.id && o.doan === s.doan)
        free = free.flatMap(([a, b]) => o.ket_thuc <= a || o.bat_dau >= b ? [[a, b]] : [[a, o.bat_dau], [o.ket_thuc, b]].filter(([x, y]) => y > x));
      const ok = free.find(([a, b]) => b - a >= 4);
      if (ok) { res[p.id] = { doan: s.doan, bat_dau: r3(ok[0]), ket_thuc: r3(Math.min(ok[1], ok[0] + 15)) }; break; }
    }
  }
  return res;
}
// Chia cả buổi thành các lượt liên tiếp: mỗi lượt là một nhóm người đang được gán (rỗng = chưa gán tên).
function turns(parts, tags) {
  const out = [];
  for (const p of layout(parts)) {
    const ev = [];
    for (const t of tags) { const a = Math.max(t.start, p.start), b = Math.min(t.end ?? p.effEnd, p.effEnd); if (b > a) ev.push([a, 1, t.pid], [b, -1, t.pid]); }
    ev.sort((x, y) => x[0] - y[0] || x[1] - y[1]); ev.push([p.effEnd, 0, null]);
    const on = new Map(); let at = p.start;
    for (const [t, d, pid] of ev) {
      if (t > at) {
        const pids = [...on.keys()].sort(), a = p.offset + (at - p.start) / 1000, b = p.offset + (t - p.start) / 1000, last = out.at(-1);
        if (last && last.doan === p.n && last.pids.join() === pids.join()) last.b = b; else out.push({ a, b, pids, doan: p.n });
        at = t;
      }
      if (d) { const n = (on.get(pid) || 0) + d; n ? on.set(pid, n) : on.delete(pid); }
    }
  }
  return out;
}
const csvCell = v => { v = String(v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
function documents(session, parts, tags) {
  const lay = layout(parts), segs = segments(parts, tags, session.people), smp = samples(segs, session.people);
  const file = p => `file-${pad(p.n)}.${p.mime.includes('mp4') ? 'm4a' : 'webm'}`;
  const names = Object.fromEntries(lay.map(p => [p.n, file(p)]));
  const rows = [['so_file', 'file', 'bat_dau', 'ket_thuc', 'bat_dau_giay', 'ket_thuc_giay', 'bat_dau_toan_buoi', 'ket_thuc_toan_buoi', 'nguoi_noi', 'vai_tro', 'noi_cung_luc_voi']];
  for (const s of segs) rows.push([s.doan, names[s.doan], clockMs(s.bat_dau), clockMs(s.ket_thuc), s.bat_dau, s.ket_thuc, clockMs(s.bat_dau_toan_buoi), clockMs(s.ket_thuc_toan_buoi), s.nguoi, s.vai_tro, s.noi_cung.join(' + ')]);
  const json = {
    dinh_dang: 'ghi-am-phong-van/1', ten_buoi: session.name, bat_dau_luc: lay[0] ? new Date(lay[0].start).toISOString() : null, tong_giay: r3(lay.reduce((a, p) => a + p.len, 0)),
    nguoi: session.people.map(p => ({ ten: p.name, vai_tro: p.role, mau_giong: smp[p.id] ? { file: names[smp[p.id].doan], ...smp[p.id] } : null })),
    doan: lay.map(p => ({ so: p.n, file: names[p.n], giay: r3(p.len), bat_dau_toan_buoi: r3(p.offset), gio_thuc: new Date(p.start).toISOString() })),
    moc_nguoi_noi: segs.map(({ pid, ...s }) => ({ file: names[s.doan], ...s })),
    su_co: (session.events || []).map(e => ({ gio_thuc: new Date(e.t).toISOString(), noi_dung: e.text })),
    ghi_chu: 'Mốc do người điều phối đè nút, có thể lệch khoảng 1 giây. Quãng không có mốc nghĩa là CHƯA XÁC ĐỊNH người nói.'
  };
  const L = [`BUỔI: ${session.name}`, `NGƯỜI THAM GIA: ${session.people.map(p => `${p.name} (${p.role})`).join(', ')}`, '',
    'CÁCH DÙNG BẢNG MỐC NÀY KHI GỠ BĂNG',
    '- Mốc ghi tên ai thì lời trong quãng đó là của người ấy. Mốc do người bấm tay, có thể trễ khoảng 1 giây ở đầu và cuối.',
    '- Mốc ghi nhiều tên nghĩa là những người đó cùng nói; hãy tách lời theo giọng.',
    '- Quãng KHÔNG có mốc: chưa xác định người nói. Suy luận theo giọng và nội dung; phần suy luận ghi thêm "(đoán)". Không chắc thì ghi "Chưa rõ".',
    '- Chỉ dùng các tên trong danh sách trên.', ''];
  for (const p of lay) {
    L.push(`=== FILE ${p.n}: ${names[p.n]} (dài ${clock(p.len)}) ===`);
    const here = segs.filter(s => s.doan === p.n), cuts = [...new Set(here.flatMap(s => [s.bat_dau, s.ket_thuc]))].sort((a, b) => a - b);
    if (!here.length) L.push('(không có mốc nào)');
    for (let i = 0; i + 1 < cuts.length; i++) {
      const on = here.filter(s => s.bat_dau <= cuts[i] && s.ket_thuc >= cuts[i + 1]);
      if (on.length) L.push(`[${clockMs(cuts[i]).slice(0, -2)} - ${clockMs(cuts[i + 1]).slice(0, -2)}] ${[...new Set(on.map(s => s.nguoi))].join(' + ')}`);
    }
    L.push('');
  }
  L.push('=== MẪU GIỌNG (nghe để nhận ra từng người) ===');
  for (const p of session.people) L.push(smp[p.id] ? `${p.name}: ${names[smp[p.id].doan]}, từ ${clockMs(smp[p.id].bat_dau).slice(0, -2)} đến ${clockMs(smp[p.id].ket_thuc).slice(0, -2)}` : `${p.name}: chưa có mẫu`);
  return { names, json: JSON.stringify(json, null, 2), csv: '\ufeff' + rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n', txt: '\ufeff' + L.join('\r\n') + '\r\n' };
}

const CRC = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
// entries: [{name, chunks:[Uint8Array]}] -> Blob zip không nén (âm thanh vốn đã nén).
class Zip {
  constructor() { this.body = []; this.dir = []; this.pos = 0; this.count = 0; }
  add(name, chunks) {
    let crc = -1, size = 0;
    for (const c of chunks) { size += c.length; for (let i = 0; i < c.length; i++) crc = CRC[(crc ^ c[i]) & 255] ^ (crc >>> 8); }
    crc = (crc ^ -1) >>> 0;
    const nm = new TextEncoder().encode(name), d = new Date();
    const time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, date = (d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate();
    const head = (sig, central) => {
      const v = new DataView(new ArrayBuffer(central ? 46 : 30)); let o = 0;
      const u16 = x => { v.setUint16(o, x, true); o += 2; }, u32 = x => { v.setUint32(o, x, true); o += 4; };
      u32(sig); if (central) u16(20); u16(20); u16(0x800); u16(0); u16(time); u16(date); u32(crc); u32(size); u32(size); u16(nm.length); u16(0);
      if (central) { u16(0); u16(0); u16(0); u32(0); u32(this.pos); }
      return new Uint8Array(v.buffer);
    };
    this.dir.push(head(0x02014b50, true), nm);
    // Gói từng file thành Blob để trình duyệt có thể đẩy ra đĩa thay vì giữ trong bộ nhớ.
    this.body.push(new Blob([head(0x04034b50, false), nm, ...chunks]));
    this.pos += 30 + nm.length + size; this.count++;
  }
  done() {
    const dirSize = this.dir.reduce((a, b) => a + b.length, 0), v = new DataView(new ArrayBuffer(22));
    v.setUint32(0, 0x06054b50, true); v.setUint16(8, this.count, true); v.setUint16(10, this.count, true); v.setUint32(12, dirSize, true); v.setUint32(16, this.pos, true);
    return new Blob([...this.body, ...this.dir, v.buffer], { type: 'application/zip' });
  }
}
globalThis.Logic = { clock, clockMs, slug, layout, segments, samples, turns, documents, Zip };
})();
