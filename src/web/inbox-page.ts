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
    --bg: #111112; --panel: #161618; --hover: #1c1c1f; --sel: #222226; --line: #29292d;
    --text: #e8e8ea; --muted: #9a9aa2; --dim: #6c6c74; --accent: #e8833a; --warn: #d9a441;
    --mono: ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--text); font: 13.5px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
  button, input { font: inherit; color: inherit; }
  button { cursor: pointer; background: none; border: 0; padding: 0; text-align: left; }
  :focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .mono { font-family: var(--mono); font-size: 12px; }
  .muted { color: var(--muted); }
  .dim { color: var(--dim); }
  .one { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .btn { border: 1px solid var(--line); border-radius: 4px; padding: 4px 10px; font-size: 12.5px; color: var(--muted); }
  .btn:hover { color: var(--text); background: var(--hover); }
  .btn.on { color: var(--text); background: var(--sel); }

  .app { position: relative; height: 100vh; min-height: 520px; display: flex; flex-direction: column; }
  .top { display: flex; align-items: center; gap: 14px; padding: 8px 14px; border-bottom: 1px solid var(--line); background: var(--panel); }
  .brand { display: flex; align-items: center; gap: 8px; font-weight: 600; white-space: nowrap; color: inherit; text-decoration: none; }
  .brand img { width: 26px; height: 26px; }
  .search { flex: 1; max-width: 420px; background: var(--bg); border: 1px solid var(--line); border-radius: 4px; padding: 5px 10px; outline: none; }
  .search:focus { border-color: var(--accent); }
  .right { margin-left: auto; display: flex; align-items: center; gap: 12px; }
  .menu { position: absolute; right: 12px; top: 45px; z-index: 5; width: 270px; background: var(--panel); border: 1px solid var(--line); border-radius: 4px; padding: 12px; display: grid; gap: 10px; }
  .menu .line { display: flex; justify-content: space-between; align-items: center; gap: 10px; }

  .panes { flex: 1; min-height: 0; display: grid; grid-template-columns: 240px 340px 1fr; }
  .col { min-height: 0; overflow-y: auto; border-right: 1px solid var(--line); }
  .label { display: flex; justify-content: space-between; padding: 12px 14px 6px; font-size: 11px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: var(--dim); }
  .nav { display: block; width: 100%; padding: 6px 14px; border-left: 2px solid transparent; }
  .nav:hover { background: var(--hover); }
  .nav.on { background: var(--sel); border-left-color: var(--accent); }
  .nav .l1 { display: flex; justify-content: space-between; gap: 8px; }
  .nav small { display: block; color: var(--dim); font-size: 11.5px; }
  .nav.gone { opacity: .55; }
  .soon { color: var(--warn) !important; }
  .quota { padding: 10px 14px; border-top: 1px solid var(--line); margin-top: 10px; color: var(--dim); font-size: 12px; }

  .bar { position: sticky; top: 0; display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 8px 14px; background: var(--bg); border-bottom: 1px solid var(--line); }
  .row { display: block; width: 100%; padding: 9px 14px 9px 22px; border-bottom: 1px solid var(--line); position: relative; border-left: 2px solid transparent; }
  .row:hover { background: var(--hover); }
  .row.on { background: var(--sel); border-left-color: var(--accent); }
  .row.unread::before { content: ""; position: absolute; left: 8px; top: 16px; width: 6px; height: 6px; border-radius: 50%; background: var(--accent); }
  .row .l1 { display: flex; justify-content: space-between; gap: 8px; }
  .row.unread .subj { font-weight: 600; }
  .row .meta { font-size: 11.5px; color: var(--dim); display: flex; gap: 10px; }

  .read { min-height: 0; overflow-y: auto; padding: 16px 22px 30px; }
  .tools { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 14px; }
  .tools .spacer { flex: 1; }
  h1 { margin: 0 0 8px; font-size: 17px; font-weight: 600; }
  dl { display: grid; grid-template-columns: 52px 1fr; gap: 2px 10px; margin: 0 0 14px; font-size: 12.5px; }
  dt { color: var(--dim); }
  dd { margin: 0; overflow-wrap: anywhere; }
  .notice { display: flex; justify-content: space-between; gap: 10px; padding: 7px 10px; margin-bottom: 10px; border: 1px solid var(--line); border-radius: 4px; color: var(--muted); font-size: 12px; }
  .sheet { background: #fff; color: #1f2328; border-radius: 4px; padding: 18px; line-height: 1.65; }
  .sheet h3 { margin: 0 0 8px; font-size: 16px; }
  .sheet p { margin: 0 0 10px; }
  .sheet a { color: #2563eb; }
  .sheet .code { display: inline-block; font: 700 20px/1 var(--mono); letter-spacing: .12em; padding: 10px 12px; background: #f3f4f6; border-radius: 4px; }
  .raw { white-space: pre-wrap; overflow-wrap: anywhere; font: 12px/1.6 var(--mono); border: 1px solid var(--line); border-radius: 4px; padding: 14px; margin: 0; }
  .files { margin-top: 12px; display: flex; gap: 8px; flex-wrap: wrap; }
  .file { border: 1px solid var(--line); border-radius: 4px; padding: 6px 10px; font-size: 12px; }

  .empty { padding: 48px 20px; text-align: center; color: var(--muted); }
  .center { flex: 1; display: grid; place-items: center; padding: 20px; }
  .box { width: min(360px, 100%); text-align: center; border: 1px solid var(--line); border-radius: 4px; padding: 28px 24px; }
  .box img { width: 44px; height: 44px; }
  .box h1 { margin: 12px 0 6px; font-size: 18px; }
  .box p { color: var(--muted); margin: 0 0 18px; }
  .primary { display: block; width: 100%; text-align: center; padding: 9px; border-radius: 4px; background: #5865f2; color: #fff; font-weight: 600; }
  .back { display: none; }
  .btn.danger { color: #e5736f; }
  .newbtn { display: block; width: calc(100% - 28px); margin: 10px 14px 0; text-align: center; color: var(--text); }
  .actions { display: flex; gap: 6px; flex-wrap: wrap; padding: 8px 14px; border-bottom: 1px solid var(--line); }
  .cmd { display: flex; gap: 10px; align-items: center; padding: 7px 14px; border-top: 1px solid var(--line); background: var(--panel); }
  .cmd input { flex: 1; min-width: 0; background: var(--bg); border: 1px solid var(--line); border-radius: 4px; padding: 5px 10px; outline: none; font-family: var(--mono); font-size: 12.5px; }
  .cmd input:focus { border-color: var(--accent); }
  .cmd output { font-size: 12px; color: var(--muted); max-width: 45%; }
  .veil { position: fixed; inset: 0; z-index: 10; background: rgba(0,0,0,.6); display: grid; place-items: center; padding: 16px; }
  .modal { width: min(360px, 100%); background: var(--panel); border: 1px solid var(--line); border-radius: 4px; padding: 18px; display: grid; gap: 12px; }
  .modal h2 { margin: 0; font-size: 15px; }
  .modal p { margin: 0; color: var(--muted); }
  .modal label { display: grid; gap: 4px; font-size: 12px; color: var(--muted); }
  .modal input, .modal select, .menu select { font: inherit; color: var(--text); background: var(--bg); border: 1px solid var(--line); border-radius: 4px; padding: 5px 8px; }
  .modal .end { display: flex; justify-content: flex-end; gap: 8px; }

  @media (max-width: 900px) {
    .panes { grid-template-columns: 1fr; }
    .col, .read { border-right: 0; }
    .panes[data-pane="list"] .boxes, .panes[data-pane="list"] .read { display: none; }
    .panes[data-pane="read"] .boxes, .panes[data-pane="read"] .list { display: none; }
    .panes[data-pane="boxes"] .list, .panes[data-pane="boxes"] .read { display: none; }
    .back { display: inline-block; }
    .search { min-width: 0; }
    .brand span, .right .muted { display: none; }
  }
  .frame { width: 100%; border: 0; border-radius: 4px; background: #fff; min-height: 160px; }
  .said { font-size: 12px; color: var(--muted); max-width: 45%; }
  .said.bad { color: #e5736f; }
  a.file { color: var(--text); text-decoration: none; }
  a.primary { text-decoration: none; }
  .cmdwrap { position: relative; }
  .suggest { position: absolute; left: 14px; right: 14px; bottom: 100%; margin-bottom: 4px; max-width: 640px; max-height: 280px; overflow-y: auto; background: var(--panel); border: 1px solid var(--line); border-radius: 4px; }
  .suggest:empty { display: none; }
  .sug { display: flex; gap: 12px; width: 100%; padding: 7px 12px; align-items: baseline; }
  .sug.on, .sug:hover { background: var(--sel); }
  .sug code { font-family: var(--mono); font-size: 12.5px; white-space: nowrap; }
  .sug span { color: var(--muted); font-size: 12px; }
  .usage { padding: 7px 12px; border-bottom: 1px solid var(--line); font-family: var(--mono); font-size: 12.5px; color: var(--dim); }
  .usage b { color: var(--accent); font-weight: 600; }
  .usage div { font-family: system-ui, sans-serif; font-size: 12px; color: var(--muted); margin-top: 2px; }
  .settings { flex: 1; min-height: 0; overflow-y: auto; padding: 28px 16px 48px; }
  .settings > div { max-width: 600px; margin: 0 auto; }
  .profile { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
  .profile .who2 { flex: 1; min-width: 0; }
  .profile h1 { margin: 0; font-size: 18px; }
  .profile p { margin: 0; color: var(--muted); font-size: 12.5px; }
  .pfp { flex: none; width: 56px; height: 56px; border-radius: 50%; object-fit: cover; display: grid; place-items: center; background: var(--sel); font-size: 22px; font-weight: 600; text-transform: uppercase; }
  .pfp.small { width: 26px; height: 26px; font-size: 12px; }
  .asme { display: flex; align-items: center; justify-content: center; gap: 8px; margin-bottom: 14px; font-size: 12.5px; color: var(--muted); }
  .settings h2 { margin: 28px 0 8px; font-size: 12px; font-weight: 600; color: var(--muted); }
  .group { border: 1px solid var(--line); border-radius: 6px; background: var(--panel); }
  .set { display: flex; justify-content: space-between; align-items: center; gap: 20px; padding: 13px 16px; }
  .set + .set { border-top: 1px solid var(--line); }
  .set b { font-weight: 600; }
  .set p { margin: 1px 0 0; color: var(--muted); font-size: 12px; }
  .set .grow { flex: 1; min-width: 0; }
  .set select { font: inherit; color: var(--text); background: var(--bg); border: 1px solid var(--line); border-radius: 4px; padding: 5px 8px; }
  .toggle { flex: none; width: 36px; height: 20px; border-radius: 999px; background: #3a3a40; position: relative; }
  .toggle::after { content: ""; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: left .15s; }
  .toggle[aria-checked="true"] { background: var(--accent); }
  .toggle[aria-checked="true"]::after { left: 18px; }
  .meter { height: 4px; background: var(--line); border-radius: 2px; margin-top: 8px; }
  .meter i { display: block; height: 100%; background: var(--accent); border-radius: 2px; }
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

  function list(items) {
    var a = !S.q && S.box && addr(S.box);
    var rows = items.map(function (m) {
      var left = days(m.expiresAt);
      return '<button class="row ' + (m.id === S.msg ? "on " : "") + (m.unread ? "unread" : "") + '" data-msg="' + esc(m.id) + '"><div class="l1"><span class="subj one">' + esc(m.subject) + '</span><span class="dim">' + when(m.receivedAt) + "</span></div>" +
        '<div class="muted one">' + esc(m.from) + '</div><div class="dim one">' + esc(m.snippet) + '</div><div class="meta"><span>' + esc(label(addr(m.address))) + "</span>" +
        (m.files ? "<span>" + plural(m.files, "attachment") + "</span>" : "") + (left <= 2 && S.data.settings.days > 2 ? '<span class="soon">deleted in ' + plural(left, "day") + "</span>" : "") + "</div></button>";
    }).join("");
    var none = S.q ? "Nothing matches that search." : S.unreadOnly ? "No unread mail." : "No mail yet. New mail appears here.";
    return '<div class="col list"><div class="bar"><span>' + btn("☰", 'data-pane="boxes"', "back") + " <b>" + esc(S.q ? "Search results" : a ? label(a) : "All mail") + '</b> <span class="dim">' + items.length + "</span></span>" +
      btn("Unread only", "data-unread", S.unreadOnly ? "on" : "") + "</div>" +
      (a ? '<div class="actions">' + btn(S.copied === a.address ? "Copied" : "Copy", 'data-copy="' + esc(a.address) + '"') + btn("Note", 'data-dialog="note"') + btn("Extend", 'data-dialog="extend"') + btn("Torch", 'data-dialog="torch"', "danger") + "</div>" : "") +
      (rows || '<div class="empty">' + none + "</div>") + "</div>";
  }

  function reader() {
    var m = S.open;
    if (!m || m.id !== S.msg) return '<div class="read">' + btn("← Back", 'data-pane="list"', "back") + '<div class="empty">' + (S.msg ? "Opening…" : "Select an email to read it.") + "</div></div>";
    var a = addr(m.address) || {};
    var remote = !!m.html && /(src|background)\s*=\s*["']?\s*https?:|url\(\s*["']?https?:/i.test(m.html);
    var files = m.attachments.map(function (f, i) {
      return '<a class="file" href="/inbox/api/messages/' + esc(m.id) + "/files/" + i + '" download>📎 ' + esc(f.filename) + " · " + size(f.size) + " · Download</a>";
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

  function card(title, text, extra) {
    return '<div class="center"><div class="box"><img src="' + LOGO + '" alt=""><h1>' + title + "</h1><p>" + text + "</p>" + (extra || "") + "</div></div>";
  }

  function render() {
    var said = '<span class="said ' + (S.bad ? "bad" : "") + '" role="status">' + esc(S.said) + "</span>";
    var body;
    if (S.view === "settings" && S.data && S.data.settings) body = topbar() + settings() + dialog();
    else if (S.screen === "loading") body = card("Cindermail Inbox", "Loading…");
    else if (S.screen === "error") body = card("Couldn’t load your inbox", "Check your connection and try again.", '<button class="primary" data-retry>Try again</button>');
    else if (S.screen === "signin") body = card("Cindermail Inbox", location.search.indexOf("error=signin") !== -1 ? "Sign-in didn’t complete. Try again." : "Read the mail sent to your disposable addresses.", '<a class="primary" href="/inbox/login">Continue with Discord</a><p class="dim" style="margin:14px 0 0;font-size:12px">We only see your Discord ID and username.</p>');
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
