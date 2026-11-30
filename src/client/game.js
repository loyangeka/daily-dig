/* Daily Dig — client. Talks only to the app server (/api/*); the server
   owns the map, the score, and the rules.
   Presentation layer: custom SVG art, WebAudio synth SFX, particles. */
'use strict';

const EMOJI = { chest: '💰', gem: '💎', gold: '🪙', trap: '💣', empty: '🕳️' };
const SHARE_EMOJI = { chest: '💰', gem: '💎', gold: '🪙', trap: '💣', empty: '⬛' };
const art = (name) => `<svg class="art" aria-hidden="true"><use href="#i-${name}"></use></svg>`;

const $ = (id) => document.getElementById(id);
const gridEl = $('grid');

let state = null;
let viewMode = 'dig'; // 'dig' | 'heat' | 'map'
let countdownTimer = null;
let shownScore = 0;

/* ------------------------------------------------------------------ SFX --
   Tiny WebAudio synth — no audio files. Context is created lazily on the
   first user gesture (dig click), which satisfies autoplay policies. */
const sfx = (() => {
  let ctx = null;
  let muted = false;
  try { muted = localStorage.getItem('dd-muted') === '1'; } catch { /* private mode */ }
  const ensure = () => {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctx = new AC();
    }
    if (ctx && ctx.state === 'suspended') ctx.resume();
    return ctx;
  };
  const tone = (freq, t0, dur, type = 'sine', vol = 0.16, slideTo = null) => {
    if (!ensure() || muted) return;
    const t = ctx.currentTime + t0;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t); o.stop(t + dur + 0.05);
  };
  const noise = (t0, dur, vol = 0.2, freq = 800) => {
    if (!ensure() || muted) return;
    const t = ctx.currentTime + t0;
    const len = Math.max(1, (dur * ctx.sampleRate) | 0);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
    const g = ctx.createGain(); g.gain.value = vol;
    src.connect(f).connect(g).connect(ctx.destination);
    src.start(t);
  };
  return {
    get muted() { return muted; },
    toggle() {
      muted = !muted;
      try { localStorage.setItem('dd-muted', muted ? '1' : '0'); } catch { /* ignore */ }
      return muted;
    },
    unlock() { ensure(); },
    click() { tone(660, 0, 0.06, 'triangle', 0.07); },
    dig() { noise(0, 0.12, 0.22, 500); tone(140, 0, 0.12, 'sine', 0.2, 60); },
    empty() { noise(0, 0.1, 0.14, 400); tone(110, 0, 0.14, 'sine', 0.14, 55); },
    gem() { tone(1318, 0, 0.12, 'sine', 0.14); tone(1760, 0.07, 0.18, 'sine', 0.12); },
    gold() { tone(1568, 0, 0.07, 'square', 0.06); tone(2093, 0.06, 0.14, 'square', 0.05); },
    trap() { noise(0, 0.35, 0.3, 300); tone(90, 0, 0.35, 'sawtooth', 0.16, 38); },
    chest() {
      [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.09, 0.22, 'triangle', 0.15));
      tone(1318, 0.38, 0.4, 'sine', 0.12);
      noise(0.1, 0.3, 0.05, 4000);
    },
  };
})();

