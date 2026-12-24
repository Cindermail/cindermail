// The web inbox page, served by inbox-api.ts. Self-contained like the other
// pages: inline styles and one nonce'd script, no external assets. The script
// deliberately avoids template literals so it can live in one here.
//
// Everything that came from an email or a user goes through esc() before it
// reaches the page, and email HTML only ever renders in a sandboxed frame.
import { LOGO_DATA_URI } from "../logo.ts";

export function renderInboxPage(nonce: string): string {
  return String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Cindermail Inbox</title>
<link id="logo" rel="icon" href="${LOGO_DATA_URI}">
<style>
  :root {
    color-scheme: dark;
    --text: #f4f1ee; --muted: #a9a29c; --dim: #8b847e; --accent: #f08030; --warn: #f0b25a; --bad: #ff8a80;
    --glass: rgba(255,255,255,.045); --line: rgba(255,255,255,.09); --hover: rgba(255,255,255,.05); --sel: rgba(240,128,48,.14); --solid: #17141a;
    --hot: linear-gradient(135deg, #ffa24d, #f38020 52%, #e8590c);
    --mono: ui-monospace, SFMono-Regular, Menlo, monospace;
    --ease: cubic-bezier(.16,1,.3,1);
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: #07060a; color: var(--text); font: 14px/1.5 Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
  body::before { content: ""; position: fixed; inset: 0; z-index: -1; background: radial-gradient(700px 500px at 8% -5%, rgba(240,128,48,.28), transparent 70%), radial-gradient(800px 600px at 100% 15%, rgba(150,60,200,.16), transparent 70%), radial-gradient(700px 600px at 45% 110%, rgba(240,80,40,.16), transparent 70%); }
  button, input { font: inherit; color: inherit; }
  button { cursor: pointer; background: none; border: 0; padding: 0; text-align: left; }
  :focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  ::-webkit-scrollbar { width: 10px; } ::-webkit-scrollbar-thumb { background: rgba(255,255,255,.12); border: 3px solid transparent; background-clip: padding-box; border-radius: 9px; }
  .mono { font-family: var(--mono); font-size: 12.5px; }
  .muted { color: var(--muted); }
  .dim { color: var(--dim); }
  .one { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .btn { border: 1px solid var(--line); border-radius: 10px; padding: 6px 12px; font-size: 13px; color: var(--text); background: rgba(255,255,255,.05); white-space: nowrap; transition: background .15s, border-color .15s; }
  .btn:hover { border-color: var(--accent); }
  .btn.on { background: var(--sel); border-color: rgba(240,128,48,.5); }
  .btn.danger { color: var(--bad); }
  .btn.danger:hover { border-color: #ff6b6b; }
  .primary, .newbtn { background: var(--hot); color: #180d04; font-weight: 650; border: 1px solid transparent; box-shadow: 0 8px 24px -10px rgba(243,128,32,.8), inset 0 0 0 1px rgba(255,255,255,.2); transition: transform .15s; }
  .primary:hover, .newbtn:hover { transform: translateY(-1px); }

  .app { position: relative; height: 100vh; height: 100dvh; min-height: 520px; display: flex; flex-direction: column; gap: 12px; padding: 12px; }
  .top, .col, .read, .cmd, .group, .box { background: linear-gradient(160deg, rgba(255,255,255,.07), var(--glass) 45%); border: 1px solid var(--line); border-radius: 18px; box-shadow: 0 12px 40px rgba(0,0,0,.35), inset 0 1px 0 rgba(255,255,255,.07); }
  .top { display: flex; align-items: center; gap: 16px; padding: 9px 14px; }
  .brand { display: flex; align-items: center; gap: 8px; font-weight: 650; font-size: 16px; white-space: nowrap; color: inherit; text-decoration: none; }
  .brand img { width: 40px; height: 40px; margin: -4px; }
  .search { flex: 1; max-width: 460px; background: rgba(0,0,0,.3); border: 1px solid var(--line); border-radius: 10px; padding: 8px 14px; outline: none; }
  .search:focus { border-color: var(--accent); }
  ::placeholder { color: var(--dim); opacity: 1; }
  .right { margin-left: auto; display: flex; align-items: center; gap: 12px; }

  .panes { flex: 1; min-height: 0; display: grid; grid-template-columns: 250px 360px minmax(0, 1fr); gap: 12px; }
  .col, .read { min-width: 0; min-height: 0; overflow-y: auto; }
  .boxes { padding: 12px 10px; }
  .label { padding: 16px 12px 6px; font-size: 12px; font-weight: 600; color: var(--dim); }
  .nav { display: block; width: 100%; padding: 9px 12px; border-radius: 10px; transition: background .15s; }
  .nav + .nav { margin-top: 2px; }
  .nav:hover { background: var(--hover); }
  .nav.on { background: var(--sel); }
  .nav .l1 { display: flex; justify-content: space-between; gap: 8px; font-weight: 550; }
  .nav .l1 .muted:not(:empty) { flex: none; min-width: 21px; height: 21px; padding: 0 6px; border-radius: 99px; background: rgba(240,128,48,.2); color: #ffb877; font-size: 12px; line-height: 21px; text-align: center; }
  .nav small { display: block; color: var(--dim); font-size: 12px; }
  .soon { color: var(--warn) !important; }
  .quota { padding: 14px 12px 4px; color: var(--dim); font-size: 12.5px; }
  .newbtn { display: block; width: 100%; padding: 9px; text-align: center; }

  .bar { position: sticky; top: 0; z-index: 1; display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 12px 12px 12px 18px; background: #17131a; border-bottom: 1px solid var(--line); border-radius: 18px 18px 0 0; }
  .bar b { font-size: 15px; font-weight: 650; }
  .actions { display: flex; gap: 6px; flex-wrap: wrap; padding: 10px 14px; border-bottom: 1px solid var(--line); }
  .list { padding-bottom: 8px; }
  .row { display: grid; grid-template-columns: 36px minmax(0, 1fr); gap: 12px; width: calc(100% - 16px); margin: 8px 8px 0; padding: 11px 12px; border-radius: 12px; position: relative; transition: background .15s; }
  .row + .row { margin-top: 2px; }
  .row:hover { background: var(--hover); }
  .row.on { background: var(--sel); }
  .row .l1 { display: flex; justify-content: space-between; gap: 8px; }
  .row .l1 .dim { flex: none; font-size: 12px; }
  .row .subj { color: #d3cdc8; }
  .row.unread .subj { font-weight: 650; color: #fff; }
  .row.unread .ava::after { content: ""; position: absolute; right: -1px; top: -1px; width: 10px; height: 10px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 0 3px #17131a; }
  .row .meta { font-size: 12px; color: var(--dim); display: flex; flex-wrap: wrap; gap: 2px 10px; }
  .row .snip { font-size: 13px; }
  .ava { position: relative; flex: none; width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; background: rgba(240,128,48,.16); border: 1px solid rgba(240,128,48,.35); color: #ffb877; font-weight: 650; text-transform: uppercase; }

  .read { padding: 18px 24px 30px; }
  .tools { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 22px; }
  .tools .spacer { flex: 1; }
  h1 { margin: 0 0 12px; font-size: 24px; line-height: 1.25; font-weight: 650; letter-spacing: -.02em; overflow-wrap: anywhere; }
  dl { display: grid; grid-template-columns: 44px 1fr; gap: 4px 12px; margin: 0 0 18px; font-size: 13px; }
  dt { color: var(--dim); }
  dd { margin: 0; overflow-wrap: anywhere; }
  .notice { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 10px 10px 10px 14px; margin-bottom: 12px; border: 1px solid var(--line); border-radius: 12px; background: rgba(255,255,255,.03); color: var(--muted); font-size: 13px; }
  .raw { white-space: pre-wrap; overflow-wrap: anywhere; font: 12.5px/1.65 var(--mono); background: rgba(0,0,0,.35); border: 1px solid var(--line); border-radius: 12px; padding: 18px; margin: 0; }
  .frame { width: 100%; border: 0; border-radius: 12px; background: #fff; min-height: 160px; }
  .files { margin-top: 14px; display: flex; gap: 8px; flex-wrap: wrap; }
  .file { border: 1px solid var(--line); border-radius: 10px; padding: 8px 12px; font-size: 13px; color: var(--text); text-decoration: none; background: rgba(255,255,255,.05); overflow-wrap: anywhere; }
  .file:hover { border-color: var(--accent); }

  .empty { padding: 64px 24px; text-align: center; color: var(--muted); }
  .read .empty { min-height: 70%; display: grid; place-content: center; justify-items: center; gap: 10px; }
  .read .empty img { width: 84px; height: 84px; opacity: .55; }
  .center { flex: 1; display: grid; place-items: center; padding: 20px; }
  .box { width: min(440px, 100%); text-align: center; padding: 36px 32px; animation: rise .6s var(--ease) backwards; }
  .box img { width: 72px; height: 72px; margin: -8px 0 0; }
  .box h1 { margin: 8px 0 8px; }
  .box p { color: var(--muted); margin: 0 0 22px; text-wrap: pretty; }
  .primary { display: block; width: 100%; text-align: center; padding: 12px; border-radius: 12px; font-size: 15px; text-decoration: none; }
  .gate .box { width: min(760px, 100%); background: none; border: 0; box-shadow: none; padding: 0; animation: none; }
  .gate .box img { width: 96px; height: 96px; margin: 0; }
  .gate h1 { margin: 0; padding: 0 .06em .1em; font-size: clamp(40px, 9vw, 84px); line-height: 1.05; font-weight: 800; letter-spacing: -.045em; background: linear-gradient(180deg, #fff, #ffe9d2 48%, #f38020 135%); -webkit-background-clip: text; background-clip: text; color: transparent; animation: pop .8s var(--ease) backwards; }
  .gate .box p { max-width: 36ch; margin: 4px auto 28px; font-size: 17px; color: #c4c4cb; }
  .gate .box p.dim { margin: 18px auto 0; font-size: 13px; color: var(--muted); }
  .gate .primary { display: inline-block; width: auto; padding: 14px 26px; }
  .gate p, .gate .primary { animation: rise .8s var(--ease) .35s backwards; }
  @keyframes pop { from { opacity: 0; transform: scale(.92); filter: blur(12px); } }
  @keyframes rise { from { opacity: 0; transform: translateY(14px); } }
  .back { display: none; }

  .cmdwrap { position: relative; z-index: 3; }
  .cmd { display: flex; gap: 12px; align-items: center; padding: 7px; border-radius: 14px; }
  .cmd input { flex: 1; min-width: 0; background: rgba(0,0,0,.3); border: 1px solid var(--line); border-radius: 9px; padding: 8px 12px; outline: none; font-family: var(--mono); font-size: 13px; }
  .cmd input:focus { border-color: var(--accent); }
  .said { font-size: 13px; color: var(--muted); max-width: 45%; }
  .said:empty { display: none; }
  .cmd .said { padding-right: 8px; }
  .said.bad { color: var(--bad); }
  .box .said, .settings .said { display: block; max-width: none; margin-top: 14px; }
  .box .said:empty, .settings .said:empty { display: none; }
  .suggest { position: absolute; left: 0; right: 0; bottom: 100%; margin-bottom: 8px; max-width: 640px; max-height: 300px; overflow-y: auto; padding: 6px; background: var(--solid); border: 1px solid var(--line); border-radius: 14px; box-shadow: 0 20px 60px rgba(0,0,0,.6); }
  .suggest:empty { display: none; }
  .sug { display: flex; gap: 12px; width: 100%; padding: 8px 10px; border-radius: 9px; align-items: baseline; }
  .sug.on, .sug:hover { background: var(--sel); }
  .sug code { font-family: var(--mono); font-size: 13px; white-space: nowrap; }
  .sug span { color: var(--muted); font-size: 12.5px; }
  .usage { padding: 8px 10px; font-family: var(--mono); font-size: 13px; color: var(--dim); }
  .usage b { color: var(--accent); font-weight: 600; }
  .usage div { font-family: Inter, system-ui, sans-serif; font-size: 12.5px; color: var(--muted); margin-top: 2px; }

  .veil { position: fixed; inset: 0; z-index: 10; background: rgba(5,4,8,.65); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); display: grid; place-items: center; padding: 16px; }
  .modal { width: min(420px, 100%); background: var(--solid); border: 1px solid var(--line); border-radius: 18px; padding: 24px; display: grid; gap: 14px; box-shadow: 0 30px 80px rgba(0,0,0,.6); }
  .modal h2 { margin: 0; font-size: 18px; font-weight: 650; }
  .modal p { margin: 0; color: var(--muted); overflow-wrap: anywhere; }
  .modal label { display: grid; gap: 6px; font-size: 13px; color: var(--muted); overflow-wrap: anywhere; }
  .modal input, .set select { font: inherit; font-size: 14px; color: var(--text); background: rgba(255,255,255,.06); border: 1px solid var(--line); border-radius: 10px; padding: 8px 12px; }
  .set option { background: var(--solid); }
  .modal .end { display: flex; justify-content: flex-end; gap: 8px; margin-top: 6px; }
  .modal .end .btn { padding: 8px 16px; }

  .settings { flex: 1; min-height: 0; overflow-y: auto; padding: 28px 4px 48px; }
  .settings > div { max-width: 680px; margin: 0 auto; }
  .profile { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
  .profile .who2 { flex: 1; min-width: 0; }
  .profile h1 { margin: 0; }
  .profile p { margin: 0; color: var(--muted); font-size: 13px; }
  .pfp { flex: none; width: 56px; height: 56px; border-radius: 50%; object-fit: cover; display: grid; place-items: center; background: rgba(240,128,48,.18); border: 1px solid rgba(240,128,48,.4); font-size: 22px; font-weight: 600; text-transform: uppercase; }
  .pfp.small, .box .pfp.small { width: 32px; height: 32px; margin: 0; font-size: 13px; }
  .asme { display: flex; align-items: center; justify-content: center; gap: 10px; margin-bottom: 16px; font-size: 13px; color: var(--muted); }
  .settings h2 { margin: 30px 0 10px; font-size: 15px; font-weight: 650; }
  .set { display: flex; justify-content: space-between; align-items: center; gap: 20px; padding: 16px 20px; }
  .set + .set { border-top: 1px solid var(--line); }
  .set b { font-weight: 600; }
  .set p { margin: 1px 0 0; color: var(--muted); font-size: 13px; }
  .set .grow { flex: 1; min-width: 0; }
  .toggle { flex: none; width: 46px; height: 27px; border-radius: 99px; background: rgba(255,255,255,.1); border: 1px solid var(--line); position: relative; }
  .toggle::after { content: ""; position: absolute; top: 3px; left: 3px; width: 19px; height: 19px; border-radius: 50%; background: #cfcac5; transition: transform .2s var(--ease); }
  .toggle[aria-checked="true"] { background: linear-gradient(135deg, #ffa24d, #e8590c); border-color: transparent; }
  .toggle[aria-checked="true"]::after { transform: translateX(19px); background: #fff; }
  .meter { height: 6px; background: rgba(240,128,48,.16); border-radius: 4px; margin-top: 10px; overflow: hidden; }
  .meter i { display: block; height: 100%; background: linear-gradient(90deg, #f38020, #ffb877); border-radius: 4px; }

  @media (max-width: 1100px) { .panes { grid-template-columns: 220px 300px minmax(0, 1fr); } }
  @media (max-width: 900px) {
    .app { gap: 8px; padding: 8px; }
    .panes { grid-template-columns: minmax(0, 1fr); }
    .panes[data-pane="list"] .boxes, .panes[data-pane="list"] .read { display: none; }
    .panes[data-pane="read"] .boxes, .panes[data-pane="read"] .list { display: none; }
    .panes[data-pane="boxes"] .list, .panes[data-pane="boxes"] .read { display: none; }
    .back { display: inline-block; }
    .top { gap: 10px; }
    .search { min-width: 0; }
    .top:has(.search) .brand span, .right .muted { display: none; }
    .read { padding: 14px 14px 24px; }
    .btn { padding: 8px 12px; }
    .search, .cmd input, .modal input, .set select { font-size: 16px; }
    .set { padding: 14px 16px; gap: 14px; }
  }
  @media (max-width: 420px) { .top .pfp { display: none; } }
  @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }
</style>
</head>
<body>
<div id="app"></div>
<script nonce="${nonce}">
(function () {
  var S = { data: null, screen: "loading", box: null, msg: null, open: null, q: "", unreadOnly: false, raw: false, images: false, pane: "list", dialog: null, said: "", bad: false, copied: "", view: "mail" };
  var app = document.getElementById("app");
  var LOGO = document.getElementById("logo").getAttribute("href");

  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function api(path, body) {
    return fetch("/inbox/api/" + path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" })
      .then(function (r) {
        if (r.status === 401) { S.screen = "signin"; S.data = null; render(); throw new Error("signed out"); }
        if (!r.ok) throw new Error("request failed (" + r.status + ")");
        return r.json();
      });
  }
  function say(text, bad) { S.said = text; S.bad = !!bad; }
  function oops(err) { if (err.message !== "signed out") { say("Something went wrong: " + err.message + ". Nothing was changed.", true); render(); } }

  var lastState = "";
  function load(quiet) {
    return api("state").then(function (data) {
      var text = JSON.stringify(data);
      if (quiet && text === lastState) return;
      lastState = text;
      S.data = data;
      S.screen = !data.allowed ? "notier" : !data.settings.enabled ? "off" : data.addresses.length === 0 ? "empty" : "inbox";
      render();
    }).catch(function (err) {
      if (err.message === "signed out" || quiet) return;
      S.screen = "error"; render();
    });
  }
  function act(body) {
    return api("action", body).then(function (r) { say(r.message, !r.ok); return load().then(function () { render(); return r; }); }).catch(oops);
  }

  function addr(a) { return S.data.addresses.filter(function (x) { return x.address === a; })[0]; }
  function label(a) { return (a && a.note) || "No label"; }
  function sorted() { return S.data.addresses.slice().sort(function (a, b) { return !a.note - !b.note; }); }
  function matchesAddress(a) { return ((a.note || "") + " " + a.address + " #" + a.id).toLowerCase().indexOf(S.q.trim().toLowerCase()) !== -1; }
  function listed() { var hits = S.q.trim() ? sorted().filter(matchesAddress) : []; return hits.length ? hits : sorted(); }
  function visible() {
    var q = S.q.trim().toLowerCase();
    return S.data.messages.filter(function (m) {
      if (!q && S.box && m.address !== S.box) return false;
      if (S.unreadOnly && !m.unread && m.id !== S.msg) return false;
      var a = addr(m.address) || {};
      return !q || (m.subject + " " + m.from + " " + m.snippet + " " + m.address + " " + (a.note || "")).toLowerCase().indexOf(q) !== -1;
    });
  }
  function unread(address) { return S.data.messages.filter(function (m) { return m.unread && (!address || m.address === address); }).length; }
  function days(ts) { return Math.max(0, Math.ceil((ts - Date.now() / 1000) / 86400)); }
  function plural(n, word) { return n + " " + word + (n === 1 ? "" : "s"); }
  function expiry(a) { return a.permanent ? "permanent" : "expires in " + plural(days(a.expiresAt), "day"); }
  function when(ts) {
    var d = new Date(ts * 1000);
    return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : d.toLocaleDateString([], { month: "short", day: "numeric" });
  }
  function size(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB"; }
  function btn(text, attrs, cls) { return '<button type="button" class="btn ' + (cls || "") + '" ' + attrs + ">" + esc(text) + "</button>"; }

  function topbar() {
    var search = S.screen === "inbox" && S.view === "mail" ? '<input class="search" placeholder="Search notes, addresses or mail  ( / )" value="' + esc(S.q) + '">' : "";
    var right = S.data && S.data.settings ? btn(S.view === "settings" ? "← Back to mail" : "Settings", "data-view") + (S.view === "mail" ? pfp("small") : "") : "";
    return '<div class="top"><a class="brand" href="https://cindermail.xyz" target="_blank" rel="noopener"><img src="' + LOGO + '" alt=""><span>Cindermail Inbox</span></a>' + search + '<div class="right">' + right + "</div></div>";
  }

  function setting(title, text, control, extra) {
    return '<div class="set"><div class="grow"><b>' + title + "</b><p>" + text + "</p>" + (extra || "") + "</div>" + (control || "") + "</div>";
  }
  function toggle(on, name, attrs) { return '<button type="button" class="toggle" role="switch" aria-checked="' + !!on + '" aria-label="' + name + '" ' + attrs + "></button>"; }
  function pfp(cls) {
    return S.data.avatar ? '<img class="pfp ' + cls + '" src="' + esc(S.data.avatar) + '" alt="" referrerpolicy="no-referrer">' : '<span class="pfp ' + cls + '">' + esc(String(S.data.name).charAt(0)) + "</span>";
  }
  function group(title, rows) { return "<h2>" + title + '</h2><div class="group">' + rows + "</div>"; }

  function settings() {
    var s = S.data.settings, u = S.data.usage;
    var keep = '<select data-keep aria-label="Keep each email for">' + [1, 3, 7, 14, 30].map(function (n) { return '<option value="' + n + '"' + (n === s.days ? " selected" : "") + ">" + plural(n, "day") + "</option>"; }).join("") + "</select>";
    var used = u.bytes ? Math.max(1, Math.round(u.bytes / u.max * 100)) : 0;
    return '<div class="settings"><div>' +
      '<div class="profile">' + pfp("") + '<div class="who2"><h1>' + esc(S.data.name) + "</h1><p>Signed in with Discord</p></div>" + btn("Sign out", "data-logout") + btn("Sign out everywhere", 'data-logout="all"') + "</div>" +
      '<span class="said ' + (S.bad ? "bad" : "") + '" role="status">' + esc(S.said) + "</span>" +
      group("Inbox",
        setting("Keep mail here", "Off deletes everything stored.", toggle(s.enabled, "Keep mail here", "data-inbox")) +
        setting("Keep each email for", "Shortening removes older mail.", keep) +
        setting("Storage", plural(u.count, "email") + " · " + (u.bytes ? size(u.bytes) : "0 KB") + " of " + Math.round(u.max / 1048576) + " MB", "", '<div class="meter"><i style="width:' + used + '%"></i></div>')) +
      group("Discord",
        setting("Expiry reminders", "A DM about a day before an address expires.", toggle(s.remind, "Expiry reminders", 'data-toggle="remind"')) +
        (s.webviewAvailable ? setting("Webview links", "A View full email link in each DM.", toggle(s.webview, "Webview links", 'data-toggle="webview"')) : "")) +
      group("Delete",
        setting("All stored mail", "Your addresses stay.", btn("Delete mail", 'data-dialog="clearMail"', "danger")) +
        setting("All addresses", S.data.addresses.length + " of " + S.data.quota + " in use. Their mail goes too.", btn("Torch all", 'data-dialog="torchAll"', "danger"))) +
      "</div></div>";
  }

  function boxes() {
    return '<div class="col boxes">' + btn("+ New address", 'data-dialog="new"', "newbtn") + '<div class="label">Mail</div>' +
      '<button class="nav ' + (!S.box ? "on" : "") + '" data-box=""><div class="l1"><span>All mail</span><span class="muted">' + (unread() || "") + "</span></div></button>" +
      '<div class="label">Addresses</div>' + listed().map(function (a) {
        return '<button class="nav ' + (S.box === a.address ? "on" : "") + '" data-box="' + esc(a.address) + '"><div class="l1"><span class="one">' + esc(label(a)) + '</span><span class="muted">' + (unread(a.address) || "") + "</span></div>" +
          '<small class="mono one">' + esc(a.address) + '</small><small class="' + (!a.permanent && days(a.expiresAt) <= 1 ? "soon" : "") + '">#' + esc(a.id) + " · " + expiry(a) + "</small></button>";
      }).join("") +
      '<div class="quota">' + S.data.addresses.length + " of " + S.data.quota + " addresses in use.</div></div>";
  }

  function initial(from) { return '<span class="ava" aria-hidden="true">' + esc((String(from).match(/[a-z0-9]/i) || ["?"])[0]) + "</span>"; }

  function list(items) {
    var a = !S.q && S.box && addr(S.box);
    var rows = items.map(function (m) {
      var left = days(m.expiresAt);
      return '<button class="row ' + (m.id === S.msg ? "on " : "") + (m.unread ? "unread" : "") + '" data-msg="' + esc(m.id) + '">' + initial(m.from) + '<div class="grow"><div class="l1"><span class="subj one">' + esc(m.subject) + '</span><span class="dim">' + when(m.receivedAt) + "</span></div>" +
        '<div class="muted one">' + esc(m.from) + '</div><div class="dim one snip">' + esc(m.snippet) + '</div><div class="meta"><span>' + esc(label(addr(m.address))) + "</span>" +
        (m.files ? "<span>" + plural(m.files, "attachment") + "</span>" : "") + (left <= 2 && S.data.settings.days > 2 ? '<span class="soon">deleted in ' + plural(left, "day") + "</span>" : "") + "</div></div></button>";
    }).join("");
    var none = S.q ? "Nothing matches that search." : S.unreadOnly ? "No unread mail." : "No mail yet. New mail appears here.";
    return '<div class="col list"><div class="bar"><span>' + btn("☰", 'data-pane="boxes"', "back") + " <b>" + esc(S.q ? "Search results" : a ? label(a) : "All mail") + '</b> <span class="dim">' + items.length + "</span></span>" +
      btn("Unread only", "data-unread", S.unreadOnly ? "on" : "") + "</div>" +
      (a ? '<div class="actions">' + btn(S.copied === a.address ? "Copied" : "Copy", 'data-copy="' + esc(a.address) + '"') + btn("Note", 'data-dialog="note"') + btn("Extend", 'data-dialog="extend"') + btn("Torch", 'data-dialog="torch"', "danger") + "</div>" : "") +
      (rows || '<div class="empty">' + none + "</div>") + "</div>";
  }

  function reader() {
    var m = S.open;
    if (!m || m.id !== S.msg) return '<div class="read">' + btn("← Back", 'data-pane="list"', "back") + '<div class="empty">' + (S.msg ? "Opening…" : '<img src="' + LOGO + '" alt="">Select an email to read it.') + "</div></div>";
    var a = addr(m.address) || {};
    var remote = !!m.html && /(src|background)\s*=\s*["']?\s*https?:|url\(\s*["']?https?:/i.test(m.html);
    var files = m.attachments.map(function (f, i) {
      return '<a class="file" href="/inbox/api/messages/' + esc(m.id) + "/files/" + i + '" download>' + esc(f.filename) + " · " + size(f.size) + " · Download</a>";
    }).join("");
    return '<div class="read"><div class="tools">' + btn("← Back", 'data-pane="list"', "back") +
      (m.html ? btn("Formatted", 'data-raw="0"', !S.raw ? "on" : "") + btn("Plain text", 'data-raw="1"', S.raw ? "on" : "") : "") +
      '<span class="spacer"></span>' + btn(S.copied === m.address ? "Copied" : "Copy address", 'data-copy="' + esc(m.address) + '"') + btn("Delete", 'data-delete="' + esc(m.id) + '"', "danger") + "</div>" +
      "<h1>" + esc(m.subject) + "</h1><dl><dt>From</dt><dd>" + esc(m.from) + '</dd><dt>To</dt><dd><span class="mono">' + esc(m.address) + '</span> <span class="dim">· ' + esc(label(a)) + " · #" + esc(a.id) + "</span></dd>" +
      "<dt>Date</dt><dd>" + esc(new Date(m.receivedAt * 1000).toLocaleString()) + ' <span class="dim">· deleted in ' + plural(days(m.expiresAt), "day") + "</span></dd></dl>" +
      (remote && !S.raw && !S.images ? '<div class="notice"><span>Remote images are blocked, so the sender can’t tell you opened this.</span>' + btn("Load images", "data-images") + "</div>" : "") +
      (m.html && !S.raw ? '<iframe class="frame" data-for="' + esc(m.id) + (S.images ? " images" : "") + '" title="Email body" sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer"></iframe>' : '<pre class="raw">' + esc(m.text || "(no readable content)") + "</pre>") +
      (files ? '<div class="files">' + files + "</div>" : "") + "</div>";
  }

  // No scripts run in here (sandbox), remote content is blocked by the
  // frame's own policy until asked for, and meta tags that could redirect the
  // frame are removed.
  function fillFrame() {
    var frame = app.querySelector("iframe.frame");
    if (!frame || !S.open || frame.__filled) return;
    frame.__filled = true;
    var policy = "default-src 'none'; style-src 'unsafe-inline'; img-src data:" + (S.images ? " https:" : "");
    frame.addEventListener("load", function () {
      try {
        var doc = frame.contentDocument;
        doc.querySelectorAll("a[href]").forEach(function (a) { a.setAttribute("rel", "noopener noreferrer"); });
        frame.style.height = Math.min(Math.max(doc.documentElement.scrollHeight, 160), 20000) + "px";
      } catch (e) { frame.style.height = "70vh"; }
    });
    frame.srcdoc = '<!doctype html><meta http-equiv="Content-Security-Policy" content="' + policy + '"><meta name="referrer" content="no-referrer"><base target="_blank">' +
      S.open.html.replace(/<meta[^>]*http-equiv[^>]*>/gi, "").replace(/<base[^>]*>/gi, "");
  }

  function dialog() {
    if (!S.dialog) return "";
    var a = S.box && addr(S.box);
    var daysField = function (v) { return '<label>Expiry in days (0 = permanent)<input name="days" type="number" min="0" max="3650" value="' + v + '"></label>'; };
    var D = {
      "new": ["New address", '<label>Note<input name="note" maxlength="80" placeholder="What is it for?"></label>' + daysField(0), "Create"],
      note: ["Note", "<label>Label for " + esc(a && a.address) + '<input name="note" maxlength="80" value="' + esc(a && a.note) + '"></label>', "Save"],
      extend: ["Change expiry", daysField(10), "Save"],
      torch: ["Torch this address?", '<p><span class="mono">' + esc(a && a.address) + "</span> and all of its stored mail and attachments are deleted. This can’t be undone.</p>", "Torch"],
      torchAll: ["Torch every address?", "<p>All " + S.data.addresses.length + " addresses, with all stored mail and attachments, are deleted. This can’t be undone.</p>", "Torch all"],
      clearMail: ["Delete all stored mail?", "<p>Every email and attachment in this inbox is deleted. Your addresses stay, and the copies in Discord are not affected.</p>", "Delete all"],
      off: ["Turn the inbox off?", "<p>All stored mail and attachments are deleted. Your addresses and chat delivery stay as they are.</p>", "Turn off"]
    };
    var d = D[S.dialog];
    return '<div class="veil"><form class="modal"><h2>' + d[0] + "</h2>" + d[1] + '<div class="end">' + btn("Cancel", "data-cancel") + '<button class="btn on">' + d[2] + "</button></div></form></div>";
  }

  function card(title, text, extra, cls) {
    return '<div class="center ' + (cls || "") + '"><div class="box"><img src="' + LOGO + '" alt=""><h1>' + title + "</h1><p>" + text + "</p>" + (extra || "") + "</div></div>";
  }

  function render() {
    var said = '<span class="said ' + (S.bad ? "bad" : "") + '" role="status">' + esc(S.said) + "</span>";
    var body;
    if (S.view === "settings" && S.data && S.data.settings) body = topbar() + settings() + dialog();
    else if (S.screen === "loading") body = card("Cindermail Inbox", "Loading…");
    else if (S.screen === "error") body = card("Couldn’t load your inbox", "Check your connection and try again.", '<button class="primary" data-retry>Try again</button>');
    else if (S.screen === "signin") body = card("Cindermail Inbox", location.search.indexOf("error=signin") !== -1 ? "Sign-in didn’t complete. Try again." : "Read the mail sent to your disposable addresses.", '<a class="primary" href="/inbox/login">Sign in with Discord</a><p class="dim">We only see your Discord ID, username and picture.</p>', "gate");
    else if (S.screen === "notier") body = topbar() + card("Not on your plan", "The web inbox is part of the Pro and SaveMoney plans. Your mail still arrives in Discord as usual.", '<div class="asme">' + pfp("small") + "<span>Signed in as <b>" + esc(S.data.name) + "</b></span></div>" + btn("Sign out", "data-logout"));
    else if (S.screen === "off") body = topbar() + card("Your inbox is off", "Turn it on to keep new mail here, for 7 days by default and up to 30. Mail that arrived before now isn’t stored. Chat delivery doesn’t change.", '<button class="primary" data-turnon>Turn on inbox</button>' + said);
    else if (S.screen === "empty") body = topbar() + card("No addresses yet", "Create one here or with /new in Discord. What it receives shows up here and in your DMs.", '<button class="primary" data-dialog="new">+ New address</button>' + said) + dialog();
    else {
      if (S.box && !addr(S.box)) S.box = null;
      var items = visible();
      body = topbar() + '<div class="panes" data-pane="' + S.pane + '">' + boxes() + list(items) + reader() + "</div>" +
        '<div class="cmdwrap"><div class="suggest"></div><form class="cmd"><input name="line" placeholder="Type / for commands" autocomplete="off" spellcheck="false">' + said + "</form></div>" + dialog();
    }
    var fresh = document.createElement("div");
    fresh.innerHTML = body;
    if (!app.firstElementChild) app.innerHTML = '<div class="app"></div>';
    patch(app.firstElementChild, fresh);
    var search = app.querySelector(".search");
    if (search && search.value !== S.q) search.value = S.q;
    fillFrame();
  }

  // Only the parts that changed are replaced. Rebuilding everything reloaded
  // the open email's frame on every keystroke, which flashed. What a part was
  // built from is compared, not the live element, which the page itself alters.
  function source(node) {
    var html = node.outerHTML;
    return node.classList.contains("top") ? html.replace(/ value="[^"]*"/, "") : html;
  }
  function remember(node) {
    node.__src = source(node);
    if (node.classList.contains("panes")) Array.prototype.forEach.call(node.children, remember);
    return node;
  }
  function patch(parent, fresh) {
    var old = Array.prototype.slice.call(parent.children), next = Array.prototype.slice.call(fresh.children);
    var sameShape = old.length === next.length && old.every(function (o, i) { return o.tagName === next[i].tagName && o.classList[0] === next[i].classList[0]; });
    if (!sameShape) {
      parent.textContent = "";
      next.forEach(function (node) { parent.appendChild(remember(node)); });
      return;
    }
    next.forEach(function (node, i) {
      var current = old[i];
      if (node.classList.contains("panes")) {
        current.setAttribute("data-pane", node.getAttribute("data-pane"));
        patch(current, node);
      } else if (current.__src !== source(node)) {
        var scrolled = current.scrollTop;
        parent.replaceChild(remember(node), current);
        node.scrollTop = scrolled;
      }
    });
  }

  function openMessage(id) {
    S.msg = id; S.pane = "read"; S.raw = false; S.images = false; S.open = null; render();
    api("messages/" + id).then(function (m) {
      if (S.msg !== id) return;
      S.open = m;
      S.data.messages.forEach(function (x) { if (x.id === id) x.unread = false; });
      render();
    }).catch(function (err) { S.msg = null; oops(err); load(); });
  }

  function find(key) { return S.data.addresses.filter(function (a) { return a.id === key || a.address === (key || "").toLowerCase(); })[0]; }
  // Parameter hints, like Discord's own command picker.
  var COMMANDS = [
    { name: "/new", params: [["days", "Days until it expires. Leave out for permanent."], ["note", "What it is for."]], help: "Create an address" },
    { name: "/list", params: [], help: "Show all addresses" },
    { name: "/note", params: [["address", "An address or its short id."], ["text", "The label. Leave out to clear it."]], help: "Label an address" },
    { name: "/extend", params: [["address", "An address or its short id."], ["days", "0 for permanent. Leave out for 10."]], help: "Change when one expires" },
    { name: "/torch", params: [["address", "An address, its short id, or all."]], help: "Delete an address and its mail" },
    { name: "/remind", params: [["on|off", "DM before an address expires."]], help: "Expiry reminders" },
    { name: "/webview", params: [["on|off", "View full email links in DMs."]], help: "Webview links" }
  ];
  var picks = [], pick = 0;

  function usage(c, current) {
    return c.name + c.params.map(function (p, i) { return i === current ? " <b>[" + p[0] + "]</b>" : " [" + p[0] + "]"; }).join("");
  }

  function suggest() {
    var input = app.querySelector(".cmd input"), box = app.querySelector(".suggest");
    if (!input || !box) return;
    var value = input.value, head = "";
    picks = [];
    if (value.charAt(0) === "/") {
      var parts = value.split(/\s+/), name = parts[0], current = parts.length - 2;
      var command = COMMANDS.filter(function (c) { return c.name === name; })[0];
      if (parts.length === 1) {
        picks = COMMANDS.filter(function (c) { return c.name.indexOf(name) === 0; }).map(function (c) { return { fill: c.name + (c.params.length ? " " : ""), left: usage(c, -1), right: c.help }; });
      } else if (command) {
        // The last parameter takes the rest of the line (a note can have spaces).
        var at = Math.min(current, command.params.length - 1), param = command.params[at], typed = parts[parts.length - 1].toLowerCase();
        head = '<div class="usage">' + usage(command, at) + (param ? "<div>" + esc(param[1]) + "</div>" : "") + "</div>";
        var done = parts.slice(0, -1).join(" ") + " ";
        if (param && param[0] === "address" && current === 0) {
          picks = sorted().filter(function (a) { return ((a.note || "") + " " + a.address + " " + a.id).toLowerCase().indexOf(typed) !== -1 && a.id !== typed; })
            .map(function (a) { return { fill: done + a.id + (command.params.length > 1 ? " " : ""), left: "#" + esc(a.id) + "  " + esc(label(a)), right: a.address }; });
          if (name === "/torch" && "all".indexOf(typed) === 0 && typed !== "all") picks.push({ fill: done + "all", left: "all", right: "Every address. Asks to confirm." });
        } else if (param && param[0] === "on|off" && current === 0) {
          picks = ["on", "off"].filter(function (v) { return v.indexOf(typed) === 0 && v !== typed; }).map(function (v) { return { fill: done + v, left: v, right: "" }; });
        }
      }
    }
    pick = Math.min(pick, Math.max(picks.length - 1, 0));
    box.innerHTML = head + picks.map(function (p, i) { return '<button type="button" class="sug ' + (i === pick ? "on" : "") + '" data-pick="' + i + '"><code>' + p.left + "</code><span>" + esc(p.right) + "</span></button>"; }).join("");
    var on = box.querySelector(".sug.on");
    if (on) on.scrollIntoView({ block: "nearest" });
  }

  function accept(i) {
    var input = app.querySelector(".cmd input");
    input.value = picks[i].fill;
    pick = 0;
    input.focus();
    suggest();
  }

  // The bot's own command syntax.
  function run(line) {
    var parts = line.trim().split(/\s+/), cmd = parts.shift();
    if (cmd === "/new") { var d = /^\d+$/.test(parts[0] || "") ? Number(parts.shift()) : 0; return act({ type: "new", days: d, note: parts.join(" ") }); }
    if (cmd === "/list") { S.box = null; S.q = ""; say(S.data.addresses.length + "/" + S.data.quota + " active addresses."); return render(); }
    if (cmd === "/remind" || cmd === "/webview") {
      if (parts[0] !== "on" && parts[0] !== "off") { say("Usage: " + cmd + " on|off", true); return render(); }
      return act({ type: cmd.slice(1), value: parts[0] === "on" });
    }
    if (["/note", "/extend", "/torch"].indexOf(cmd) === -1) { say("Type / to see the commands.", true); return render(); }
    if (cmd === "/torch" && parts[0] === "all") { S.dialog = "torchAll"; return render(); }
    var a = find(parts[0]);
    if (!a) { say("Not found or not yours.", true); return render(); }
    if (cmd === "/note") return act({ type: "note", address: a.address, note: parts.slice(1).join(" ") });
    if (cmd === "/extend") return act({ type: "extend", address: a.address, days: parts[1] === undefined ? 10 : /^\d+$/.test(parts[1]) ? Number(parts[1]) : -1 });
    return act({ type: "torch", address: a.address });
  }

  app.addEventListener("click", function (e) {
    var t = e.target.closest("[data-box],[data-msg],button[data-pane],[data-unread],[data-raw],[data-copy],[data-view],[data-pick],[data-dialog],[data-toggle],[data-cancel],[data-delete],[data-images],[data-logout],[data-inbox],[data-turnon],[data-retry]");
    if (!t) { if (!e.target.closest(".cmdwrap")) { var box = app.querySelector(".suggest"); if (box) box.innerHTML = ""; } return; }
    var d = t.dataset;
    if ("pick" in d) return accept(Number(d.pick));
    if ("view" in d) { S.view = S.view === "settings" ? "mail" : "settings"; say(""); return render(); }
    if ("msg" in d) return openMessage(d.msg);
    if ("retry" in d) { S.screen = "loading"; render(); return load(); }
    if ("turnon" in d) return act({ type: "inbox", value: true, days: S.data.settings.days });
    if ("logout" in d) return api("logout", { everywhere: d.logout === "all" }).then(function () { S.data = null; S.view = "mail"; S.screen = "signin"; render(); }).catch(oops);
    if ("delete" in d) { S.msg = null; S.open = null; S.pane = "list"; return act({ type: "delete", id: d["delete"] }); }
    if ("toggle" in d) return act({ type: d.toggle, value: !S.data.settings[d.toggle] });
    if ("inbox" in d) { if (!S.data.settings.enabled) return act({ type: "inbox", value: true, days: S.data.settings.days }); S.dialog = "off"; }
    else if ("dialog" in d) S.dialog = d.dialog;
    else if ("cancel" in d) S.dialog = null;
    else if ("box" in d) { S.box = d.box || null; S.q = ""; S.pane = "list"; }
    else if ("pane" in d) S.pane = d.pane;
    else if ("unread" in d) S.unreadOnly = !S.unreadOnly;
    else if ("raw" in d) S.raw = d.raw === "1";
    else if ("images" in d) S.images = true;
    else if ("copy" in d) { if (navigator.clipboard) navigator.clipboard.writeText(d.copy).catch(function () {}); S.copied = d.copy; setTimeout(function () { S.copied = ""; render(); }, 1500); }
    render();
  });
  app.addEventListener("change", function (e) { if (e.target.matches("[data-keep]")) act({ type: "inbox", value: S.data.settings.enabled, days: Number(e.target.value) }); });
  app.addEventListener("submit", function (e) {
    e.preventDefault();
    var form = new FormData(e.target);
    if (e.target.classList.contains("cmd")) { var line = String(form.get("line")); if (line.trim()) run(line); return; }
    var kind = S.dialog, address = S.box, raw = String(form.get("days") || ""), n = /^\d+$/.test(raw) ? Number(raw) : -1, note = String(form.get("note") || "");
    S.dialog = null; render();
    if (kind === "off") return act({ type: "inbox", value: false, days: S.data.settings.days });
    if (kind === "new") return act({ type: "new", days: n, note: note });
    if (kind === "torchAll") return act({ type: "torchAll" });
    if (kind === "clearMail") { S.msg = null; S.open = null; return act({ type: "clearMail" }); }
    act({ type: kind, address: address, note: note, days: n });
  });
  app.addEventListener("input", function (e) {
    if (e.target.classList.contains("search")) { S.q = e.target.value; render(); }
    else if (e.target.closest(".cmd")) { pick = 0; suggest(); }
  });
  app.addEventListener("focusin", function (e) { if (e.target.closest(".cmd")) suggest(); });
  // Arrows choose a suggestion, Tab or Enter takes it, Escape closes the list.
  app.addEventListener("keydown", function (e) {
    if (!e.target.closest(".cmd") || !picks.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); pick = (pick + (e.key === "ArrowDown" ? 1 : picks.length - 1)) % picks.length; suggest(); }
    else if (e.key === "Tab" || (e.key === "Enter" && picks[pick].fill.trim() !== e.target.value.trim())) { e.preventDefault(); accept(pick); }
    else if (e.key === "Escape") { picks = []; app.querySelector(".suggest").innerHTML = ""; }
  });
  document.addEventListener("keydown", function (e) {
    if (S.screen !== "inbox" || S.view !== "mail" || S.dialog) return;
    if (e.target.matches && e.target.matches("input, select")) { if (e.key === "Escape") e.target.blur(); return; }
    if (e.key === "/") { e.preventDefault(); var s = app.querySelector(".search"); if (s) s.focus(); return; }
    if (e.key !== "j" && e.key !== "k") return;
    var items = visible(), at = items.map(function (m) { return m.id; }).indexOf(S.msg);
    var next = items[Math.min(Math.max(at + (e.key === "j" ? 1 : -1), 0), items.length - 1)];
    if (next) openMessage(next.id);
  });
  // New mail shows up on its own, but never while something is being typed.
  setInterval(function () {
    if (document.hidden || S.dialog || !S.data || (document.activeElement && document.activeElement.matches("input, select"))) return;
    load(true);
  }, 30000);

  render();
  load();
})();
</script>
</body>
</html>`;
}
