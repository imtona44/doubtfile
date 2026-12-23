const W = 1920, H = 1080, FPS = 60, LEAD = 0.7, LENGTH = 31 + LEAD;
const VIOLET = '#8A66F0', INK = '#1D1A2B', PAPER = '#F5F2FF', WHITE = '#FFFFFF', RED = '#E5484D', DANGER = '#B3261E', MUTED = '#59616b', LINE = '#c8ccd2';
const canvas = document.getElementById('c');
const g = canvas.getContext('2d', { willReadFrequently: true });
const glyphs = LETTERS.map((d) => new Path2D(d));

// ---------- timing ----------
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, p) => a + (b - a) * p;
const seg = (t, a, d) => clamp((t - a) / d);
const out = (x) => 1 - (1 - x) ** 5;
const inn = (x) => x ** 3;
const io = (x) => (x < 0.5 ? 16 * x ** 5 : 1 - (-2 * x + 2) ** 5 / 2);
const soft = (x) => x * x * x * (x * (x * 6 - 15) + 10);
// A lightly damped spring that starts at rest: 0 to 1 with a small overshoot.
const spring = (t, a, f = 1.7, z = 0.62) => {
  const x = t - a; if (x <= 0) return 0;
  const w = 2 * Math.PI * f, wd = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * x) * (Math.cos(wd * x) + ((z * w) / wd) * Math.sin(wd * x));
};
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const blend = (a, b, p) => { const x = rgb(a), y = rgb(b); return `rgb(${x.map((v, i) => mix(v, y[i], p)).join()})`; };

// ---------- drawing ----------
const at = (x, y, s, r, fn) => { g.save(); g.translate(x, y); if (r) g.rotate(r); g.scale(s, s); fn(); g.restore(); };
const fill = (c) => { g.fillStyle = c; g.fill(); };
const box = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
const alpha = (a, fn) => { if (a <= 0) return; g.save(); g.globalAlpha *= a; fn(); g.restore(); };
function shadow(blur, y, a, fn) { g.save(); g.shadowColor = `rgba(29,26,43,${a})`; g.shadowBlur = blur; g.shadowOffsetY = y; fn(); g.restore(); }
function text(s, x, y, size, color, { weight = 700, font = 'Mont', align = 'left', track = 0 } = {}) {
  g.font = `${weight} ${size}px ${font === 'Mont' ? 'Mont' : '"Segoe UI"'}`; g.letterSpacing = `${track}px`; g.textAlign = align; g.fillStyle = color; g.fillText(s, x, y);
}
// Words rise out of a hidden edge, and leave the same way.
function headline(lines, x, y, size, color, t, a, b) {
  if (t < a || t > b + 0.6) return;
  let n = 0;
  lines.forEach((line, row) => {
    const base = y + row * size * 1.18;
    g.save(); g.beginPath(); g.rect(x - 20, base - size * 0.98, W, size * 1.28); g.clip();
    g.font = `700 ${size}px Mont`; g.letterSpacing = `${-size * 0.02}px`;
    let cx = x;
    for (const word of line.split(' ')) {
      const up = 1 - out(seg(t, a + n * 0.07, 0.85)), off = inn(seg(t, b + n * 0.025, 0.4));
      text(word, cx, base + (up - off) * size * 1.3, size, color, { track: -size * 0.02 });
      cx += g.measureText(word + ' ').width; n++;
    }
    g.restore();
  });
}
function page(w, h, r, cut) {
  const x = -w / 2, y = -h / 2;
  g.beginPath(); g.moveTo(x + r, y); 
  if (cut < 1) g.arcTo(x + w, y, x + w, y + r, r); else { g.lineTo(x + w - Math.max(cut, r * 0.6), y); g.lineTo(x + w, y + Math.max(cut, r * 0.6)); }
  g.lineTo(x + w, y + h - r); g.arcTo(x + w, y + h, x + w - r, y + h, r); g.lineTo(x + r, y + h); g.arcTo(x, y + h, x, y + h - r, r); g.lineTo(x, y + r); g.arcTo(x, y, x + r, y, r); g.closePath();
}
function eye(x, y, lid, tilt, color) {   // lid: -31 is wide open, 31 is shut
  const r = 31, l = clamp(lid, -r, r); if (l > 30) return;
  const a = Math.PI / 2 + tilt, p = Math.acos(l / r);
  g.beginPath(); g.arc(x, y, r, a - p, a + p); g.closePath(); fill(color);
}
// open: 0 shut, 1 open. doubt: 0 plain, 1 the logo's narrowed eye. look: where the eyes point.
function face({ open = 1, doubt = 1, look = [0, 0] }, color) {
  const shut = mix(31, -31, open);
  eye(-40 + look[0], 8 + look[1], shut, 0, color);
  eye(40 + look[0], 8 + look[1], Math.max(shut, mix(-31, -6, doubt)), mix(0, -Math.PI / 12, doubt), color);
}
function symbol(body, eyes, look) { page(168, 224, 20, 56); fill(body); g.save(); page(168, 224, 20, 56); g.clip(); face(look, eyes); g.restore(); }
function letters(color, t, a, step = 0.045) {   // drawn in the logo file's coordinates
  g.save(); g.beginPath(); g.rect(240, 40, 1000, 168); g.clip();
  glyphs.forEach((p, i) => { const e = 1 - out(seg(t, a + i * step, 0.8)); if (e >= 1) return; g.save(); g.translate(0, e * 170); g.fillStyle = color; g.fill(p); g.restore(); });
  g.restore();
}
const disc = (x, y, r, c) => { if (r <= 0) return; g.beginPath(); g.arc(x, y, r, 0, 7); fill(c); };

