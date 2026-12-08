// Self-contained HTML for the public status page, served by src/worker.ts.
// No external assets: inline CSS/JS, matches the Worker's own
// bundle-everything constraint.
import { LOGO_DATA_URI } from "./logo.ts";

export function renderCounterPage(version: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Cindermail Status</title>
<link rel="icon" href="${LOGO_DATA_URI}">
<style>
  :root {
    color-scheme: dark;
    --text: #f6ece3;
    --muted: #a99383;
    --dim: #6f5c4e;
    --line: rgba(255,255,255,0.08);
    --card: rgba(255,255,255,0.035);
    --accent: #ff9d52;
    --up: #4ade80;
    --down: #f87171;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    min-height: 100vh;
    background: radial-gradient(900px 480px at 50% -80px, rgba(255,120,40,0.20), transparent 70%), #0c0908;
    color: var(--text);
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .wrap { position: relative; z-index: 1; width: min(760px, 100% - 32px); margin: 0 auto; padding: 28px 0 40px; }

  header { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 36px; }
  .brand { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 1.05rem; letter-spacing: -0.01em; }
  .logo { width: 34px; height: 34px; border-radius: 9px; display: block; box-shadow: 0 0 18px -4px rgba(255,120,40,0.7); }
  .version { font-size: 0.75rem; color: var(--muted); border: 1px solid var(--line); border-radius: 999px; padding: 4px 10px; }

  .banner {
    display: flex; align-items: center; gap: 18px; padding: 26px 28px; border-radius: 18px;
    border: 1px solid var(--line); background: var(--card); transition: border-color .3s, background .3s;
  }
  .banner.up { border-color: rgba(74,222,128,0.28); background: linear-gradient(180deg, rgba(74,222,128,0.10), rgba(74,222,128,0.03)); }
  .banner.down { border-color: rgba(248,113,113,0.35); background: linear-gradient(180deg, rgba(248,113,113,0.12), rgba(248,113,113,0.03)); }
  .pulse { flex: none; width: 14px; height: 14px; border-radius: 50%; background: var(--dim); }
  .banner.up .pulse { background: var(--up); animation: pulse-up 2.4s ease-out infinite; }
  .banner.down .pulse { background: var(--down); box-shadow: 0 0 14px rgba(248,113,113,0.8); }
  @keyframes pulse-up { 0% { box-shadow: 0 0 0 0 rgba(74,222,128,0.55); } 70%, 100% { box-shadow: 0 0 0 14px rgba(74,222,128,0); } }
  .banner h1 { margin: 0; font-size: 1.35rem; font-weight: 650; letter-spacing: -0.015em; }
  .banner p { margin: 4px 0 0; font-size: 0.82rem; color: var(--muted); }

  h2 { margin: 34px 0 12px; font-size: 0.72rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.1em; color: var(--dim); }
  .card { border: 1px solid var(--line); border-radius: 16px; background: var(--card); overflow: hidden; }
  .service { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 16px 20px; font-size: 0.93rem; }
  .service + .service { border-top: 1px solid var(--line); }
  .right { display: flex; align-items: center; gap: 14px; }
  .ms { font-size: 0.78rem; color: var(--dim); font-variant-numeric: tabular-nums; }
  .state {
    font-size: 0.76rem; font-weight: 600; padding: 3px 10px; border-radius: 999px;
    color: var(--up); background: rgba(74,222,128,0.12);
  }
  .state.down { color: var(--down); background: rgba(248,113,113,0.14); }

  .stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
  .stat { border: 1px solid var(--line); border-radius: 16px; background: var(--card); padding: 18px 18px 16px; }
  .n { display: block; font-size: 1.85rem; font-weight: 700; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; color: var(--accent); transition: color .3s; }
  .n.bump { color: #fff2e2; }
  .label { display: block; margin-top: 2px; font-size: 0.78rem; color: var(--muted); line-height: 1.35; }

  footer { display: flex; justify-content: center; flex-wrap: wrap; gap: 22px; margin-top: 36px; }
  footer a { color: var(--muted); text-decoration: none; font-size: 0.82rem; }
  footer a:hover { color: var(--text); }

  .embers { position: fixed; inset: 0; pointer-events: none; overflow: hidden; }
  .ember {
    position: absolute; bottom: -1rem; width: 3px; height: 3px; border-radius: 50%;
    background: var(--accent); box-shadow: 0 0 6px 1px rgba(255,140,50,0.8);
    animation: rise linear infinite; opacity: 0;
  }
  @keyframes rise {
    0% { transform: translateY(0) translateX(0); opacity: 0; }
    10% { opacity: 0.6; }
    100% { transform: translateY(-100vh) translateX(var(--drift, 20px)); opacity: 0; }
  }
  @media (max-width: 620px) {
    .stats { grid-template-columns: repeat(2, 1fr); }
    .banner { padding: 20px; }
    .banner h1 { font-size: 1.12rem; }
  }
  @media (prefers-reduced-motion: reduce) {
    .banner.up .pulse, .ember { animation: none; }
  }
</style>
</head>
<body>
<div class="embers" id="embers"></div>
<div class="wrap">
  <header>
    <div class="brand"><img class="logo" src="${LOGO_DATA_URI}" alt=""> Cindermail Status</div>
    <span class="version">v${version}</span>
  </header>

  <section class="banner" id="status" aria-live="polite">
    <span class="pulse"></span>
    <div>
      <h1 id="statusText">Checking…</h1>
      <p id="checked">Running checks now.</p>
    </div>
  </section>

  <h2>Services</h2>
  <div class="card" id="checks"><div class="service">Checking…</div></div>

  <h2>All time</h2>
  <div class="stats">
    <div class="stat"><span class="n" id="created">-</span><span class="label">Addresses created</span></div>
    <div class="stat"><span class="n" id="received">-</span><span class="label">Emails received</span></div>
    <div class="stat"><span class="n" id="torched">-</span><span class="label">Torched</span></div>
    <div class="stat"><span class="n" id="users">-</span><span class="label">Users with active addresses</span></div>
  </div>

  <footer>
    <a href="https://cindermail.xyz" target="_blank" rel="noopener">cindermail.xyz</a>
    <a href="https://cindermail.xyz/docs" target="_blank" rel="noopener">Docs</a>
    <a href="https://github.com/Cindermail/cindermail" target="_blank" rel="noopener">Source</a>
  </footer>
</div>
<script>
  // 30 minutes: how long a fetched result is trusted for, and the minimum
  // gap between hits to /counters. Cached in localStorage rather than just
  // relying on setInterval, since a plain interval resets on every page
  // load/refresh, letting someone who keeps reloading poll far more often
  // than intended. The cache makes that impossible: a reload within the
  // window renders instantly from what's stored and only schedules the next
  // real fetch for whatever time is left.
  const POLL_INTERVAL_MS = 30 * 60 * 1000;
  const CACHE_KEY = 'cindermail-counters-v1';

  let last = { created: null, torched: null, received: null, users: null };

  function setStat(id, value) {
    const el = document.getElementById(id);
    el.textContent = value.toLocaleString();
    if (last[id] !== null && last[id] !== value) {
      el.classList.remove('bump');
      void el.offsetWidth; // restart the animation if it's still running
      el.classList.add('bump');
    }
    last[id] = value;
  }

  function setStatus(ok, message, detail) {
    const banner = document.getElementById('status');
    banner.classList.toggle('up', ok);
    banner.classList.toggle('down', !ok);
    document.getElementById('statusText').textContent = message;
    document.getElementById('checked').textContent = detail;
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function renderChecks(checks) {
    const list = document.getElementById('checks');
    list.textContent = '';
    for (const check of checks) {
      const row = el('div', 'service');
      const right = el('span', 'right');
      right.append(el('span', 'ms', check.ms + ' ms'), el('span', check.ok ? 'state' : 'state down', check.ok ? 'Operational' : 'Down'));
      row.append(el('span', '', check.name), right);
      list.append(row);
    }
  }

  // The banner comes from real checks, not from whether the totals loaded.
  async function refreshHealth() {
    const time = 'Last checked at ' + new Date().toLocaleTimeString() + '. Rechecks every minute.';
    try {
      const res = await fetch('/health', { cache: 'no-store' });
      const health = await res.json();
      renderChecks(health.checks);
      const ok = health.status === 'ok';
      setStatus(ok, ok ? 'All systems operational' : 'Something is having problems', time);
    } catch {
      setStatus(false, 'Unable to reach the service', time);
    }
  }
  refreshHealth();
  setInterval(refreshHealth, 60 * 1000);

  function renderData(data) {
    setStat('created', data.created);
    setStat('torched', data.torched);
    setStat('received', data.received);
    setStat('users', data.users);
  }

  // Both wrapped in try/catch: localStorage throws in some private-browsing
  // modes rather than just being empty, and a failure here should degrade to
  // "always fetch", never break the page.
  function loadCache() {
    try {
      const parsed = JSON.parse(localStorage.getItem(CACHE_KEY));
      return typeof parsed.timestamp === 'number' && parsed.data ? parsed : null;
    } catch {
      return null;
    }
  }

  function saveCache(data) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ data, timestamp: Date.now() }));
    } catch {
      // Nothing cached this round; next load just fetches fresh instead.
    }
  }

  async function refresh() {
    try {
      const res = await fetch('/counters');
      if (!res.ok) {
        return;
      }
      const data = await res.json();
      renderData(data);
      saveCache(data);
    } catch {
      // Next tick retries; the banner comes from the health check.
    }
  }

  const cached = loadCache();
  if (cached) {
    renderData(cached.data);
    const remaining = Math.max(0, POLL_INTERVAL_MS - (Date.now() - cached.timestamp));
    setTimeout(() => {
      refresh();
      setInterval(refresh, POLL_INTERVAL_MS);
    }, remaining);
  } else {
    refresh();
    setInterval(refresh, POLL_INTERVAL_MS);
  }

  // A handful of embers drifting up from the bottom of the screen, spaced
  // out on a stagger so they don't all rise in lockstep.
  const embers = document.getElementById('embers');
  for (let i = 0; i < 14; i++) {
    const ember = document.createElement('div');
    ember.className = 'ember';
    ember.style.left = Math.random() * 100 + '%';
    ember.style.setProperty('--drift', (Math.random() * 80 - 40) + 'px');
    ember.style.animationDuration = 7 + Math.random() * 8 + 's';
    ember.style.animationDelay = Math.random() * 10 + 's';
    embers.appendChild(ember);
  }
</script>
</body>
</html>`;
}