/* -------------------------------------------------------------- Particles */
function burst(el, colors, n = 9, power = 46) {
  const rect = el.getBoundingClientRect();
  const host = el.offsetParent || document.body;
  const hostRect = host.getBoundingClientRect();
  const cx = rect.left - hostRect.left + rect.width / 2;
  const cy = rect.top - hostRect.top + rect.height / 2;
  for (let i = 0; i < n; i++) {
    const p = document.createElement('span');
    p.className = 'particle';
    p.style.background = colors[i % colors.length];
    p.style.left = `${cx}px`;
    p.style.top = `${cy}px`;
    host.appendChild(p);
    const ang = Math.random() * Math.PI * 2;
    const dist = power * (0.45 + Math.random() * 0.8);
    const dx = Math.cos(ang) * dist;
    const dy = Math.sin(ang) * dist - 18;
    p.animate(
      [
        { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy + 34}px)) scale(.4)`, opacity: 0 },
      ],
      { duration: 480 + Math.random() * 260, easing: 'cubic-bezier(.17,.67,.35,1)' },
    ).onfinish = () => p.remove();
  }
}

function floatScore(el, text, bad = false) {
  const rect = el.getBoundingClientRect();
  const host = el.offsetParent || document.body;
  const hostRect = host.getBoundingClientRect();
  const s = document.createElement('span');
  s.className = `floatscore${bad ? ' bad' : ''}`;
  s.textContent = text;
  s.style.left = `${rect.left - hostRect.left + rect.width / 2}px`;
  s.style.top = `${rect.top - hostRect.top + rect.height / 2}px`;
  host.appendChild(s);
  s.animate(
    [
      { transform: 'translate(-50%,-50%) scale(.8)', opacity: 0 },
      { transform: 'translate(-50%,-90%) scale(1.12)', opacity: 1, offset: 0.25 },
      { transform: 'translate(-50%,-190%) scale(1)', opacity: 0 },
    ],
    { duration: 950, easing: 'cubic-bezier(.2,.7,.3,1)' },
  ).onfinish = () => s.remove();
}

function trapFlash() {
  const f = $('flash');
  if (f) f.animate([{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 0 }], { duration: 480, easing: 'ease-out' });
}

function confetti(host) {
  const colors = ['#f5b942', '#ffd97a', '#7bc950', '#38bdf8', '#f3e9d2'];
  const rect = host.getBoundingClientRect();
  for (let i = 0; i < 42; i++) {
    const p = document.createElement('span');
    p.className = 'confetti';
    p.style.background = colors[i % colors.length];
    p.style.left = `${Math.random() * rect.width}px`;
    p.style.top = `${-10 - Math.random() * 30}px`;
    host.appendChild(p);
    const dx = (Math.random() - 0.5) * 90;
    const rot = (Math.random() - 0.5) * 560;
    p.animate(
      [
        { transform: 'translate(0,0) rotate(0deg)', opacity: 1 },
        { transform: `translate(${dx}px, ${rect.height + 50}px) rotate(${rot}deg)`, opacity: 0.9 },
      ],
      { duration: 1300 + Math.random() * 900, delay: Math.random() * 220, easing: 'cubic-bezier(.2,.6,.4,1)' },
    ).onfinish = () => p.remove();
  }
}

/* ------------------------------------------------------------------ API */
async function api(path, body) {
  const res = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `http_${res.status}`);
  return data;
}

function hintClass(hint) {
  if (hint <= 2) return 'hot';
  if (hint <= 4) return 'warm';
  return 'cold';
}

function countUp(el, from, to) {
  if (from === to) { el.textContent = to; return; }
  const t0 = performance.now();
  const dur = 450;
  const step = (t) => {
    const k = Math.min(1, (t - t0) / dur);
    const eased = 1 - Math.pow(1 - k, 3);
    el.textContent = Math.round(from + (to - from) * eased);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  el.classList.remove('bump');
  void el.offsetWidth;
  el.classList.add('bump');
}

function render(fxCell = -1, fxKind = '') {
  if (!state) return;
  $('dateLabel').textContent = `Map of ${state.day} (UTC)`;
  $('streak').innerHTML = state.streak > 0
    ? `<span class="flame">🔥</span> ${state.streak} day streak`
    : 'No streak yet — start today';
  countUp($('score'), shownScore, state.score);
  shownScore = state.score;
  $('players').textContent = `${state.playersToday} player${state.playersToday === 1 ? '' : 's'}`;
  $('pips').innerHTML = Array.from({ length: 8 }, (_, i) =>
    `<span class="${i < state.digsLeft ? '' : 'spent'}">⛏️</span>`).join('');

  gridEl.innerHTML = '';
  const dugByCell = new Map(state.digs.map((d) => [d.cell, d]));
  const maxHeat = Math.max(1, ...state.heat);
  for (let cell = 0; cell < 36; cell++) {
    const btn = document.createElement('button');
    btn.className = 'tile';
    btn.type = 'button';
    if (viewMode === 'heat') {
      const n = state.heat[cell];
      btn.classList.add('heat');
      btn.style.setProperty('--heat', `rgba(228, 87, 46, ${(0.12 + 0.75 * (n / maxHeat)).toFixed(2)})`);
      btn.style.animationDelay = `${cell * 12}ms`;
      btn.textContent = n > 0 ? String(n) : '·';
      btn.disabled = true;
    } else if (viewMode === 'map' && state.map) {
      const dug = dugByCell.get(cell);
      btn.classList.add('dug', state.map[cell]);
      btn.innerHTML = art(state.map[cell]);
      btn.disabled = true;
      if (dug) btn.style.outline = '2px solid rgba(245,185,66,.7)';
    } else {
      const dug = dugByCell.get(cell);
      if (dug) {
        btn.classList.add('dug', dug.content);
        btn.disabled = true;
        btn.innerHTML = `${art(dug.content)}<span class="hint ${hintClass(dug.hint)}">${dug.hint}</span>`;
        btn.title = dug.content === 'empty' ? 'Empty — the number is steps to the chest' : dug.content;
        if (cell === fxCell) btn.classList.add('justdug');
      } else if (state.finished) {
        btn.disabled = true;
      } else {
        btn.innerHTML = '';
        btn.setAttribute('aria-label', `Dig tile ${cell + 1}`);
        btn.addEventListener('click', () => dig(cell, btn));
      }
    }
    gridEl.appendChild(btn);
  }

  const leaders = $('leaders');
  leaders.innerHTML = state.leaderboard.length
    ? state.leaderboard.map((e) =>
        `<li class="${e.user === state.me ? 'me' : ''}">${escapeHtml(e.name || e.user)}<span class="pts">${e.score} pts</span></li>`).join('')
    : '<li>No digs yet today — be the first!</li>';
  $('myrank').textContent = state.myRank
    ? `You are #${state.myRank} today with ${state.score} pts.`
    : 'Dig once to enter today’s board.';

  const end = $('endcard');
  if (state.finished) {
    const wasHidden = end.hidden;
    end.hidden = false;
    $('endTitle').textContent = state.foundChest ? '💰 You found the chest!' : '⏰ Out of digs!';
    $('endLine').textContent = state.foundChest
      ? 'Jackpot — and the unused digs turned into bonus points.'
      : 'Hit “Reveal the map” to see where the chest was hiding. New map tomorrow!';
    $('endScore').textContent = state.score;
    $('endRank').textContent = state.myRank ? `#${state.myRank}` : '—';
    $('endStreak').textContent = state.streak > 0 ? `🔥 ${state.streak}` : '—';
    if (wasHidden && fxKind === 'chest') confetti(gridEl);
  } else {
    end.hidden = true;
  }
  startCountdown();
}

function startCountdown() {
  if (countdownTimer) clearInterval(countdownTimer);
  const tick = () => {
    const now = new Date();
    const next = new Date(now);
    next.setUTCHours(24, 0, 0, 0);
    let s = Math.max(0, Math.floor((next - now) / 1000));
    const h = String(Math.floor(s / 3600)).padStart(2, '0');
    const m = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
    const sec = String(s % 60).padStart(2, '0');
    $('countdown').textContent = `${h}:${m}:${sec}`;
  };
  tick();
  countdownTimer = setInterval(tick, 1000);
}

function toast(msg, kind) {
  const t = $('toast');
  const fresh = t.cloneNode(false);
  fresh.textContent = msg;
  fresh.className = kind || '';
  fresh.id = 'toast';
  t.replaceWith(fresh);
}

async function dig(cell, btn) {
  sfx.unlock();
  sfx.dig();
  btn.disabled = true;
  try {
    const result = await api('/api/dig', { cell });
    state = result;
    const d = result.dug;
    if (d.content === 'chest') {
      sfx.chest();
      toast(`💰 CHEST! +${d.points} pts (incl. ${result.bonus} bonus)`, 'good');
    } else if (d.content === 'gem') {
      sfx.gem();
      toast('💎 A gem! +50 pts', 'good');
    } else if (d.content === 'gold') {
      sfx.gold();
      toast('🪙 Gold nugget! +30 pts', 'good');
    } else if (d.content === 'trap') {
      sfx.trap();
      toast('💣 Trap! −40 pts', 'bad');
      gridEl.classList.remove('shake');
      void gridEl.offsetWidth;
      gridEl.classList.add('shake');
    } else {
      sfx.empty();
      toast(`Empty… but the chest is ${d.hint} step${d.hint === 1 ? '' : 's'} from here.`, '');
    }
    render(cell, d.content);
    const tile = gridEl.children[cell];
    if (tile) {
      if (d.content === 'empty') burst(tile, ['#8a5a30', '#6b4a2c', '#a06a38'], 7, 34);
      else if (d.content === 'gem') { burst(tile, ['#9be7ff', '#38bdf8', '#ffffff'], 10, 44); floatScore(tile, `+${d.points}`); }
      else if (d.content === 'gold' || d.content === 'chest') { burst(tile, ['#f5b942', '#ffd97a', '#fff3d6'], 11, 48); floatScore(tile, `+${d.points}`); }
      else if (d.content === 'trap') { burst(tile, ['#e4572e', '#ffb03a', '#4a4a52'], 10, 52); floatScore(tile, `−${Math.abs(d.points)}`, true); trapFlash(); }
    }
  } catch (err) {
    toast('That dig did not count — try again.', 'bad');
    btn.disabled = false;
  }
}

function shareText() {
  const dugByCell = new Map(state.digs.map((d) => [d.cell, d]));
  const rows = [];
  for (let r = 0; r < 6; r++) {
    let row = '';
    for (let c = 0; c < 6; c++) {
      const dug = dugByCell.get(r * 6 + c);
      row += dug ? SHARE_EMOJI[dug.content] : '🟫';
    }
    rows.push(row);
  }
  return `⛏️ Daily Dig ${state.day} — ${state.score} pts${state.foundChest ? ' 💰 CHEST FOUND' : ''}\n${rows.join('\n')}`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

$('btnHeat').addEventListener('click', () => { sfx.click(); viewMode = viewMode === 'heat' ? 'dig' : 'heat'; render(); });
$('btnMap').addEventListener('click', () => { sfx.click(); viewMode = viewMode === 'map' ? 'dig' : 'map'; render(); });
$('btnCopy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(shareText());
    sfx.gem();
    toast('Copied! Paste it in the comments to flex your dig. 📋', 'good');
  } catch {
    toast('Copy failed — long-press to copy from a comment instead.', 'bad');
  }
});

const btnSound = $('btnSound');
const paintSound = () => { btnSound.textContent = sfx.muted ? '🔇' : '🔊'; };
paintSound();
btnSound.addEventListener('click', () => {
  const m = sfx.toggle();
  paintSound();
  if (!m) sfx.click();
});

api('/api/state')
  .then((s) => { state = s; render(); })
  .catch(() => toast('Could not load today’s map. Pull to retry.', 'bad'));