// ---------- the photo, and what hides in it ----------
function hills(points, c) { g.beginPath(); g.moveTo(-400, 400); points.forEach(([x, y], i) => { if (i === 0) g.lineTo(x, y); else { const [a, b] = points[i - 1]; g.bezierCurveTo((a + x) / 2, b, (a + x) / 2, y, x, y); } }); g.lineTo(400, 400); g.closePath(); fill(c); }
function photo(t) {
  const d = t * 5;
  const sky = g.createLinearGradient(0, -230, 0, 170); sky.addColorStop(0, '#7D6BE0'); sky.addColorStop(0.55, '#F2A7B8'); sky.addColorStop(1, '#FFD9A0'); g.fillStyle = sky; g.fillRect(-300, -240, 600, 480);
  disc(70, 5 - d * 0.6, 62, '#FFF1CF');
  hills([[-400, 60], [-210 - d, -20], [-60 - d, 70], [120 - d, 0], [260 - d, 60], [400, 10]], '#A877C9');
  hills([[-400, 90], [-150 - d * 2, 60], [60 - d * 2, 120], [230 - d * 2, 50], [400, 110]], '#6B4FA8');
  hills([[-400, 190], [-200 - d * 3, 130], [30 - d * 3, 185], [240 - d * 3, 140], [400, 190]], '#38285F');
}
const HEX = [...Array(260)].map((_, i) => ((i * 7919 + 104729 * ((i * i) % 97)) % 256).toString(16).padStart(2, '0').toUpperCase());
function inside(t, a) {
  g.fillStyle = '#12101C'; g.fillRect(-300, -240, 600, 480);
  g.font = '600 21px Consolas, monospace'; g.letterSpacing = '0px'; g.textAlign = 'left';
  const roll = (t - a) * 22;
  for (let r = -1; r < 15; r++) for (let c = 0; c < 13; c++) { const y = -225 + r * 36 + (roll % 36); g.fillStyle = `rgba(160,140,240,${0.16 + 0.1 * Math.sin(c * 1.7 + r * 2.3)})`; g.fillText(HEX[(((r - Math.floor(roll / 36)) * 13 + c) % 260 + 260) % 260], -262 + c * 42, y); }
  const s = spring(t, a + 0.75, 1.9, 0.55); if (s <= 0) return;
  at(0, 5, s, 0, () => {
    const pulse = 0.5 + 0.5 * Math.sin((t - a) * Math.PI * 2);
    box(-172 - pulse * 10, -62 - pulse * 10, 344 + pulse * 20, 124 + pulse * 20, 34); fill('rgba(229,72,77,.22)');
    box(-172, -62, 344, 124, 26); fill(RED); text('setup.exe', 0, 18, 52, WHITE, { align: 'center', track: -1 });
  });
}
function card(t, sweep, a, bare) {   // 600 x 640, centred
  if (!bare) shadow(70, 34, 0.28, () => { box(-300, -320, 600, 640, 36); fill(WHITE); });
  g.save(); box(-268, -288, 536, 480, 18); g.clip(); g.translate(0, -48); photo(t);
  if (sweep > 0) { const x = mix(-290, 290, sweep); g.save(); g.beginPath(); g.rect(-300, -250, x + 300, 500); g.clip(); inside(t, a); g.restore();
    if (sweep < 1) { const l = g.createLinearGradient(x - 120, 0, x, 0); l.addColorStop(0, 'rgba(138,102,240,0)'); l.addColorStop(1, 'rgba(138,102,240,.65)'); g.fillStyle = l; g.fillRect(x - 120, -250, 120, 500); g.fillStyle = WHITE; g.fillRect(x - 3, -250, 6, 500); } }
  g.restore();
  text('holiday.jpg', -264, 264, 40, INK, { track: -0.8 });
}

