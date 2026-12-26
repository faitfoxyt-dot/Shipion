// Логика «Шпиона» — перенос Game, Round, WordPool, Packs из Android-версии 1.7 один в один.
// Без DOM: проверяется в tests/logic.test.js (node).
(function (root) {
  'use strict';

  // ---------- случайность ----------
  /** Как SecureRandom.nextInt(n) на Android: равномерно, без перекоса. */
  function rndInt(n) {
    if (n <= 0) return 0;
    const lim = Math.floor(0x100000000 / n) * n;
    const a = new Uint32Array(1);
    for (;;) {
      (root.crypto || globalThis.crypto).getRandomValues(a);
      if (a[0] < lim) return a[0] % n;
    }
  }
  const secure = { nextInt: rndInt };

  /** java.util.Random — нужен, чтобы узор отпечатка и потёртости штампа совпадали с Android. */
  function JRandom(seed) {
    const M = (1n << 48n) - 1n;
    let s = (BigInt(seed) ^ 0x5DEECE66Dn) & M;
    this.next = function (bits) {
      s = (s * 0x5DEECE66Dn + 0xBn) & M;
      return Number(s >> BigInt(48 - bits));
    };
    this.nextFloat = function () { return this.next(24) / 16777216; };
  }
  function javaHash(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) h = (Math.imul(h, 31) + str.charCodeAt(i)) | 0;
    return h;
  }

  // ---------- Game ----------
  const Game = {
    MIN_PLAYERS: 3, MAX_PLAYERS: 20, MAX_SPIES: 20, DEFAULT_PLAYERS: 5, DEFAULT_SPIES: 1,
    CLASSIC: 0, PODSTAVA: 1, LOCK_SECONDS: 5,
    clampMode(m) { return m === 1 ? 1 : 0; },
    plural(n, one, few, many) {
      const a = Math.abs(n) % 100, b = a % 10;
      if (a > 10 && a < 20) return many;
      if (b === 1) return one;
      if (b >= 2 && b <= 4) return few;
      return many;
    },
    mmss(sec) {
      if (sec < 0) sec = 0;
      const m = Math.floor(sec / 60), s = sec % 60;
      return m + ':' + (s < 10 ? '0' : '') + s;
    },
  };

  // ---------- Round ----------
  function Round(mode, players, spy, word, spyWord) {
    this.mode = mode; this.players = players; this.spy = spy; this.word = word; this.spyWord = spyWord;
    this.checked = new Array(players).fill(false);
    this.dealt = 0; this.startedAt = 0;
  }
  Round.prototype.podstava = function () { return this.mode === Game.PODSTAVA; };
  Round.prototype.placeOf = function (i) { return this.spy[i] ? this.spyWord : this.word; };
  Round.prototype.spyCount = function () { return this.spy.filter(Boolean).length; };
  Round.prototype.allSpies = function () { return this.spyCount() === this.players; };
  Round.prototype.spyNumbers = function () { const o = []; this.spy.forEach((s, i) => { if (s) o.push(i + 1); }); return o; };
  Round.prototype.check = function (i) { this.checked[i] = true; return this.spy[i]; };
  Round.prototype.spiesLeft = function () { let n = 0; for (let i = 0; i < this.players; i++) if (this.spy[i] && !this.checked[i]) n++; return n; };
  Round.prototype.done = function () { return this.dealt >= this.players; };
  Round.clampPlayers = p => Math.max(Game.MIN_PLAYERS, Math.min(Game.MAX_PLAYERS, p));
  Round.clampSpies = s => Math.max(0, Math.min(Game.MAX_SPIES, s));
  /** В «Подставе» шпионов строго меньше половины (Тимур, 1.6). */
  Round.maxSpies = (mode, players) => mode === Game.PODSTAVA ? Math.floor((players - 1) / 2) : Game.MAX_SPIES;
  Round.effectiveSpies = (mode, spies, players) => Math.max(0, Math.min(players, Math.min(spies, Round.maxSpies(mode, players))));
  /** Collections.shuffle — тот же алгоритм. */
  Round.pickSpies = function (players, spies, rnd) {
    const idx = []; for (let i = 0; i < players; i++) idx.push(i);
    for (let i = idx.length - 1; i > 0; i--) { const j = rnd.nextInt(i + 1); const t = idx[i]; idx[i] = idx[j]; idx[j] = t; }
    const s = new Array(players).fill(false);
    for (let i = 0; i < spies && i < players; i++) s[idx[i]] = true;
    return s;
  };

  // ---------- WordPool ----------
  const DAY = 24 * 60 * 60 * 1000;
  const DEFAULT_COOLDOWN = 30 * DAY, DECOY_COOLDOWN = 7 * DAY;

  function WordPool(bank, sections, usedIn, cooldown) {
    const seen = new Set(); this.words = [];
    for (const w of bank) { if (w == null) continue; const t = String(w).trim(); if (!t || seen.has(t)) continue; seen.add(t); this.words.push(t); }
    this.used = new Map();
    for (const [k, v] of usedIn) if (seen.has(k) && v != null) this.used.set(k, v);
    this.section = new Map(sections || []);
    this.cooldown = cooldown;
  }
  WordPool.prototype.size = function () { return this.words.length; };
  WordPool.prototype.isFresh = function (w, now) {
    const t = this.used.get(w);
    return t == null || now - t >= this.cooldown || now < t;
  };
  WordPool.prototype.fresh = function (now) { return this.words.filter(w => this.isFresh(w, now)); };
  WordPool.prototype.releaseOldestHalf = function () {
    const list = [...this.used.keys()];
    if (!list.length) return 0;
    list.sort((a, b) => (this.used.get(a) - this.used.get(b)) || (a < b ? -1 : a > b ? 1 : 0));
    const n = Math.floor((list.length + 1) / 2);
    for (let i = 0; i < n; i++) this.used.delete(list[i]);
    return n;
  };
  WordPool.prototype.next = function (now, rnd) {
    if (!this.words.length) return null;
    let f = this.fresh(now);
    if (!f.length) { this.releaseOldestHalf(); f = this.fresh(now); }
    if (!f.length) f = this.words.slice();
    const w = f[rnd.nextInt(f.length)];
    this.used.set(w, now);
    return w;
  };
  /** «Подстава»: место шпиона из того же раздела, КД 7 дней. */
  WordPool.prototype.decoy = function (main, now, rnd) {
    const sec = this.section.get(main);
    const same = sec != null ? this.words.filter(w => w !== main && this.section.get(w) === sec) : [];
    let w = null;
    const f = same.filter(x => this.isFresh(x, now));
    if (f.length) w = f[rnd.nextInt(f.length)];
    else if (same.length) { for (const x of same) if (w == null || this.used.get(x) < this.used.get(w)) w = x; }
    else {
      let g = this.fresh(now).filter(x => x !== main);
      if (!g.length) g = this.words.filter(x => x !== main);
      if (g.length) w = g[rnd.nextInt(g.length)];
    }
    if (w != null) {
      const mark = now - Math.max(0, this.cooldown - DECOY_COOLDOWN);
      const old = this.used.get(w);
      if (old == null || old < mark) this.used.set(w, mark);
    }
    return w;
  };
  WordPool.parseSections = function (text) {
    const out = new Map(); let cur = null;
    for (const line of text.split('\n')) {
      const t = line.trim(); if (!t) continue;
      if (t[0] === '#') {
        const h = t.slice(1).trim();
        if (h.startsWith('---') && h.endsWith('---') && h.length > 6) cur = h.slice(3, h.length - 3).trim();
        continue;
      }
      if (cur != null && !out.has(t)) out.set(t, cur);
    }
    return out;
  };
  WordPool.parseBank = function (text) {
    const out = [];
    for (const line of text.split('\n')) { const t = line.trim(); if (!t || t[0] === '#') continue; out.push(t); }
    return out;
  };
  WordPool.DAY = DAY; WordPool.DEFAULT_COOLDOWN = DEFAULT_COOLDOWN; WordPool.DECOY_COOLDOWN = DECOY_COOLDOWN;

  // ---------- Packs (1.7: 18+ убран, остальные наполнены) ----------
  const PACKS = [
    { id: 'mix', name: 'Микс', about: 'Места всех видов вперемешку: от кухни до Юпитера.' },
    { id: 'obychnye', name: 'Обычные', about: 'Места из обычной жизни: прихожая, маршрутка, блинная.' },
    { id: 'neobychnye', name: 'Необычные', about: 'Туда попадают редко: Кремль, айсберг, кабина машиниста.' },
    { id: 'smeshnye', name: 'Смешные', about: 'Неловкие и весёлые места: примерочная, выкуп невесты, тимбилдинг.' },
    { id: 'absurd', name: 'Абсурд', about: 'Куда можно попасть, но странно: багажник, ступа Бабы-Яги, Сатурн.' },
  ];
  const Packs = {
    ALL: PACKS, DEFAULT: 'mix',
    byId(id) { return PACKS.find(p => p.id === id) || null; },
    ordered(ids) { return PACKS.filter(p => ids.has(p.id)).map(p => p.id); },
    parse(saved, ready) {
      const out = new Set();
      if (saved != null) for (const s of String(saved).split(',')) { const t = s.trim(); if (ready.has(t) && Packs.byId(t)) out.add(t); }
      if (!out.size) {
        if (ready.has(Packs.DEFAULT)) out.add(Packs.DEFAULT);
        else for (const p of PACKS) if (ready.has(p.id) && !p.adult) { out.add(p.id); break; }
      }
      return new Set(Packs.ordered(out));
    },
    format(ids) { return Packs.ordered(ids).join(','); },
    all(ready, current) { return new Set(PACKS.filter(p => ready.has(p.id) && (!p.adult || current.has(p.id))).map(p => p.id)); },
    isAll(ready, current) { return PACKS.every(p => !ready.has(p.id) || p.adult || current.has(p.id)); },
    toggle(current, id) {
      const out = new Set(current);
      if (out.has(id)) { if (out.size > 1) out.delete(id); } else out.add(id);
      return new Set(Packs.ordered(out));
    },
    names(ids) { return Packs.ordered(ids).map(id => Packs.byId(id).name).join(' + '); },
    equal(a, b) { return a.size === b.size && [...a].every(x => b.has(x)); },
  };

  root.Shpion = { Game, Round, WordPool, Packs, secure, JRandom, javaHash };
})(typeof window !== 'undefined' ? window : globalThis);
