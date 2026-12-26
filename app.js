// «Шпион» для iPhone — экраны и эффекты. Перенос MainActivity, Ui, Bits, BgView, GlowButton, GlitchText,
// PrintView, RingView из Android-версии 1.7. 1 dp = 1 px CSS.
(function () {
  'use strict';
  const { Game, Round, WordPool, Packs, secure, JRandom, javaHash } = window.Shpion;
  const VERSION = '1.7.1';

  // ================= палитра и помощники =================
  const C = {
    BG: '#05080A', SURFACE2: '#111C19', LINE: '#1C3A31', TEXT: '#E9FFF1', TEXT2: '#8AA398', TEXT3: '#4C6359',
    GREEN: '#33FF85', GREEN2: '#0FCB5C', ON_GREEN: '#021A0B', RED: '#FF3355', CYAN: '#3BE6FF',
  };
  const rgbOf = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const rgba = (c, a) => { const [r, g, b] = Array.isArray(c) ? c : rgbOf(c); return `rgba(${r | 0},${g | 0},${b | 0},${a})`; };
  const now = () => performance.now();
  const DPR = () => Math.min(window.devicePixelRatio || 1, 3);

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function mono(text, size, color) { const e = el('div', 'mono', text); e.style.fontSize = size + 'px'; e.style.color = color; return e; }
  function body(text, size, color) { const e = el('div', 'body', text); e.style.fontSize = size + 'px'; e.style.color = color; e.style.whiteSpace = 'pre-line'; return e; }
  function space(h) { const e = el('div'); e.style.height = h + 'px'; e.style.flexShrink = '0'; return e; }
  const grow = () => el('div', 'grow');
  const hgrow = () => el('div', 'hgrow');
  function row(...kids) { const r = el('div', 'row'); kids.forEach(k => k && r.appendChild(k)); return r; }
  function dot(color) { const d = el('div', 'dot'); d.style.setProperty('--c', color); return d; }
  function dashed() { return el('div', 'dashed'); }
  function withMargin(e, t, r, b, l) { e.style.margin = `${t}px ${r}px ${b}px ${l}px`; return e; }

  function sizeCanvas(cv, w, h) {
    const d = DPR();
    cv.width = Math.max(1, Math.round(w * d));
    cv.height = Math.max(1, Math.round(h * d));
    cv.style.width = w + 'px';
    cv.style.height = h + 'px';
    const ctx = cv.getContext('2d');
    ctx.setTransform(d, 0, 0, d, 0, 0);
    return ctx;
  }

  /** Текст с разрядкой на canvas (letterSpacing в em, как setLetterSpacing на Android). */
  function spacedWidth(ctx, s, sp) {
    let w = 0;
    for (const ch of s) w += ctx.measureText(ch).width + sp;
    return s.length ? w - sp : 0;
  }
  function drawSpaced(ctx, s, x, y, sp, center) {
    const w = spacedWidth(ctx, s, sp);
    let cx = center ? x - w / 2 : x;
    ctx.textAlign = 'left';
    for (const ch of s) { ctx.fillText(ch, cx, y); cx += ctx.measureText(ch).width + sp; }
  }

  // общий цикл анимации: компоненты рисуют себя, пока они на экране
  const loops = new Set();
  function loop(node, fn) { loops.add({ node, fn, seen: false }); }
  function frame(t) {
    for (const l of loops) {
      if (l.node.isConnected) { l.seen = true; l.fn(t); } else if (l.seen) loops.delete(l);
    }
    requestAnimationFrame(frame);
  }

  // смягчения как у Android-интерполяторов
  const EASE = {
    decel: 'cubic-bezier(.165,.84,.44,1)',
    over14: 'cubic-bezier(.3,1.45,.5,1)', over16: 'cubic-bezier(.3,1.6,.5,1)', over2: 'cubic-bezier(.3,1.9,.5,1)',
    accel: 'cubic-bezier(.6,.02,.95,.45)',
  };

  // ================= вибрация =================
  // На iPhone navigator.vibrate нет. В Safari 18+ щелчок по переключателю <input switch> даёт лёгкий «тик».
  let hapticLabel = null;
  function haptic() {
    try {
      if (navigator.vibrate) { navigator.vibrate(12); return; }
      if (!hapticLabel) {
        hapticLabel = el('label');
        hapticLabel.style.cssText = 'position:fixed;left:-100px;top:-100px;opacity:0;pointer-events:none';
        const i = el('input'); i.type = 'checkbox'; i.setAttribute('switch', '');
        hapticLabel.appendChild(i);
        document.body.appendChild(hapticLabel);
      }
      hapticLabel.click();
    } catch (e) { /* не страшно */ }
  }

  // ================= нажатия =================
  /** Защита от двойного тапа: после смены экрана большие кнопки не реагируют (как GlowButton.guard). */
  let guardUntil = 0;
  const guard = ms => { guardUntil = now() + ms; };

  /** Тап по элементу: класс .down, пока палец на нём; срабатывает при отпускании внутри. */
  function onTap(e, fn, opts) {
    opts = opts || {};
    let pressed = false, id = null;
    const inside = ev => { const r = e.getBoundingClientRect(); return ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom; };
    e.addEventListener('pointerdown', ev => {
      if (opts.enabled && !opts.enabled()) return;
      if (opts.guarded && now() < guardUntil) return;
      pressed = true; id = ev.pointerId;
      e.classList.add('down');
      if (opts.onDown) opts.onDown();
    });
    e.addEventListener('pointermove', ev => {
      if (!pressed || ev.pointerId !== id) return;
      e.classList.toggle('down', inside(ev));
    });
    const end = (ev, fire) => {
      if (!pressed || ev.pointerId !== id) return;
      const ok = fire && e.classList.contains('down') && (!opts.guarded || now() >= guardUntil);
      pressed = false;
      e.classList.remove('down');
      if (opts.onUp) opts.onUp();
      if (ok) { if (opts.haptic !== false) haptic(); fn(); }
    };
    e.addEventListener('pointerup', ev => end(ev, true));
    e.addEventListener('pointercancel', ev => end(ev, false));
    e.addEventListener('pointerleave', ev => { if (ev.pointerType === 'mouse') end(ev, false); });
    e.addEventListener('contextmenu', ev => ev.preventDefault());
  }

  // ================= живой фон (BgView) =================
  const Bg = (function () {
    const cv = document.getElementById('bg');
    let ctx, w = 0, h = 0, accent = rgbOf(C.GREEN), from = accent, to = accent, tintStart = 0, under = null, over = null;
    const t0 = now();
    function resize() {
      w = window.innerWidth; h = window.innerHeight;
      const d = Math.min(DPR(), 2);
      cv.width = Math.round(w * d); cv.height = Math.round(h * d);
      ctx = cv.getContext('2d'); ctx.setTransform(d, 0, 0, d, 0, 0);
      rebuild(); buildVignette();
    }
    function layer() {
      const c = document.createElement('canvas'), d = Math.min(DPR(), 2);
      c.width = Math.round(w * d); c.height = Math.round(h * d);
      const x = c.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0);
      return [c, x];
    }
    function rebuild() {
      if (!w) return;
      const [c, x] = layer();
      x.fillStyle = C.BG; x.fillRect(0, 0, w, h);
      let g = x.createRadialGradient(w * .5, h * .12, 0, w * .5, h * .12, w);
      g.addColorStop(0, rgba(accent, .20)); g.addColorStop(.45, rgba(accent, .05)); g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.fillRect(0, 0, w, h);
      g = x.createRadialGradient(w * .1, h * .98, 0, w * .1, h * .98, w * .9);
      g.addColorStop(0, rgba(C.CYAN, .08)); g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.fillRect(0, 0, w, h);
      const step = 34;
      x.strokeStyle = rgba(accent, .055); x.lineWidth = .7;
      x.beginPath();
      for (let X = (w % step) / 2; X < w; X += step) { x.moveTo(X, 0); x.lineTo(X, h); }
      for (let Y = (h % step) / 2; Y < h; Y += step) { x.moveTo(0, Y); x.lineTo(w, Y); }
      x.stroke();
      const cx = w * .5, cy = h * .36, R = Math.max(w, h) * .62;
      x.strokeStyle = rgba(accent, .07); x.lineWidth = 1;
      for (let i = 1; i <= 4; i++) { x.beginPath(); x.arc(cx, cy, R * i / 4, 0, Math.PI * 2); x.stroke(); }
      under = c;
    }
    function buildVignette() {
      const [c, x] = layer();
      const g = x.createRadialGradient(w * .5, h * .45, 0, w * .5, h * .45, Math.max(w, h) * .78);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.55, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.816)');
      x.fillStyle = g; x.fillRect(0, 0, w, h);
      over = c;
    }
    function draw(tt) {
      if (from !== to) {
        const k = Math.min(1, (tt - tintStart) / 600);
        accent = from.map((v, i) => v + (to[i] - v) * k);
        rebuild();
        if (k >= 1) { accent = to; from = to; }
      }
      const t = tt - t0;
      ctx.drawImage(under, 0, 0, w, h);
      const cx = w * .5, cy = h * .36, R = Math.max(w, h) * .62;
      const a = ((t % 9000) / 9000) * Math.PI * 2;
      if (ctx.createConicGradient) {
        const g = ctx.createConicGradient(a, cx, cy);
        g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.62, 'rgba(0,0,0,0)');
        g.addColorStop(.9, rgba(accent, .035)); g.addColorStop(1, rgba(accent, .16));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
      } else {
        for (let i = 0; i < 40; i++) {
          const f = .62 + .38 * i / 40, al = f < .9 ? .035 * (f - .62) / .28 : .035 + .125 * (f - .9) / .1;
          ctx.fillStyle = rgba(accent, al);
          ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R, a + f * Math.PI * 2, a + (f + .0095) * Math.PI * 2 + .002); ctx.fill();
        }
      }
      const scanH = 160, sy = ((t % 7000) / 7000) * (h + scanH) - scanH;
      const g2 = ctx.createLinearGradient(0, sy, 0, sy + scanH);
      g2.addColorStop(0, 'rgba(0,0,0,0)'); g2.addColorStop(.85, rgba(accent, .05)); g2.addColorStop(1, rgba(accent, .13));
      ctx.fillStyle = g2; ctx.fillRect(0, sy, w, scanH);
      ctx.drawImage(over, 0, 0, w, h);
    }
    return {
      start() { resize(); window.addEventListener('resize', resize); loop(cv, draw); },
      setAccent(hex) { const c = rgbOf(hex); if (c.join() === to.join()) return; from = accent.slice(); to = c; tintStart = now(); },
    };
  })();

  // ================= большая кнопка (GlowButton) =================
  function GlowButton(label, sub, big, ghost) {
    const b = el('button', 'gbtn ' + (big ? 'big' : 'small') + ' ' + (ghost ? 'ghost' : 'solid') + ' on');
    const bodyEl = el('div', 'gb-body'), sheen = el('i', 'gb-sheen'), lbl = el('div', 'gb-lbl'), subEl = el('div', 'gb-sub');
    bodyEl.append(sheen, lbl, subEl);
    b.append(bodyEl, el('div', 'gb-depth'));
    b.style.setProperty('--sheen-end', (window.innerWidth + 40) + 'px');
    let active = true, tap = null;
    b.setLabel = (l, s) => { lbl.textContent = l; subEl.textContent = s || ''; subEl.style.display = s ? '' : 'none'; };
    b.setActive = a => { active = a; b.classList.toggle('on', a); };
    b.onTapDo = fn => { tap = fn; return b; };
    b.setLabel(label, sub);
    onTap(b, () => tap && tap(), { guarded: true, enabled: () => active });
    return b;
  }
  const btnBig = b => b; // поля -12 заданы в CSS

  // ================= заголовок с глитчем (GlitchText) =================
  function Glitch(text, size, color, centered) {
    const wrap = el('div'), cv = el('canvas');
    cv.style.display = 'block';
    wrap.appendChild(cv);
    let ctx = null, w = 0, h = 0, fs = size, asc = size, g = 0, dx1 = 0, dx2 = 0, sY = 0, sH = 0, sDx = 0, anim = null, auto = false;
    function fit() {
      w = wrap.clientWidth;
      if (!w) return;
      const m = document.createElement('canvas').getContext('2d');
      fs = size;
      m.font = `${fs}px Dela`;
      while (fs > 10 && m.measureText(text).width > w * .98) { fs -= 2; m.font = `${fs}px Dela`; }
      const mt = m.measureText(text);
      asc = mt.fontBoundingBoxAscent || fs * 1.0;
      const desc = mt.fontBoundingBoxDescent || fs * .25;
      h = Math.ceil(asc + desc);
      ctx = sizeCanvas(cv, w, h);
      draw();
    }
    function draw() {
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);
      ctx.font = `${fs}px Dela`;
      ctx.textAlign = centered ? 'center' : 'left';
      ctx.textBaseline = 'alphabetic';
      const x = centered ? w / 2 : 0, y = asc;
      if (g > .01) {
        ctx.fillStyle = rgba(C.RED, .85); ctx.fillText(text, x + dx1, y);
        ctx.fillStyle = rgba(C.CYAN, .85); ctx.fillText(text, x + dx2, y);
        ctx.fillStyle = color;
        const sy = sY * h, sh = sH * h;
        const band = (y0, y1, dx) => { ctx.save(); ctx.beginPath(); ctx.rect(0, y0, w, y1 - y0); ctx.clip(); ctx.fillText(text, x + dx, y); ctx.restore(); };
        band(0, sy, 0); band(sy, sy + sh, sDx); band(sy + sh, h, 0);
      } else {
        ctx.fillStyle = color; ctx.fillText(text, x, y);
      }
    }
    function burst(ms) {
      const start = now();
      if (anim) cancelAnimationFrame(anim);
      const stepF = () => {
        const k = (now() - start) / ms;
        g = Math.max(0, 1 - k);
        const r = () => Math.random() * 2 - 1;
        dx1 = r() * fs * .09 * g; dx2 = r() * fs * .09 * g;
        sY = Math.random(); sH = .08 + Math.random() * .18; sDx = r() * fs * .22 * g;
        draw();
        if (k < 1) anim = requestAnimationFrame(stepF); else { g = 0; draw(); anim = null; }
      };
      anim = requestAnimationFrame(stepF);
    }
    new ResizeObserver(fit).observe(wrap);
    wrap.burst = burst;
    wrap.burstLater = (delay, ms) => setTimeout(() => wrap.isConnected && burst(ms), delay);
    wrap.setAuto = on => {
      auto = on;
      const tick = () => { if (!auto || !wrap.isConnected) return; burst(380); setTimeout(tick, 2600 + Math.random() * 3200); };
      if (on) setTimeout(tick, 1200);
    };
    return wrap;
  }

  // ================= штамп (StampView) =================
  function Stamp(text, size, color, rot, holes, holeMax) {
    holes = holes == null ? 70 : holes; holeMax = holeMax == null ? 1.3 : holeMax;
    const cv = el('canvas', 'stamp');
    const m = document.createElement('canvas').getContext('2d');
    m.font = `${size}px Dela`;
    const sp = size * .06, padH = size * .7, padV = size * .45, stroke = size * .16;
    const tw = spacedWidth(m, text, sp) + padH * 2, th = size + padV * 2;
    const a = Math.abs(rot) * Math.PI / 180;
    const extra = 4 + stroke;
    const W = Math.ceil(tw * Math.cos(a) + th * Math.sin(a) + extra), H = Math.ceil(tw * Math.sin(a) + th * Math.cos(a) + extra);
    const ctx = sizeCanvas(cv, W, H);
    const cx = W / 2, cy = H / 2;
    ctx.translate(cx, cy); ctx.rotate(rot * Math.PI / 180);
    const rr = (x, y, ww, hh, r) => { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, ww, hh, r) : rrPath(ctx, x, y, ww, hh, r); };
    ctx.strokeStyle = color; ctx.fillStyle = color;
    const rad = th * .18;
    ctx.lineWidth = stroke; rr(-tw / 2, -th / 2, tw, th, rad); ctx.stroke();
    const inn = stroke * 1.6;
    ctx.lineWidth = 1.2; rr(-tw / 2 + inn, -th / 2 + inn, tw - inn * 2, th - inn * 2, rad * .6); ctx.stroke();
    ctx.font = `${size}px Dela`; ctx.textBaseline = 'alphabetic';
    drawSpaced(ctx, text, 0, size * .36, sp, true);
    // потёртости — тем же генератором, что на Android
    const r = new JRandom(javaHash(text));
    ctx.fillStyle = C.BG;
    for (let i = 0; i < holes; i++) {
      const x = -tw / 2 + r.nextFloat() * tw, y = -th / 2 + r.nextFloat() * th, hr = .4 + r.nextFloat() * holeMax;
      ctx.beginPath(); ctx.arc(x, y, hr, 0, Math.PI * 2); ctx.fill();
    }
    /** Удар штампа: из большого в нормальный, потом вибрация и тряска. */
    cv.slam = (delay, shake) => {
      cv.style.opacity = '0';
      const an = cv.animate([{ transform: 'scale(2.6)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }],
        { duration: 230, delay, easing: EASE.accel, fill: 'both' });
      an.onfinish = () => { cv.style.opacity = ''; haptic(); if (shake) shakeView(shake); };
    };
    return cv;
  }
  function rrPath(ctx, x, y, w, h, r) {
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function shakeView(v) {
    v.animate([{ translate: '0 0' }, { translate: '7px 0' }, { translate: '-4.9px 0' }, { translate: '2.45px 0' }, { translate: '0 0' }],
      { duration: 210, easing: 'linear', composite: 'add' });
  }

  // ================= печатная машинка (TypeText) =================
  function typeText(e, s, delay, per) {
    e.textContent = '';
    const vis = el('span'), hid = el('span', 'hid', s), cur = el('i', 'cur');
    vis.appendChild(document.createTextNode(''));
    e.append(vis, hid, cur);
    let i = 0;
    const place = () => {
      const base = e.getBoundingClientRect(), z = base.width / e.offsetWidth || 1; // z — страница может быть уменьшена
      const rng = document.createRange();
      let rc;
      if (i > 0) { rng.setStart(vis.firstChild, i - 1); rng.setEnd(vis.firstChild, i); const rs = rng.getClientRects(); rc = rs[rs.length - 1]; }
      const fsz = parseFloat(getComputedStyle(e).fontSize);
      if (rc) { cur.style.left = ((rc.right - base.left) / z + 2) + 'px'; cur.style.top = ((rc.top - base.top) / z + fsz * .12) + 'px'; }
      else { cur.style.left = '2px'; cur.style.top = (fsz * .12) + 'px'; }
      cur.style.height = (fsz * .8) + 'px';
    };
    requestAnimationFrame(place);
    const step = () => {
      if (!e.isConnected) return;
      i++;
      vis.firstChild.nodeValue = s.slice(0, i);
      hid.textContent = s.slice(i);
      place();
      if (i < s.length) setTimeout(step, per);
      else { cur.classList.add('blink'); setTimeout(() => cur.remove(), 1600); }
    };
    setTimeout(step, delay);
  }

  /** Название места: узкий шрифт, свечение, размер 48→24, пока не влезет в 2 строки (как fitDp). */
  function styleLocation(e, s, color, width) {
    e.classList.add('loc');
    e.style.color = color;
    e.style.textShadow = `0 0 16px ${rgba(color, .55)}`;
    e.style.fontSize = fitPx(s, 48, 24, width, 2) + 'px';
  }
  function fitPx(s, max, min, width, maxLines) {
    const m = document.createElement('canvas').getContext('2d');
    const meas = (t, d) => m.measureText(t).width + d * .02 * t.length;
    for (let d = max; d > min; d -= 2) {
      m.font = `${d}px Cond`;
      const words = s.split(' ');
      if (words.some(wd => meas(wd, d) > width)) continue;
      let lines = 1, cur = '';
      for (const wd of words) {
        const t = cur ? cur + ' ' + wd : wd;
        if (meas(t, d) > width && cur) { lines++; cur = wd; } else cur = t;
      }
      if (lines <= maxLines) return d;
    }
    return min;
  }
  /** Перевод места мелко под русским названием (Тимур, 26.12.2026). null — выключено в настройках. */
  function translation(place, color) {
    if (!Store.english()) return null;
    const t = place == null ? 'Unknown' : (window.PLACE_EN || {})[place];
    if (!t) return null;
    const e = el('div', 'en', t);
    e.lang = 'en'; e.style.color = rgba(color, .8);
    return e;
  }
  const cardTextWidth = () => Math.min(window.innerWidth, 600) - 40 - 40 - 10;

  // ================= сканер отпечатка (PrintView) =================
  function PrintView(size) {
    const cv = el('canvas'); cv.className = 'center-x'; cv.style.flexShrink = '0';
    const ctx = sizeCanvas(cv, size, size);
    const w = size, h = size, cx = w / 2, cy = h * .52, unit = Math.min(w, h) / 220;
    const arcs = [], r = new JRandom(7);
    for (let i = 0; i < 11; i++) {
      const rx = (10 + i * 7.2) * unit, ry = rx * 1.28;
      const o = { x: cx, y: cy - ry + (ry + ry * .92) / 2, rx, ry: (ry + ry * .92) / 2 };
      const gap = Math.max(16, 110 - i * 13), from = 90 + gap / 2, to = 450 - gap / 2;
      let a = from;
      while (a < to) {
        const seg = 40 + r.nextFloat() * 90, end = Math.min(to, a + seg);
        arcs.push([o, a, end]);
        a = end + 9 + r.nextFloat() * 14;
      }
    }
    const left = cx - 92 * unit, right = cx + 92 * unit, top = cy - 103 * unit, bottom = cy + 92 * unit;
    const t0 = now(), D = Math.PI / 180;
    const strokeArcs = () => { ctx.beginPath(); for (const [o, a, e] of arcs) { ctx.moveTo(o.x + o.rx * Math.cos(a * D), o.y + o.ry * Math.sin(a * D)); ctx.ellipse(o.x, o.y, o.rx, o.ry, 0, a * D, e * D); } ctx.stroke(); };
    loop(cv, () => {
      const t = now() - t0;
      ctx.clearRect(0, 0, w, h);
      ctx.lineWidth = 1.5;
      for (let k = 0; k < 2; k++) {
        const p = ((t + k * 1300) % 2600) / 2600, rad = Math.min(w, h) * (.32 + .22 * p);
        ctx.strokeStyle = rgba(C.GREEN, .28 * (1 - p));
        ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.lineCap = 'round'; ctx.lineWidth = 3.2;
      ctx.strokeStyle = rgba(C.GREEN, .22); strokeArcs();
      const ph = (t % 3000) / 3000; let k = ph < .5 ? ph * 2 : (1 - ph) * 2; k = k * k * (3 - 2 * k);
      const y = top + (bottom - top) * k, down = ph < .5, band = 46;
      ctx.save(); ctx.beginPath(); ctx.rect(0, down ? y - band : y, w, band); ctx.clip();
      ctx.strokeStyle = C.GREEN; ctx.shadowColor = rgba(C.GREEN, .8); ctx.shadowBlur = 8; strokeArcs();
      ctx.restore();
      const g = ctx.createLinearGradient(0, down ? y - band : y + band, 0, y);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, rgba(C.GREEN, .22));
      ctx.fillStyle = g; ctx.fillRect(left, down ? y - band : y, right - left, band);
      ctx.save(); ctx.strokeStyle = '#CCFFE0'; ctx.lineWidth = 2.2; ctx.lineCap = 'butt'; ctx.shadowColor = C.GREEN; ctx.shadowBlur = 12;
      ctx.beginPath(); ctx.moveTo(left - 6, y); ctx.lineTo(right + 6, y); ctx.stroke(); ctx.restore();
      const L = 24, pd = 4, l = left - pd, rr = right + pd, tp = top - pd, b = bottom + pd;
      ctx.strokeStyle = rgba(C.GREEN, .85); ctx.lineWidth = 3.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(l + L, tp); ctx.lineTo(l, tp); ctx.lineTo(l, tp + L);
      ctx.moveTo(rr - L, tp); ctx.lineTo(rr, tp); ctx.lineTo(rr, tp + L);
      ctx.moveTo(l + L, b); ctx.lineTo(l, b); ctx.lineTo(l, b - L);
      ctx.moveTo(rr - L, b); ctx.lineTo(rr, b); ctx.lineTo(rr, b - L);
      ctx.stroke();
    });
    return cv;
  }

  // ================= кольцо-таймер (RingView) =================
  function RingView(size) {
    const cv = el('canvas'); cv.className = 'center-x'; cv.style.flexShrink = '0';
    const ctx = sizeCanvas(cv, size, size);
    let progress = 0, big = '', cap = '', done = false;
    const t0 = now(), cx = size / 2, cy = size / 2, R = size / 2 - 34;
    cv.set = (p, b, c, d) => { progress = Math.max(0, Math.min(1, p)); big = b; cap = c; done = d; };
    loop(cv, () => {
      const t = now() - t0;
      ctx.clearRect(0, 0, size, size);
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(((t % 20000) / 20000) * Math.PI * 2);
      ctx.strokeStyle = rgba(C.GREEN, .35); ctx.lineWidth = 1.5; ctx.setLineDash([14, 8]);
      ctx.beginPath(); ctx.arc(0, 0, R + 28, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      ctx.setLineDash([]);
      const r1 = R + 13; ctx.lineWidth = 2; ctx.lineCap = 'round';
      const lit = Math.round(progress * 60);
      for (let i = 0; i < 60; i++) {
        const a = (i * 6 - 90) * Math.PI / 180, len = i % 5 === 0 ? 9 : 5, on = done || i < lit;
        ctx.strokeStyle = on ? rgba(C.GREEN, i % 5 === 0 ? .95 : .6) : C.LINE;
        ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); ctx.lineTo(cx + Math.cos(a) * (r1 + len), cy + Math.sin(a) * (r1 + len)); ctx.stroke();
      }
      ctx.lineWidth = 12; ctx.strokeStyle = C.SURFACE2;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
      const sweep = done ? 360 : 360 * progress;
      if (sweep > .5) {
        ctx.save(); ctx.strokeStyle = C.GREEN; ctx.lineCap = 'round';
        if (done) { const br = .5 + .5 * Math.sin(t / 500); ctx.shadowBlur = 2 * (8 + 10 * br); ctx.shadowColor = rgba(C.GREEN, .5 + .4 * br); }
        else { ctx.shadowBlur = 24; ctx.shadowColor = rgba(C.GREEN, .8); }
        ctx.beginPath(); ctx.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + sweep * Math.PI / 180); ctx.stroke(); ctx.restore();
      }
      const bs = R * .46;
      ctx.fillStyle = C.TEXT; ctx.font = `${bs}px Dela`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.fillText(big, cx, cy + bs * .3);
      ctx.fillStyle = C.TEXT2; ctx.font = '11px Mono';
      drawSpaced(ctx, cap.toUpperCase(), cx, cy + bs * .3 + 26, 11 * .16, true);
    });
    return cv;
  }

  // ================= мелочи (Bits) =================
  function RoundBtn(plus) {
    const b = el('button', 'rbtn' + (plus ? ' plus' : ''));
    b.appendChild(el('i'));
    let on = true, fn = null, rep = null;
    const fire = () => { haptic(); fn && fn(); };
    const stop = () => { clearTimeout(rep); clearInterval(rep); rep = null; b.classList.remove('down'); };
    b.addEventListener('pointerdown', () => {
      if (!on) return;
      b.classList.add('down'); fire();
      rep = setTimeout(() => { rep = setInterval(() => { if (!on) return stop(); fire(); }, 110); }, 450);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => b.addEventListener(ev, stop));
    b.addEventListener('contextmenu', e => e.preventDefault());
    b.setOn = v => { on = v; b.classList.toggle('off', !v); if (!v) stop(); };
    b.onTapDo = f => { fn = f; };
    return b;
  }

  function gearSvg() {
    const cx = 22, cy = 22, ro = 10.5, ri = 7.6, teeth = 8, step = Math.PI * 2 / teeth;
    let d = '';
    for (let i = 0; i < teeth; i++) {
      const a = i * step;
      const ang = [a - step * .30, a - step * .17, a + step * .17, a + step * .30, a + step * .70], rad = [ri, ro, ro, ri, ri];
      for (let j = 0; j < 5; j++) d += (i === 0 && j === 0 ? 'M' : 'L') + (cx + Math.cos(ang[j]) * rad[j]).toFixed(2) + ',' + (cy + Math.sin(ang[j]) * rad[j]).toFixed(2);
    }
    return `<svg viewBox="0 0 44 44"><path d="${d}Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="22" cy="22" r="3.2" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>`;
  }
  function GearBtn(fn) {
    const b = el('button', 'icobtn'); b.setAttribute('aria-label', 'Настройки'); b.innerHTML = gearSvg();
    let rot = 0;
    onTap(b, () => { rot += 90; b.firstChild.style.transform = `rotate(${rot}deg)`; fn(); });
    return b;
  }
  function HelpBtn(fn) {
    const b = el('button', 'icobtn'); b.setAttribute('aria-label', 'Как играть');
    b.innerHTML = '<svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="10.5" fill="none" stroke="currentColor" stroke-width="1.7"/><text x="22" y="27" text-anchor="middle" font-family="BodyB" font-size="14" fill="currentColor">?</text></svg>';
    onTap(b, fn);
    return b;
  }
  function pill(label, fn) { const p = el('button', 'pill', label); onTap(p, fn); return p; }
  function Radio() { const r = el('div', 'radio'); r.setOn = v => r.classList.toggle('on', v); return r; }
  function Check() {
    const c = el('div', 'check');
    c.innerHTML = '<b></b>';
    c.firstChild.innerHTML = '<svg viewBox="0 0 18 18"><path d="M4.3 9.4 L7.7 12.6 L13.9 5.8" fill="none" stroke="#021A0B" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    c.setOn = v => c.classList.toggle('on', v);
    return c;
  }

  // ================= хранилище (Store) =================
  const Store = (function () {
    const KEY = 'shpion.v1';
    let s = {};
    try { s = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { s = {}; }
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* приватный режим */ } };
    const texts = window.PACK_TEXT || {};
    const sizes = {};
    for (const p of Packs.ALL) sizes[p.id] = WordPool.parseBank(texts[p.id] || '').length;
    const ready = new Set(Packs.ALL.filter(p => sizes[p.id] > 0).map(p => p.id));
    const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
    return {
      players: () => Round.clampPlayers(num(s.players, Game.DEFAULT_PLAYERS)),
      spies: () => Round.clampSpies(num(s.spies, Game.DEFAULT_SPIES)),
      saveSetup(p, sp) { s.players = p; s.spies = sp; save(); },
      mode: () => Game.clampMode(num(s.mode, Game.CLASSIC)),
      saveMode(m) { s.mode = Game.clampMode(m); save(); },
      roundsPlayed: () => num(s.rounds, 0),
      incRounds() { s.rounds = num(s.rounds, 0) + 1; save(); },
      used: () => new Map(Object.entries(s.used || {})),
      saveUsed(m) { s.used = Object.fromEntries(m); save(); },
      packSize: id => sizes[id] || 0,
      readyPacks: () => new Set(ready),
      packs: () => Packs.parse(s.packs == null ? Packs.DEFAULT : s.packs, ready),
      savePacks(ids) { s.packs = Packs.format(ids); save(); },
      english: () => s.english === true,
      saveEnglish(v) { s.english = !!v; save(); },
      flag: k => !!(s.flags && s.flags[k]),
      setFlag(k) { s.flags = s.flags || {}; s.flags[k] = true; save(); },
      pool() {
        const bank = new Set(), sections = new Map();
        for (const id of this.packs()) {
          const t = texts[id] || '';
          WordPool.parseBank(t).forEach(w => bank.add(w));
          for (const [k, v] of WordPool.parseSections(t)) if (!sections.has(k)) sections.set(k, id + '/' + v);
        }
        if (!bank.size) ['Банк', 'Школа', 'Больница', 'Пляж', 'Самолёт'].forEach(w => bank.add(w));
        return new WordPool([...bank], sections, this.used(), WordPool.DEFAULT_COOLDOWN);
      },
    };
  })();

  // ================= экран не гаснет =================
  let wakeLock = null;
  async function keepAwake() {
    try {
      if ('wakeLock' in navigator && document.visibilityState === 'visible' && !wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      }
    } catch (e) { wakeLock = null; }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') keepAwake(); });
  document.addEventListener('pointerdown', keepAwake, { passive: true });

  // ================= экраны =================
  const SETUP = 0, PASS = 1, ROLE = 2, GAME = 3, REVEAL = 4, SETTINGS = 5, HOWTO_SCREEN = 6;
  const SPY_TASK = 'Ты не знаешь, где все находятся. Слушай вопросы и ответы, не выдай себя и попробуй угадать место.';
  const AGENT_TASK = 'Ты знаешь место, шпион — нет. Вычисли его и отвечай так, чтобы он не догадался, где вы.';
  const PODSTAVA_TASK = 'Среди вас шпион: у него другое место, и он об этом не знает. Это можешь быть ты.';
  const up = s => s.toLocaleUpperCase('ru');

  const stage = document.getElementById('stage');
  let current = null, overlay = null, screen = -1, round = null, tick = null;
  let players = Store.players(), spies = Store.spies(), mode = Store.mode(), shownMode = -1;

  function page() { return el('div', 'page'); }

  function swap(next, s) {
    screen = s;
    dismissOverlay();
    guard(450);
    if (s !== GAME && tick) { clearInterval(tick); tick = null; }
    Bg.setAccent(s === REVEAL ? C.RED : C.GREEN);
    const old = current;
    current = next;
    if (old) {
      old.style.pointerEvents = 'none';
      const a = old.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-10px)' }], { duration: 150, fill: 'forwards' });
      a.onfinish = () => old.remove();
    }
    stage.appendChild(next);
    // заголовки узнают свою высоту после первой вёрстки, поэтому подгонка — кадром позже (экран ещё прозрачный)
    requestAnimationFrame(() => requestAnimationFrame(() => fitPage(next)));
    next.animate([{ opacity: 0, transform: 'translateY(22px)' }, { opacity: 1, transform: 'none' }],
      { duration: 320, delay: old ? 110 : 0, easing: EASE.decel, fill: 'backwards' });
  }

  /** Низкий экран (iPhone SE, Safari с панелями): страница целиком уменьшается, чтобы все кнопки были видны. */
  function fitPage(v) {
    if (!v.isConnected || screen === SETTINGS || screen === HOWTO_SCREEN) return;
    const set = k => {
      v.style.transformOrigin = '0 0';
      v.style.scale = k < 1 ? String(k) : '';
      v.style.width = v.style.height = k < 1 ? (100 / k) + '%' : '';
      v.style.right = v.style.bottom = k < 1 ? 'auto' : '';
    };
    set(1);
    for (let k = 1; k > .7 && v.scrollHeight - v.clientHeight > 1; ) { k -= .02; set(k); }
  }
  window.addEventListener('resize', () => current && requestAnimationFrame(() => fitPage(current)));

  function topRow(left, dotColor, caption, right) {
    const r = el('div', 'row');
    r.style.flexShrink = '0'; r.style.minHeight = '20px';
    if (left) { r.appendChild(left); r.appendChild(hgrow()); }
    r.appendChild(dot(dotColor));
    r.appendChild(withMargin(mono(caption, 11, C.TEXT2), 0, 0, 0, 6));
    if (!left) r.appendChild(hgrow());
    if (right) right.forEach(x => r.appendChild(x));
    return r;
  }

  // ---------- настройка ----------
  function Counter(title) {
    const card = el('div', 'card counter');
    const hint = mono('', 11, C.TEXT3);
    card.appendChild(row(mono(title, 11.5, C.TEXT2), hgrow(), hint));
    const minus = RoundBtn(false), plus = RoundBtn(true), numEl = el('div', 'cnum');
    const r = row(minus, numEl, plus); r.style.marginTop = '4px';
    card.appendChild(r);
    return {
      card, hint, minus, plus,
      set(v, min, max, animate) {
        numEl.textContent = v;
        minus.setOn(v > min); plus.setOn(v < max);
        hint.textContent = min + '–' + max;
        if (animate) numEl.animate([{ transform: 'scale(1.22)' }, { transform: 'scale(1)' }], { duration: 220, easing: EASE.over2 });
      },
    };
  }
  const shownSpies = () => Math.min(spies, Round.maxSpies(mode, players));
  function setSpiesCounter(cs, animate) {
    const max = Round.maxSpies(mode, players);
    cs.set(shownSpies(), 0, max, animate);
    if (mode === Game.PODSTAVA) cs.hint.textContent = '0–' + max + ' · меньше половины';
  }

  function showSetup() {
    round = null;
    const v = page();
    const help = HelpBtn(showHowTo), gear = GearBtn(showSettings);
    gear.style.marginRight = '-10px';
    v.appendChild(topRow(null, C.GREEN, 'игра на одном телефоне', [help, gear]));
    v.appendChild(space(26));

    const logo = el('div'); logo.style.position = 'relative'; logo.style.flexShrink = '0';
    const title = Glitch('ШПИОН', 80, C.TEXT, true);
    title.setAuto(true);
    logo.appendChild(title);
    const stamp = Stamp(mode === Game.PODSTAVA ? 'ПОДСТАВА' : 'СЕКРЕТНО', 14, C.RED, -9);
    stamp.style.position = 'absolute'; stamp.style.right = '0'; stamp.style.top = '68px';
    logo.appendChild(stamp);
    v.appendChild(logo);
    if (shownMode !== -1 && shownMode !== mode) stamp.slam(520, logo);
    shownMode = mode;

    const sub = body(mode === Game.PODSTAVA ? 'Передавайте телефон по кругу.\nШпион не знает, что он шпион.'
      : 'Передавайте телефон по кругу.\nШпион не знает, где вы.', 17, C.TEXT2);
    sub.classList.add('tc'); sub.style.marginTop = '8px'; sub.style.flexShrink = '0';
    v.appendChild(sub);
    v.appendChild(grow());

    const cp = Counter('Игроки'), cs = Counter('Шпионы');
    cp.set(players, Game.MIN_PLAYERS, Game.MAX_PLAYERS, false);
    setSpiesCounter(cs, false);
    const changePlayers = d => {
      const np = Round.clampPlayers(players + d);
      if (np === players) return;
      const was = shownSpies();
      players = np;
      cp.set(players, Game.MIN_PLAYERS, Game.MAX_PLAYERS, true);
      setSpiesCounter(cs, shownSpies() !== was);
      Store.saveSetup(players, spies);
    };
    const changeSpies = d => {
      const cur = shownSpies(), ns = Math.min(Round.clampSpies(cur + d), Round.maxSpies(mode, players));
      if (ns === cur) return;
      spies = ns;
      setSpiesCounter(cs, true);
      Store.saveSetup(players, spies);
    };
    cp.minus.onTapDo(() => changePlayers(-1)); cp.plus.onTapDo(() => changePlayers(1));
    cs.minus.onTapDo(() => changeSpies(-1)); cs.plus.onTapDo(() => changeSpies(1));
    v.appendChild(cp.card); v.appendChild(space(12)); v.appendChild(cs.card); v.appendChild(space(14));

    const pool = Store.pool();
    let st = 'локаций: ' + pool.size() + '  ·  свежих: ' + pool.fresh(Date.now()).length;
    const n = Store.roundsPlayed();
    if (n > 0) st += '  ·  раундов: ' + n;
    const stats = mono(st, 10.5, C.TEXT3); stats.classList.add('tc'); stats.style.flexShrink = '0';
    v.appendChild(stats);
    v.appendChild(grow());
    v.appendChild(GlowButton('ИГРАТЬ', null, true, false).onTapDo(startRound));
    swap(v, SETUP);
    maybeInstallHint();
  }

  function startRound() {
    Store.saveSetup(players, spies);
    const eff = Round.effectiveSpies(mode, spies, players);
    const t = Date.now(), pool = Store.pool();
    let word = null, spyWord = null;
    if (mode === Game.PODSTAVA) {
      word = pool.next(t, secure);
      if (eff > 0) spyWord = pool.decoy(word, t, secure);
    } else if (eff < players) {
      word = pool.next(t, secure);
    }
    if (word != null || spyWord != null) Store.saveUsed(pool.used);
    round = new Round(mode, players, Round.pickSpies(players, eff, secure), word, spyWord);
    Store.incRounds();
    showPass();
  }

  // ---------- спрячь экран ----------
  function showPass() {
    const v = page();
    v.appendChild(topRow(null, C.GREEN, 'доступ ограничен', [pill('× выйти', confirmAbort)]));
    v.appendChild(grow());
    v.appendChild(PrintView(230));
    v.appendChild(space(26));
    v.appendChild(Glitch('СПРЯЧЬ ЭКРАН', 34, C.TEXT, true));
    const b = body('Проследи, чтобы никто не видел телефон, и нажми «Открыть», чтобы узнать свою роль.', 18, C.TEXT2);
    b.classList.add('tc'); withMargin(b, 12, 6, 0, 6); b.style.flexShrink = '0';
    v.appendChild(b);
    v.appendChild(grow());
    v.appendChild(GlowButton('ОТКРЫТЬ', 'узнать свою роль', true, false).onTapDo(showRole));
    swap(v, PASS);
  }

  // ---------- роль ----------
  function showRole() {
    const isSpy = round.spy[round.dealt], pod = round.podstava(), place = round.placeOf(round.dealt);
    const v = page();
    v.classList.add('role');
    v.appendChild(GlowButton('ЗАКРЫТЬ', 'и передай телефон следующему', true, false).onTapDo(() => {
      round.dealt++;
      if (round.done()) showGame(); else showPass();
    }));
    v.appendChild(space(8));

    const card = el('div', 'card');
    card.appendChild(mono('твоя роль', 11.5, C.TEXT2));
    card.appendChild(space(10));
    const role = Glitch(isSpy && !pod ? 'ШПИОН' : 'АГЕНТ', 58, C.TEXT, false);
    card.appendChild(role);
    card.appendChild(dashed());
    card.appendChild(mono('локация', 11.5, C.TEXT2));
    card.appendChild(space(8));
    const locText = place == null ? 'НЕИЗВЕСТНО' : up(place);
    const loc = el('div');
    styleLocation(loc, locText, C.GREEN, cardTextWidth());
    card.appendChild(loc);
    const en = translation(place, C.GREEN);
    if (en) {
      card.appendChild(en);
      // появляется, когда русское название допечаталось
      en.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 520 + 42 * locText.length + 120, fill: 'backwards' });
    }
    card.appendChild(dashed());
    card.appendChild(mono('задача', 11.5, C.TEXT2));
    card.appendChild(space(8));
    card.appendChild(body(pod ? PODSTAVA_TASK : isSpy ? SPY_TASK : AGENT_TASK, 18, C.TEXT));

    const holder = el('div'); holder.style.position = 'relative'; holder.style.flexShrink = '0'; holder.style.paddingTop = '30px';
    holder.appendChild(card);
    const num = Stamp('ДЕЛО №' + (round.dealt + 1), 22, C.RED, 7, 28, .8);
    num.style.position = 'absolute'; num.style.top = '0'; num.style.right = '-4px';
    holder.appendChild(num);
    v.appendChild(holder);
    v.appendChild(grow());
    const hint = mono('↑ запомнил? жми «закрыть» наверху', 11.5, C.TEXT2);
    hint.classList.add('tc'); withMargin(hint, 10, 0, 14, 0); hint.style.flexShrink = '0';
    v.appendChild(hint);
    swap(v, ROLE);

    card.animate([{ transform: 'scale(.94)' }, { transform: 'scale(1)' }], { duration: 420, delay: 120, easing: EASE.over14, fill: 'backwards' });
    role.burstLater(220, 560);
    typeText(loc, locText, 520, 42);
    num.slam(700, holder);
  }

  // ---------- игра ----------
  function showGame() {
    round.startedAt = Date.now();
    let unlocked = false;
    const v = page();
    v.appendChild(topRow(pill('× прервать', confirmAbort), C.RED, 'раунд идёт'));
    v.appendChild(space(22));
    const title = Glitch('ИГРА НАЧАЛАСЬ', 34, C.TEXT, true);
    v.appendChild(title);
    const b = body(round.podstava()
      ? 'Выберите, кто первым задаёт вопрос. Спрашивайте друг друга по очереди и ищите того, у кого другое место.'
      : 'Выберите, кто первым задаёт вопрос. Спрашивайте друг друга по очереди и ищите шпиона.', 18, C.TEXT2);
    b.classList.add('tc'); withMargin(b, 12, 6, 0, 6); b.style.flexShrink = '0';
    v.appendChild(b);
    v.appendChild(grow());
    const ring = RingView(round.podstava() ? 236 : 270);
    v.appendChild(ring);
    v.appendChild(grow());
    if (round.podstava()) {
      const cb = GlowButton('ПРОВЕРИТЬ ИГРОКА', 'выгнали — узнайте, кто он', false, true).onTapDo(showCheck);
      v.appendChild(cb);
    }
    const who = GlowButton('КТО ШПИОН?', 'откроется через ' + Game.mmss(Game.LOCK_SECONDS), true, false).onTapDo(showReveal);
    who.setActive(false);
    v.appendChild(who);
    swap(v, GAME);
    title.burstLater(300, 500);
    const step = () => {
      if (screen !== GAME || !round) return;
      const elp = Date.now() - round.startedAt, lock = Game.LOCK_SECONDS * 1000;
      if (elp < lock) {
        const left = Math.floor((lock - elp + 999) / 1000);
        ring.set(elp / lock, Game.mmss(left), 'до ответа', false);
        who.setLabel('КТО ШПИОН?', 'откроется через ' + Game.mmss(left));
      } else {
        if (!unlocked) { unlocked = true; who.setActive(true); who.setLabel('КТО ШПИОН?', 'нажми, чтобы раскрыть'); haptic(); }
        ring.set(1, Game.mmss(Math.floor(elp / 1000)), 'время раунда', true);
      }
    };
    step();
    if (tick) clearInterval(tick);
    tick = setInterval(step, 200);
  }

  // ---------- ответ ----------
  function showReveal() {
    if (tick) { clearInterval(tick); tick = null; }
    const v = page();
    v.appendChild(space(6));
    const stamp = Stamp('РАССЕКРЕЧЕНО', 21, C.RED, -6);
    stamp.classList.add('center-x'); stamp.style.flexShrink = '0';
    v.appendChild(stamp);
    v.appendChild(space(16));
    const pod = round.podstava();
    const card = el('div', 'card');
    card.appendChild(mono(pod ? 'место агентов' : 'локация', 11.5, C.TEXT2));
    card.appendChild(space(8));
    const locText = round.word == null ? 'НЕ БЫЛО' : up(round.word);
    const loc = el('div', null, locText);
    styleLocation(loc, locText, C.GREEN, cardTextWidth());
    card.appendChild(loc);
    const en = round.word == null ? null : translation(round.word, C.GREEN);
    if (en) card.appendChild(en);
    card.appendChild(dashed());
    const k = round.spyCount();
    card.appendChild(mono(k === 1 ? 'шпион' : 'шпионы', 11.5, C.TEXT2));
    card.appendChild(space(8));
    let who, caption;
    if (k === 0) {
      who = 'НИКТО';
      caption = pod ? 'Шпионов не было — у всех было одно место.' : 'Шпионов не было — все были агентами.';
    } else if (round.allSpies()) {
      who = 'ВСЕ';
      caption = pod ? 'Все были шпионами: у всех одно место, а агентов не было.' : 'Все были шпионами. Места не было вообще.';
    } else {
      who = round.spyNumbers().map(n => '№' + n).join('  ·  ');
      caption = pod ? (k === 1 ? 'Шпион думал, что он агент.' : 'Шпионы думали, что они агенты.') + ' Номер — тот, что был в «Деле №» на экране роли.'
        : 'Номер — тот, что был в «Деле №» на экране роли.';
    }
    const whoV = el('div', 'disp', who);
    whoV.style.cssText = `font-size:${k <= 3 || round.allSpies() ? 44 : 30}px;color:${C.RED};text-shadow:0 0 14px ${rgba(C.RED, .6)};line-height:1.32;white-space:pre-wrap`;
    card.appendChild(whoV);
    if (pod && round.spyWord != null) {
      card.appendChild(space(14));
      card.appendChild(mono(k === 1 ? 'его место' : 'их место', 11.5, C.TEXT2));
      card.appendChild(space(8));
      const sText = up(round.spyWord), sl = el('div', null, sText);
      styleLocation(sl, sText, C.RED, cardTextWidth());
      card.appendChild(sl);
      const sen = translation(round.spyWord, C.RED);
      if (sen) card.appendChild(sen);
    }
    card.appendChild(space(10));
    card.appendChild(body(caption, 15, C.TEXT2));
    v.appendChild(card);
    v.appendChild(grow());
    v.appendChild(GlowButton('НАСТРОЙКИ', null, false, true).onTapDo(showSetup));
    v.appendChild(GlowButton('ЕЩЁ РАУНД', 'новое место, те же настройки', true, false).onTapDo(startRound));
    swap(v, REVEAL);
    stamp.slam(420, v);
    card.animate([{ opacity: 0, transform: 'translateY(24px)' }, { opacity: 1, transform: 'none' }], { duration: 380, delay: 760, easing: EASE.decel, fill: 'backwards' });
  }

  // ---------- оверлеи ----------
  function overlayCard() { return el('div', 'card solid'); }
  function openOverlay(card) {
    const o = el('div', 'overlay');
    o.appendChild(card);
    document.body.appendChild(o);
    o.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
    card.animate([{ transform: 'scale(.92)' }, { transform: 'scale(1)' }], { duration: 260, easing: EASE.over16 });
    overlay = o;
    guard(350);
  }
  function dismissOverlay() {
    const o = overlay;
    if (!o) return;
    overlay = null;
    o.style.pointerEvents = 'none';
    const a = o.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'forwards' });
    a.onfinish = () => o.remove();
  }
  const cardBtn = (b, top) => { b.classList.add('in-card'); if (top) b.style.marginTop = top + 'px'; return b; };

  function confirmAbort() {
    if (overlay) return;
    const card = overlayCard();
    card.appendChild(Glitch('ПРЕРВАТЬ РАУНД?', 24, C.TEXT, false));
    card.appendChild(space(10));
    card.appendChild(body('Роли раздадутся заново, место будет другое.', 16, C.TEXT2));
    card.appendChild(space(14));
    card.appendChild(cardBtn(GlowButton('НЕТ, ИГРАЕМ', null, false, false).onTapDo(dismissOverlay)));
    card.appendChild(cardBtn(GlowButton('ДА, В МЕНЮ', null, false, true).onTapDo(showSetup), 2));
    openOverlay(card);
  }

  // ---------- «Подстава»: проверить выгнанного ----------
  function showCheck() {
    if (overlay) return;
    const card = overlayCard();
    fillCheckPick(card);
    openOverlay(card);
  }
  function fillCheckPick(card) {
    card.textContent = '';
    card.appendChild(Glitch('КОГО ВЫГНАЛИ?', 24, C.TEXT, false));
    card.appendChild(space(8));
    card.appendChild(body('Нажми его номер из «Дела №». Телефон покажет только роль, места останутся тайной.', 15, C.TEXT2));
    card.appendChild(space(12));
    const grid = el('div', 'numgrid');
    for (let i = 0; i < round.players; i++) {
      const c = el('button', 'numcell', String(i + 1));
      if (round.checked[i]) {
        const col = round.spy[i] ? C.RED : C.GREEN;
        c.classList.add('done');
        c.style.color = rgba(col, .5); c.style.background = rgba(col, .07); c.style.borderColor = rgba(col, .3);
      } else {
        onTap(c, () => fillCheckResult(card, i, round.check(i)));
      }
      grid.appendChild(c);
    }
    card.appendChild(grid);
    card.appendChild(space(12));
    card.appendChild(cardBtn(GlowButton('НАЗАД', null, false, true).onTapDo(dismissOverlay)));
  }
  function fillCheckResult(card, i, isSpy) {
    card.textContent = '';
    const c = isSpy ? C.RED : C.GREEN;
    card.appendChild(row(mono('дело №' + (i + 1), 11.5, C.TEXT2), hgrow(), dot(c), withMargin(mono('проверено', 11, C.TEXT2), 0, 0, 0, 6)));
    card.appendChild(space(18));
    const stamp = Stamp(isSpy ? 'ШПИОН' : 'АГЕНТ', 40, c, isSpy ? -6 : 4, 40, 1.1);
    stamp.classList.add('center-x');
    card.appendChild(stamp);
    card.appendChild(space(10));
    const note = mono(isSpy ? 'и сам об этом не знал' : 'он был своим', 11.5, rgba(c, .8));
    note.classList.add('tc');
    card.appendChild(note);
    card.appendChild(space(16));
    const rest = el('div'); rest.style.display = 'flex'; rest.style.flexDirection = 'column';
    const left = round.spiesLeft();
    const text = !isSpy ? 'Выгнали агента — победили шпионы.'
      : left === 0 ? 'Это последний шпион. Пусть один раз назовёт место агентов: угадал — победили шпионы, нет — победили агенты.'
        : 'Пусть один раз назовёт место агентов: угадал — победили шпионы, нет — выбывает. Шпионы ещё есть, игра идёт.';
    const tv = body(text, 16, C.TEXT2); tv.classList.add('tc');
    rest.appendChild(tv);
    rest.appendChild(space(16));
    const goOn = isSpy && left > 0;
    rest.appendChild(cardBtn(GlowButton(goOn ? 'ИГРАЕМ ДАЛЬШЕ' : 'РАСКРЫТЬ ВСЁ', null, false, false).onTapDo(goOn ? dismissOverlay : showReveal)));
    rest.appendChild(cardBtn(GlowButton(goOn ? 'РАСКРЫТЬ ВСЁ' : 'НАЗАД', null, false, true).onTapDo(goOn ? showReveal : dismissOverlay), 2));
    card.appendChild(rest);
    stamp.slam(120, card);
    note.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 420, fill: 'backwards' });
    rest.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: 520, easing: EASE.decel, fill: 'backwards' });
    guard(800);
  }

  // ---------- как играть ----------
  const HOWTO = [
    ['СУТЬ ИГРЫ', 'Все игроки находятся в одном месте — например, в больнице. Все, кроме шпиона: он места не знает.\n\nАгенты ищут шпиона. Шпион прячется среди них и пытается понять, где все.', null],
    ['РАЗДАЧА', 'Выберите, сколько игроков и шпионов, и нажмите «Играть».\n\nПередавайте телефон по кругу. Каждый тайком смотрит свою роль и запоминает номер из «Дела №».', null],
    ['ВОПРОСЫ', 'По очереди спрашивайте друг друга о месте. Отвечайте так, чтобы свои поняли, а шпион — нет.', '«Ты тут часто бываешь?»\n«Здесь шумно?»\n«Что ты тут обычно делаешь?»'],
    ['ГОЛОСОВАНИЕ', 'Любой может в любой момент обвинить игрока. Все голосуют: если большинство «за», игрока выгоняют, и он честно говорит, кто он.', null],
    ['КТО ПОБЕДИЛ', 'Выгнали агента — победили шпионы.\n\nВыгнали шпиона — он называет место. Угадал — шпионы победили. Не угадал — выбывает. Шпионов не осталось — победили агенты.', 'Проверить: кнопка «Кто шпион?»'],
    ['ШПИОН РАСКРЫЛСЯ', 'Шпион может сам раскрыться в любой момент и назвать место.\n\nУгадал — шпионы победили. Не угадал — проиграл.', null],
    ['ПОДСТАВА', 'Режим в настройках. Шпион тоже видит «АГЕНТ», только место у него другое, похожее. Он не знает, что он шпион.\n\nШпионов всегда меньше половины. Поэтому место большинства — это место агентов.', '5 игроков — до 2 шпионов\n4 игрока — только 1\nШпионов может не быть'],
    ['ИТОГ ПОДСТАВЫ', 'Выгнанного проверьте кнопкой «Проверить игрока» на экране игры. Телефон скажет только роль.\n\nАгент — победили шпионы.\n\nШпион — он один раз угадывает место агентов. Угадал — шпионы победили, нет — выбывает. Шпионов не осталось — победили агенты.', null],
  ];
  function howToCard(i) {
    const card = el('div', 'card');
    card.style.padding = '20px 22px 22px';
    const n = String(i + 1).padStart(2, '0') + ' / ' + String(HOWTO.length).padStart(2, '0');
    card.appendChild(row(mono('правило', 11.5, C.TEXT2), hgrow(), mono(n, 11.5, rgba(C.GREEN, .8))));
    card.appendChild(space(14));
    const t = el('div', 'disp', HOWTO[i][0]);
    t.style.cssText = `font-size:30px;color:${C.GREEN};text-shadow:0 0 14px ${rgba(C.GREEN, .5)};line-height:1.25`;
    card.appendChild(t);
    card.appendChild(dashed());
    const txt = body(HOWTO[i][1], 18.5, C.TEXT); txt.classList.add('ht');
    card.appendChild(txt);
    if (HOWTO[i][2]) { card.appendChild(space(16)); card.appendChild(el('div', 'example', HOWTO[i][2])); }
    const s = el('div', 'slide'); s.appendChild(card);
    return s;
  }
  function Pager(slides, onPage) {
    const p = el('div', 'pager');
    slides.forEach(s => p.appendChild(s));
    let pg = 0, offset = 0, dragging = false, tracking = false, sx = 0, sy = 0, id = null, samples = [];
    const last = slides.length - 1;
    const place = animate => {
      const w = p.clientWidth;
      slides.forEach((s, i) => {
        const tx = (i - pg) * w + offset, f = w ? Math.min(1, Math.abs(tx) / w) : 0;
        s.style.transition = animate ? 'transform .3s cubic-bezier(.165,.84,.44,1), opacity .3s cubic-bezier(.165,.84,.44,1)' : 'none';
        s.style.transform = `translateX(${tx}px) scale(${1 - .08 * f})`;
        s.style.opacity = String(1 - .65 * f);
      });
    };
    const go = n => { n = Math.max(0, Math.min(last, n)); const ch = n !== pg; pg = n; offset = 0; place(true); if (ch) onPage(pg); };
    p.addEventListener('pointerdown', e => { tracking = true; dragging = false; sx = e.clientX; sy = e.clientY; id = e.pointerId; samples = [[e.clientX, now()]]; });
    p.addEventListener('pointermove', e => {
      if (!tracking || e.pointerId !== id) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (!dragging) {
        if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) { dragging = true; sx = e.clientX; try { p.setPointerCapture(id); } catch (x) { /* */ } }
        else if (Math.abs(dy) > 10) { tracking = false; return; }
        else return;
      }
      let d = e.clientX - sx;
      if ((pg === 0 && d > 0) || (pg === last && d < 0)) d *= .3;
      offset = d; place(false);
      samples.push([e.clientX, now()]); if (samples.length > 5) samples.shift();
    });
    const end = e => {
      if (!tracking || e.pointerId !== id) return;
      tracking = false;
      if (!dragging) return;
      dragging = false;
      const a = samples[0], b = samples[samples.length - 1];
      const v = b && a && b[1] > a[1] ? (b[0] - a[0]) / (b[1] - a[1]) * 1000 : 0;
      const w = p.clientWidth;
      let target = pg;
      if (offset < -w * .18 || v < -900) target = pg + 1; else if (offset > w * .18 || v > 900) target = pg - 1;
      go(target);
    };
    p.addEventListener('pointerup', end);
    p.addEventListener('pointercancel', end);
    // длинные карточки: уменьшаем текст, пока карточка не влезет без прокрутки
    const fitCards = () => slides.forEach(s => {
      const c = s.firstChild, t = c.querySelector('.ht');
      for (let f = 18.5; f >= 13; f -= .5) { t.style.fontSize = f + 'px'; if (c.scrollHeight <= c.clientHeight + 1) break; }
    });
    new ResizeObserver(() => { fitCards(); place(false); }).observe(p);
    p.go = go; p.page = () => pg;
    return p;
  }
  function showHowTo() {
    const v = page();
    v.appendChild(topRow(pill('← назад', showSetup), C.GREEN, 'инструктаж'));
    v.appendChild(space(14));
    const title = Glitch('КАК ИГРАТЬ', 36, C.TEXT, true);
    v.appendChild(title);
    v.appendChild(space(18));
    const dots = el('div', 'dots');
    HOWTO.forEach((_, i) => dots.appendChild(el('i', i === 0 ? 'on' : '')));
    let next;
    const pager = Pager(HOWTO.map((_, i) => howToCard(i)), p => {
      [...dots.children].forEach((d, i) => d.classList.toggle('on', i === p));
      const lastP = p >= HOWTO.length - 1;
      next.setLabel(lastP ? 'ПОНЯТНО' : 'ДАЛЕЕ', lastP ? 'можно играть' : 'или листай пальцем');
    });
    v.appendChild(pager);
    v.appendChild(space(16));
    v.appendChild(dots);
    v.appendChild(space(6));
    next = GlowButton('ДАЛЕЕ', 'или листай пальцем', true, false).onTapDo(() => {
      if (pager.page() >= HOWTO.length - 1) showSetup(); else pager.go(pager.page() + 1);
    });
    v.appendChild(next);
    v.style.overflowY = 'hidden';
    swap(v, HOWTO_SCREEN);
    title.burstLater(260, 420);
  }

  // ---------- настройки ----------
  function showSettings() {
    let packs = Store.packs();
    const ready = Store.readyPacks();
    const v = page();
    v.appendChild(topRow(pill('← назад', showSetup), C.GREEN, 'досье игры'));
    v.appendChild(space(14));
    const title = Glitch('НАСТРОЙКИ', 36, C.TEXT, true);
    v.appendChild(title);
    v.appendChild(space(10));

    const box = el('div', 'scrollbox'), col = el('div', 'col');
    box.appendChild(col);
    const shead = (text, right) => {
      const r = el('div', 'row shead');
      r.appendChild(mono(text, 11.5, C.TEXT2));
      r.appendChild(el('div', 'ln' + (right ? ' r' : '')));
      if (right) r.appendChild(right);
      return r;
    };
    col.appendChild(shead('режим игры'));
    const modeTiles = [];
    const modeTile = (m, name, text) => {
      const t = el('div', 'tile'), radio = Radio();
      t.appendChild(row(radio, el('div', 'tt', name)));
      t.appendChild(el('div', 'td', text));
      t.update = animate => {
        const on = mode === m;
        t.classList.toggle('on', on); radio.setOn(on);
        if (animate && on) t.animate([{ transform: 'scale(.96)' }, { transform: 'scale(1)' }], { duration: 260, easing: EASE.over2 });
      };
      onTap(t, () => { if (mode === m) return; mode = m; Store.saveMode(m); modeTiles.forEach(x => x.update(true)); }, { haptic: true });
      t.update(false);
      modeTiles.push(t);
      return t;
    };
    col.appendChild(modeTile(Game.CLASSIC, 'КЛАССИКА', 'Шпион знает, что он шпион, но не знает места. Его задача — не выдать себя и угадать, где вы.'));
    col.appendChild(space(10));
    col.appendChild(modeTile(Game.PODSTAVA, 'ПОДСТАВА', 'У шпиона другое место из той же темы, и он уверен, что он агент. Вычислить его сложнее.'));
    col.appendChild(space(26));

    col.appendChild(shead('перевод'));
    const enTile = el('div', 'tile'), enCheck = Check();
    enTile.appendChild(row(enCheck, el('div', 'tt', 'АНГЛИЙСКИЙ')));
    enTile.appendChild(el('div', 'td', 'Под названием места мелко написан перевод: «Больница» — Hospital.'));
    enTile.update = () => { const on = Store.english(); enTile.classList.toggle('on', on); enCheck.setOn(on); };
    onTap(enTile, () => {
      Store.saveEnglish(!Store.english());
      enTile.update();
      if (Store.english()) enTile.animate([{ transform: 'scale(.96)' }, { transform: 'scale(1)' }], { duration: 260, easing: EASE.over2 });
    });
    enTile.update();
    col.appendChild(enTile);
    col.appendChild(space(26));

    const chip = el('button', 'chip', 'ВСЕ');
    const packTiles = [];
    const setPacks = next => {
      if (Packs.equal(next, packs)) return;
      const was = packs;
      packs = next;
      Store.savePacks(next);
      packTiles.forEach(t => t.update(was.has(t.pid) !== next.has(t.pid)));
      const all = Packs.isAll(ready, packs);
      if (all && !chip.classList.contains('on')) chip.animate([{ transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 240, easing: EASE.over2 });
      chip.classList.toggle('on', all);
    };
    onTap(chip, () => setPacks(Packs.all(ready, packs)));
    col.appendChild(shead('паки слов', chip));
    for (const pk of Packs.ALL) {
      const size = Store.packSize(pk.id), isReady = size > 0;
      const t = el('div', 'tile' + (isReady ? '' : ' soon')), check = Check();
      t.pid = pk.id;
      const cnt = el('div', 'tc2', isReady ? size + ' ' + Game.plural(size, 'место', 'места', 'мест') : 'скоро');
      t.appendChild(row(check, el('div', 'tt', up(pk.name)), hgrow(), cnt));
      t.appendChild(el('div', 'td', pk.about));
      t.update = animate => {
        const on = packs.has(pk.id);
        t.classList.toggle('on', on); check.setOn(on);
        if (animate && on) t.animate([{ transform: 'scale(.96)' }, { transform: 'scale(1)' }], { duration: 260, easing: EASE.over2 });
      };
      if (isReady) onTap(t, () => {
        if (packs.has(pk.id) && packs.size === 1) { haptic(); shakeView(t); return; } // последний пак не выключается
        setPacks(Packs.toggle(packs, pk.id));
      }, { haptic: false });
      t.update(false);
      packTiles.push(t);
      col.appendChild(t);
      col.appendChild(space(10));
    }
    chip.classList.toggle('on', Packs.isAll(ready, packs));
    v.appendChild(box);
    const ok = cardBtn(GlowButton('ГОТОВО', null, false, false).onTapDo(showSetup), 4);
    v.appendChild(ok);
    v.style.overflowY = 'hidden';
    swap(v, SETTINGS);
    title.burstLater(260, 420);
  }

  // ---------- подсказка «На экран Домой» (только в Safari, один раз) ----------
  function maybeInstallHint() {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (!ios || navigator.standalone || Store.flag('installHint') || overlay) return;
    setTimeout(() => {
      if (screen !== SETUP || overlay) return;
      Store.setFlag('installHint');
      const card = overlayCard();
      card.appendChild(Glitch('НА ЭКРАН «ДОМОЙ»', 24, C.TEXT, false));
      card.appendChild(space(10));
      card.appendChild(body('Так «Шпион» откроется как приложение: на весь экран и без интернета.', 16, C.TEXT2));
      card.appendChild(space(14));
      card.appendChild(el('div', 'example', '1. Нажми «Поделиться» в Safari\n2. «На экран „Домой“»\n3. «Добавить»'));
      card.appendChild(space(14));
      card.appendChild(cardBtn(GlowButton('ПОНЯТНО', null, false, false).onTapDo(dismissOverlay)));
      openOverlay(card);
    }, 900);
  }

  // экран роли не должен попасть в превью переключателя приложений
  document.addEventListener('visibilitychange', () => {
    if (current && current.classList.contains('role')) current.style.visibility = document.visibilityState === 'hidden' ? 'hidden' : '';
  });

  // ================= запуск =================
  async function boot() {
    try {
      await Promise.race([
        Promise.all(['80px Dela', '30px Cond', '16px Body', '14px BodyB', '11px Mono'].map(f => document.fonts.load(f, 'АБВ'))),
        new Promise(r => setTimeout(r, 2500)),
      ]);
    } catch (e) { /* шрифты подтянутся сами */ }
    Bg.start();
    requestAnimationFrame(frame);
    showSetup();
    const bootEl = document.getElementById('boot');
    if (bootEl) { bootEl.style.opacity = '0'; setTimeout(() => bootEl.remove(), 350); }
    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      // вышло обновление: на главном экране перезапускаемся сразу, посреди раунда — нет
      const had = !!navigator.serviceWorker.controller;
      let done = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (had && !done && screen === SETUP && !overlay) { done = true; location.reload(); }
      });
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
    }
  }
  window.ShpionApp = { version: VERSION, show: { setup: () => showSetup(), settings: () => showSettings(), howto: () => showHowTo() } };
  boot();
})();