// ---------- demo ----------
const DROP = 14.0, FOUND = 15.9;
const BUTTON = [1620, 520], TOAST = [1490, 866];
const cursorAt = (t) => { const p = soft(seg(t, 12.75, 1.2)), q = io(seg(t, 14.35, 1.2)); return [mix(mix(760, BUTTON[0], p), 700, q), mix(mix(1190, BUTTON[1], p) - Math.sin(p * Math.PI) * 60, 1210, q)]; };
const ui = (str, x, y, size, c, weight = 400) => text(str, x, y, size, c, { font: 'ui', weight });
function appWindow(t) {   // a browser on a photo website. Top left is 0,0; the size is 1060 x 800
  shadow(90, 40, 0.24, () => { box(0, 0, 1060, 800, 24); fill(WHITE); });
  g.save(); box(0, 0, 1060, 800, 24); g.clip();
  g.fillStyle = '#E4DFF6'; g.fillRect(0, 0, 1060, 62); box(20, 12, 270, 70, 14); fill(WHITE); g.fillStyle = WHITE; g.fillRect(0, 62, 1060, 62);
  box(38, 27, 24, 24, 7); fill('#F2A7B8'); ui('Holiday photos', 74, 46, 21, INK);
  g.fillStyle = '#b9b2d4'; for (const x of [960, 994, 1028]) { g.beginPath(); g.arc(x, 31, 7, 0, 7); g.fill(); }
  box(28, 72, 840, 42, 21); fill('#F1EEF9'); ui('photos.example', 52, 100, 21, MUTED);
  g.fillStyle = '#E7E3F2'; g.fillRect(0, 123, 1060, 1.5);
  // the page
  g.save(); box(44, 166, 560, 448, 18); g.clip(); g.translate(324, 390); g.scale(560 / 600, 448 / 480); photo(4 + t * 0.1); g.restore();
  ui('Sunset over', 644, 206, 44, INK, 700); ui('the hills', 644, 260, 44, INK, 700); ui('holiday.jpg', 644, 306, 24, MUTED);
  const press = 1 - 0.05 * Math.sin(seg(t, DROP - 0.1, 0.3) * Math.PI), near = seg(t, 13.65, 0.2) * (1 - seg(t, 14.5, 0.3));
  at(830, 380, press, 0, () => { box(-186, -42, 372, 84, 42); fill(blend(INK, '#3B3557', near)); text('Download', 0, 11, 31, WHITE, { font: 'ui', weight: 600, align: 'center' }); });
  g.fillStyle = '#ECE9F5'; for (const [x, y, w] of [[644, 462, 372], [644, 498, 330], [644, 534, 250], [44, 652, 560], [44, 688, 480], [44, 724, 520]]) { box(x, y, w, 16, 8); g.fill(); }
  // the toolbar: a download that fills up, then Doubtfile's icon
  const got = soft(seg(t, 14.45, 0.75)), ring = 1 - seg(t, 15.5, 0.3);
  at(918, 93, 1 + 0.12 * Math.sin(seg(t, 14.6, 0.35) * Math.PI), 0, () => {
    g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = 3.5; g.strokeStyle = INK; g.beginPath(); g.moveTo(0, -11); g.lineTo(0, 5); g.moveTo(-7, -1); g.lineTo(0, 6); g.lineTo(7, -1); g.moveTo(-10, 12); g.lineTo(10, 12); g.stroke();
    if (got > 0) alpha(ring, () => { g.lineWidth = 4; g.strokeStyle = VIOLET; g.beginPath(); g.arc(0, 0, 22, -Math.PI / 2, -Math.PI / 2 + got * Math.PI * 2); g.stroke(); });
  });
  const seek = seg(t, 15.0, 0.9), hop = Math.sin(seg(t, FOUND, 0.4) * Math.PI);
  at(990, 93 - hop * 6, 0.165 * (1 + 0.55 * soft(seg(t, 15.0, 0.25)) * (1 - seg(t, FOUND + 0.4, 0.4))), 0, () => symbol(VIOLET, WHITE, { doubt: spring(t, FOUND, 2.2, 0.55), look: [Math.sin(seek * Math.PI * 4) * 9 * (seek < 1), 0] }));
  const b = spring(t, FOUND, 2.4, 0.5); if (b > 0) at(1006, 106, b, 0, () => { box(-12, -12, 24, 24, 7); fill(DANGER); text('!', 0, 7, 20, WHITE, { font: 'ui', weight: 700, align: 'center' }); });
  g.restore();
}
// The file on its way from the button to the toolbar.
function flight(t) {
  const p = seg(t, DROP + 0.02, 0.72); if (p <= 0 || p >= 1) return;
  const e = soft(p), x = mix(BUTTON[0], 1708, e), y = mix(BUTTON[1], 233, e) - Math.sin(e * Math.PI) * 70;
  at(x, y, mix(0.05, 0.3, out(seg(p, 0, 0.4))) * (1 - 0.88 * inn(seg(p, 0.45, 0.55))), 0.12 * Math.sin(e * Math.PI), () => card(4, 0, 0));
}
function toast(t) {   // the extension's real warning
  const e = spring(t, FOUND, 1.5, 0.74); if (e <= 0) return;
  at(TOAST[0] + (1 - e) * 900, TOAST[1], 1, 0, () => {
    shadow(70, 26, 0.32, () => { box(-370, -112, 740, 224, 26); fill(WHITE); });
    at(-286, 0, 0.56, 0, () => symbol(VIOLET, WHITE, { doubt: 1 }));
    ui('Dangerous: holiday.jpg', -200, -46, 33, DANGER, 700);
    ui('There is a program hidden inside this file.', -200, 4, 27, '#000'); ui("Don't open it. Click to see details.", -200, 44, 27, '#000');
  });
}
function pointer(x, y, s) { at(x, y, s, 0, () => shadow(12, 5, 0.35, () => { g.beginPath(); [[0, 0], [0, 47], [11, 37], [18, 54], [27, 50], [20, 34], [35, 33]].forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); g.closePath(); g.lineWidth = 5; g.lineJoin = 'round'; g.strokeStyle = WHITE; g.stroke(); fill(INK); })); }

