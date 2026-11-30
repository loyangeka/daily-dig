/* Daily Dig — client. Talks only to the app server (/api/*); the server
   owns the map, the score, and the rules. */
'use strict';

const EMOJI = { chest: '💰', gem: '💎', gold: '🪙', trap: '💣', empty: '🕳️' };
const SHARE_EMOJI = { chest: '💰', gem: '💎', gold: '🪙', trap: '💣', empty: '⬛' };

const $ = (id) => document.getElementById(id);
const gridEl = $('grid');

let state = null;
let viewMode = 'dig'; // 'dig' | 'heat' | 'map'
let countdownTimer = null;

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

function render() {
  if (!state) return;
  $('dateLabel').textContent = `Map of ${state.day} (UTC)`;
  $('streak').textContent = state.streak > 0 ? `🔥 ${state.streak} day streak` : 'No streak yet — start today';
  $('score').textContent = state.score;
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
      btn.textContent = n > 0 ? String(n) : '·';
      btn.disabled = true;
    } else if (viewMode === 'map' && state.map) {
      const dug = dugByCell.get(cell);
      btn.classList.add('dug', state.map[cell]);
      btn.textContent = EMOJI[state.map[cell]];
      btn.disabled = true;
      if (dug) btn.style.outline = '2px solid rgba(245,185,66,.7)';
    } else {
      const dug = dugByCell.get(cell);
      if (dug) {
        btn.classList.add('dug', dug.content);
        btn.disabled = true;
        btn.innerHTML = `${EMOJI[dug.content]}<span class="hint ${hintClass(dug.hint)}">${dug.hint}</span>`;
        btn.title = dug.content === 'empty' ? 'Empty — the number is steps to the chest' : dug.content;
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
    end.hidden = false;
    $('endTitle').textContent = state.foundChest ? '💰 You found the chest!' : '⏰ Out of digs!';
    $('endLine').textContent = state.foundChest
      ? 'Jackpot — and the unused digs turned into bonus points.'
      : 'Hit “Reveal the map” to see where the chest was hiding. New map tomorrow!';
    $('endScore').textContent = state.score;
    $('endRank').textContent = state.myRank ? `#${state.myRank}` : '—';
    $('endStreak').textContent = state.streak > 0 ? `🔥 ${state.streak}` : '—';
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
  t.textContent = msg;
  t.className = kind || '';
}

async function dig(cell, btn) {
  btn.disabled = true;
  try {
    const result = await api('/api/dig', { cell });
    state = result;
    const d = result.dug;
    if (d.content === 'chest') {
      toast(`💰 CHEST! +${d.points} pts (incl. ${result.bonus} bonus)`, 'good');
    } else if (d.content === 'gem') {
      toast('💎 A gem! +50 pts', 'good');
    } else if (d.content === 'gold') {
      toast('🪙 Gold nugget! +30 pts', 'good');
    } else if (d.content === 'trap') {
      toast('💣 Trap! −40 pts', 'bad');
      gridEl.classList.remove('shake');
      void gridEl.offsetWidth;
      gridEl.classList.add('shake');
    } else {
      toast(`Empty… but the chest is ${d.hint} step${d.hint === 1 ? '' : 's'} from here.`, '');
    }
    render();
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

$('btnHeat').addEventListener('click', () => { viewMode = viewMode === 'heat' ? 'dig' : 'heat'; render(); });
$('btnMap').addEventListener('click', () => { viewMode = viewMode === 'map' ? 'dig' : 'map'; render(); });
$('btnCopy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(shareText());
    toast('Copied! Paste it in the comments to flex your dig. 📋', 'good');
  } catch {
    toast('Copy failed — long-press to copy from a comment instead.', 'bad');
  }
});

api('/api/state')
  .then((s) => { state = s; render(); })
  .catch(() => toast('Could not load today’s map. Pull to retry.', 'bad'));
