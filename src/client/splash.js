import { requestExpandedMode } from '@devvit/web/client';

const dateEl = document.getElementById('splash-date');
if (dateEl) {
  const now = new Date();
  const label = now.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
  dateEl.textContent = `Today's map · ${label} (UTC)`;
}

const btn = document.getElementById('start-btn');
if (btn) {
  btn.addEventListener('click', (e) => requestExpandedMode(e, 'game'));
}