// ---------- three facts ----------
function laptop(t, a) {
  const o = out(seg(t, a, 0.9));
  at(0, 0, 1, 0, () => {
    g.save(); g.translate(0, 170); g.scale(1, mix(0.04, 1, o)); box(-270, -360, 540, 350, 26); fill('#3A3456'); box(-246, -336, 492, 302, 12); fill(PAPER);
    const s = spring(t, a + 0.35, 1.7, 0.55); at(0, -185, s * 0.95, 0, () => symbol(VIOLET, WHITE, { doubt: out(seg(t, a + 0.95, 0.35)) })); g.restore();
    box(-340, 164, 680, 34, 17); fill('#5A5280');
  });
}
function files(t, a) {
  ['photo.jpg', 'invoice.pdf', 'holiday.jpg'].forEach((name, i) => { const s = out(seg(t, a + i * 0.08, 0.8)); alpha(s, () => { g.save(); g.translate((1 - s) * 160, -160 + i * 160);
    box(-310, -64, 620, 128, 32); fill('rgba(255,255,255,.17)'); text(name, -268, 15, 44, WHITE, { weight: 600, track: -0.8 });
    const p = spring(t, a + 0.74 + i * 0.14, 2, 0.55); at(236, 0, 0.42 * p, 0, () => symbol(WHITE, VIOLET, { doubt: i === 2 ? spring(t, a + 1.12, 2, 0.6) : 0 })); g.restore(); }); });
}
function wifi(t, a) {
  g.lineCap = 'round'; g.lineWidth = 44;
  const cut = io(seg(t, a + 0.65, 0.5));
  [0, 1, 2].forEach((i) => { const e = out(seg(t, a + 0.08 + i * 0.1, 0.7)); if (!e) return; const half = (Math.PI / 4) * e; g.strokeStyle = blend(VIOLET, '#D5CBF5', cut); g.beginPath(); g.arc(0, 150, 110 + i * 92, -Math.PI / 2 - half, -Math.PI / 2 + half); g.stroke(); });
  disc(0, 135, 34 * out(seg(t, a, 0.6)), blend(VIOLET, '#D5CBF5', cut));
  if (cut > 0) { const x = mix(-190, 190, cut), y = mix(-190, 190, cut); g.strokeStyle = PAPER; g.lineWidth = 84; g.beginPath(); g.moveTo(-190, -190); g.lineTo(x, y); g.stroke(); g.strokeStyle = INK; g.lineWidth = 40; g.beginPath(); g.moveTo(-190, -190); g.lineTo(x, y); g.stroke(); }
}
const FACTS = [
  { a: 20, bg: INK, fg: WHITE, lines: ['Checks on', 'your computer.'], art: laptop },
  { a: 22, bg: VIOLET, fg: WHITE, lines: ['Checks every', 'download.'], art: files },
  { a: 24, bg: PAPER, fg: INK, lines: ['Works', 'offline.'], art: wifi },
];
// A panel pushes up over the last one, which drifts away more slowly.
function panel(t, a, bg, fn, next) {
  const p = io(seg(t, a - 0.4, 0.8)); if (p <= 0) return;
  const gone = next === undefined ? 0 : io(seg(t, next - 0.4, 0.8)); if (gone >= 1) return;
  g.save(); g.translate(0, (1 - p) * H); g.beginPath(); g.rect(0, 0, W, H + 2); g.clip(); g.fillStyle = bg; g.fillRect(0, 0, W, H + 2); g.translate(0, -gone * H * 0.35); fn(); g.restore();
}

// ---------- film ----------
function opening(t) {
  g.fillStyle = PAPER; g.fillRect(0, 0, W, H);
  const dark = io(seg(t, 3.75, 1.0)); disc(1370, 540, dark * 1700, INK);
  headline(['This looks like', 'a holiday photo.'], 150, 500, 92, INK, t, 0.35, 3.45);
  headline(["It's hiding", 'a program.'], 150, 500, 112, WHITE, t, 4.45, 7.3);
  // The card turns into the logo.
  const m = io(seg(t, 7.55, 0.9)), enter = spring(t, 0.15, 1.05, 0.72), sweep = soft(seg(t, 4.15, 1.15));
  const lock = io(seg(t, 9.7, 0.75)), away = io(seg(t, 11.55, 0.95));
  const float = Math.sin(t * 1.3) * 9 * (1 - m), tilt = (mix(0.16, 0.045, enter) + Math.sin(t * 0.9) * 0.012) * (1 - m);
  const push = 1 + 0.05 * soft(seg(t, 4.0, 3.6));
  let x = mix(1370, 960, m), y = mix(mix(1500, 540, enter), 540, m) + float;
  const S = 1.3;   // logo scale while the name shows
  x = mix(x, 960 - (WORD_END / 2 - 128 + 22) * S, lock);
  if (m < 1) at(x, y, mix(push, 1, m), tilt - m * 0.1 * (1 - m) * 4, () => {
    if (m === 0) return card(t, sweep, 4.15);
    const w = mix(600, 168 * 1.9, m), h = mix(640, 224 * 1.9, m);
    page(w, h, mix(36, 38, m), mix(0, 56 * 1.9, m)); fill(blend('#FFFFFF', VIOLET, seg(m, 0.15, 0.6)));
    alpha(1 - seg(m, 0.05, 0.4), () => { g.scale(w / 600, h / 640); card(t, sweep, 4.15, true); });
  });
  if (m === 1) {
    if (away > 0) disc(mix(x, 345, away), 540, io(seg(t, 11.5, 1.15)) * 2200, PAPER);
    const s = mix(mix(1.9, S, lock), 2.05, away), px = mix(x, 345, away), py = mix(y, 690, away);
    const lx = px + 0, open = out(seg(t, 8.55, 0.35)) * (1 - blink(t, 9.25) );
    // The name stays in the logo's own coordinates.
    if (lock > 0 && t < 12.2) { const off = inn(seg(t, 11.3, 0.4)); if (off < 1) at(x - 128 * S, 540 - 128 * S, S, 0, () => { g.save(); g.beginPath(); g.rect(230, 30, 1100, 190); g.clip(); g.translate(0, -off * 190); letters(WHITE, t, 10.22); g.restore(); }); }
    const [cx, cy] = cursorAt(t), watch = soft(seg(t, 12.4, 0.5));
    const glance = Math.sin(seg(t, 8.95, 0.9) * Math.PI * 2) * 7 * (1 - seg(t, 9.8, 0.1));
    const turn = io(seg(t, FOUND, 0.5)), dx = mix(cx, TOAST[0], turn) - px, dy = mix(cy, TOAST[1], turn) - py, d = Math.hypot(dx, dy);
    const look = [glance + (dx / d) * 7 * watch, (dy / d) * 9 * watch];
    const doubt = mix(spring(t, 9.75, 2, 0.6), 0, io(seg(t, 12.2, 0.4))) + spring(t, FOUND, 2.2, 0.55);
    const hop = Math.sin(seg(t, FOUND, 0.45) * Math.PI) * -26;
    const zoom = soft(seg(t, 17.15, 1.3));
    g.save(); camera(zoom);
    if (t > 11.9) {
      headline(['Download', 'a file.'], 90, 270, 68, INK, t, 12.5, 15.35); headline(['Doubtfile', 'checks it.'], 90, 270, 68, INK, t, 15.75, 16.95);
      const rise = spring(t, 12.0, 1.15, 0.8); if (rise > 0) at(790, mix(1200, 140, rise), 1, 0, () => appWindow(t));
    }
    alpha(1, () => at(lx, py + hop + Math.sin(t * 1.6) * 5 * soft(seg(t, 12.5, 1)), s, 0, () => symbol(VIOLET, WHITE, { open: open * (1 - blink(t, 13.1)) * (1 - blink(t, 18.4)), doubt, look })));
    if (t > 12.5) {
      flight(t); toast(t);
      pointer(cx, cy, 1.15 * (1 - 0.14 * Math.sin(seg(t, DROP - 0.12, 0.3) * Math.PI)));
    }
    g.restore();
  }
}
const blink = (t, a) => Math.sin(seg(t, a, 0.24) * Math.PI);
const camera = (z) => { const s = mix(1, 1.5, z); g.translate((960 - 1490 * 1.5) * z, (540 - 850 * 1.5) * z); g.scale(s, s); };
function ending(t) {
  const s = spring(t, 26.25, 1.35, 0.62), S = 1.25, lx = 960 - (WORD_END / 2 + 22) * S;
  const slide = io(seg(t, 26.85, 0.75)), y = 455;
  at(mix(960, lx + 128 * S, slide), y, s * mix(1.9, S, slide), 0, () => symbol(WHITE, VIOLET, { open: out(seg(t, 26.55, 0.3)) * (1 - blink(t, 28.9)), doubt: spring(t, 27.35, 2, 0.58) + 0.35 * Math.sin(seg(t, 29.2, 0.5) * Math.PI) }));
  at(lx, y - 128 * S, S, 0, () => letters(WHITE, t, 27.42));
  g.save(); g.beginPath(); g.rect(0, 640, W, 90); g.clip(); const e = 1 - out(seg(t, 27.8, 0.9)); text('Check if a file is hiding something', 960, 704 + e * 90, 52, WHITE, { align: 'center', weight: 600, track: -0.6 }); g.restore();
  alpha(soft(seg(t, 28.5, 0.8)), () => text('A browser extension for JPG and PDF files. Keep your antivirus on, too.', 960, 960, 30, WHITE, { align: 'center', weight: 500 }));
}
// The first frame is what video players show before anyone presses play.
function poster(time) {
  const p = seg(time, 0.3, 0.6); if (p >= 1) return;
  const S = 1.45, left = 960 - (WORD_END / 2 + 22) * S;
  alpha(1 - seg(p, 0.35, 0.65), () => { g.translate(0, -inn(p) * 420);
    at(left + 128 * S, 470, S, 0, () => symbol(VIOLET, WHITE, {})); at(left, 470 - 128 * S, S, 0, () => glyphs.forEach((path) => { g.fillStyle = INK; g.fill(path); }));
    text('Check if a file is hiding something', 960, 780, 56, INK, { align: 'center', weight: 600, track: -0.6 }); });
}
function draw(time) {
  const t = time - LEAD;
  g.reset();
  const push = io(seg(t, 19.6, 0.8));
  if (t < 20.4) { g.save(); g.translate(0, -push * H * 0.35); opening(t); g.restore(); }
  FACTS.forEach((f, i) => panel(t, f.a, f.bg, () => { headline(f.lines, 150, 515, 108, f.fg, t, f.a - 0.2, 99); at(1440, 540, 0.98, 0, () => f.art(t, f.a)); }, FACTS[i + 1]?.a ?? 26));
  panel(t, 26, VIOLET, () => ending(t));
  poster(time);
}

// Averages several moments inside each frame, as a camera shutter does.
function frame(n, samples = 8) {
  if (samples === 1) return draw(n / FPS);
  const sum = new Uint16Array(W * H * 4);
  for (let k = 0; k < samples; k++) { draw((n + (k / samples - 0.5) * 0.5) / FPS); const d = g.getImageData(0, 0, W, H).data; for (let i = 0; i < d.length; i++) sum[i] += d[i]; }
  const o = g.createImageData(W, H), half = samples >> 1; for (let i = 0; i < sum.length; i++) o.data[i] = (sum[i] + half) / samples;
  g.reset(); g.putImageData(o, 0, 0);
}
async function grab(n, samples, type = 'image/png') { frame(n, samples); const b = await new Promise((r) => canvas.toBlob(r, type, 0.9)); return new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.readAsDataURL(b); }); }
window.ready = Promise.all([500, 600, 700].map((w) => document.fonts.load(`${w} 40px Mont`)));
