# Manual install and upgrades

One Worker, one D1 database, two modes:

- **Your own domain.** Mail arrives through Email Routing. Needs the domain added to your Cloudflare account as a zone.
- **No domain.** Nothing to buy or set up. Addresses come from the free Cindermail [public API](public-api.md), and your Worker checks them for new mail. Read [what's different](#no-domain-mode) first.

`DISPOSABLE_DOMAIN` is the only difference. Set it for the first, leave it unset for the second. Switching later is one command.

> New here? Follow the full guide for [Discord](discord-adapter.md), [Telegram](telegram-adapter.md) or [Slack](slack-adapter.md) instead. This page is for installing without the deploy button, and for upgrades.

## What you need

- Node.js 22.6 or newer, only for running these commands. Nothing runs locally once deployed.
- A Cloudflare account.
- A domain in that account, **domain mode only**.

Every command on this page assumes your terminal's current directory is the cloned repo folder (`cd cindermail` after cloning, per step 1). `wrangler` reads `wrangler.jsonc` from wherever you run it, so a command run from anywhere else fails with something like `Required Worker name missing` rather than doing what the command name suggests. That error means "you're in the wrong folder," not a real config problem.

`wrangler` comes from `npm install` below, so there's no global install to do. Every command here runs from the repo directory.

## 1. Clone and install

```bash
git clone https://github.com/Cindermail/cindermail.git
cd cindermail
npm install
```

Used the button? Clone your fork instead, so the `database_id` in its `wrangler.jsonc` matches the database that was provisioned for you.

## 2. Create the database

```bash
npx wrangler d1 create cinderbox
```

Put the `database_id` it prints into `wrangler.jsonc`, then load the schema:

```bash
npm run cf:db:init
```

Button users start here: you have a database already, but it's empty until you run that.

No terminal? **Workers & Pages → D1 SQLite Database → your database → Console** tab also works: open `schema.sql` in this repo, copy its full contents, paste into the console, run it. Same effect as the command above, since both just execute that file's SQL against the database.

<details>
<summary>Why <code>wrangler.jsonc</code> is committed</summary>

Workers Builds clones the repo and needs the D1 binding present at build time, and dashboard-set bindings don't reliably survive into new versions. Nothing deployment-specific is in it, so cloning it is safe: your domain and limits are secrets, and custom domains attach from the dashboard without being declared here.

It silently takes precedence over `wrangler.toml`, so creating one of those has no effect.
</details>

## 3. Set your secrets

From a terminal:

```bash
npx wrangler secret put DISPOSABLE_DOMAIN
npx wrangler secret put DISCORD_TOKEN
npx wrangler secret put DISCORD_PUBLIC_KEY
npx wrangler secret put DISCORD_APPLICATION_ID
```

Each prompts for the value, then uploads it, one at a time.

Or from the dashboard, no terminal needed: **Workers & Pages → your Worker → Settings → Variables and Secrets → Add**. Set the **Type** dropdown to **Secret** (not **Text**), give it the name and value, **Deploy** to apply it. Both paths hit the same underlying store and produce an identical result; the dashboard's **Text** type is a different, plaintext kind of variable that behaves nothing like this (see the note below), so the dropdown matters.

Skip `DISPOSABLE_DOMAIN` entirely for no-domain mode. Where to find the Discord values: [discord-adapter.md](discord-adapter.md). Want Telegram and/or Slack instead of (or alongside) Discord? Their secrets are separate, see [telegram-adapter.md](telegram-adapter.md) and [slack-adapter.md](slack-adapter.md).

Secrets (either path above) rather than plaintext `vars` because they stay out of the repo and survive deploys. A **Text** variable added from the dashboard does not survive: it gets silently overwritten the next time the Worker is deployed by whatever `wrangler.jsonc` declares (only `ADAPTERS` is declared there, so anything else set as **Text** just vanishes on the next `wrangler deploy` or Workers Build). This is the single most common way people lose a setting they were sure they'd saved.

## 4. Point your domain at Email Routing

**Skip in no-domain mode.**

The step most likely to trip you up. If your domain already has MX records, turning on Email Routing does not overwrite them for you. Check before assuming:

```bash
nslookup -type=MX yourdomain.com 1.1.1.1
```

They need to be `route1.mx.cloudflare.net`, `route2`, `route3`. If they aren't, mail never reaches the Worker and fails silently: no error, no bounce, it just goes wherever the old MX pointed.

## 5. Deploy

```bash
npm run cf:deploy
```

**Domain mode:** then go to **Compute > Email Service > Email Routing**, open your domain's **Routing Rules**, and turn on the catch-all rule with this Worker as its action. Route to a Worker, not "forward to email."

## 6. Set up delivery

Mail is stored now but goes nowhere until at least one delivery platform is set up: [discord-adapter.md](discord-adapter.md) (Interactions Endpoint URL is the Worker's URL plus `/interactions`), [telegram-adapter.md](telegram-adapter.md) (webhook URL is the Worker's URL plus `/telegram-webhook`), and/or [slack-adapter.md](slack-adapter.md) (Request URL is the Worker's URL plus `/slack/commands`). Any combination can run at once, or just one.

## No-domain mode

**Some sites block it.** Anyone can use the public API's domains, and plenty of signup forms reject shared temp-mail domains. Not looking disposable is most of the reason to run your own domain. A rejected address is this, not a bug.

**Mail is slower.** Cron triggers have a one minute floor, so mail shows up in about 30 seconds on average, 60 at worst.

**Addresses are real mailboxes.** `/new` creates one through the public API and stores the password to poll it. `/torch` and expiry delete it there during cleanup.

**Mail passes through our servers.** The public API receives it, and it's deleted there when your Worker picks it up. With your own domain, mail never touches our servers.

**Upgrading from an older version?** Older versions used mail.tm for this. Addresses you already have keep working there, and new ones use the public API.

Everything else matches domain mode.

## The status page

The Worker root shows addresses created, emails received, addresses torched, and how many people hold an active address. Same numbers as JSON at `/counters`. No addresses, notes or owner ids, just totals.

To serve it on your own domain, add a Custom Domain under the Worker's Settings > Domains & Routes. Separate from Email Routing, which only handles inbound mail.

The first three are running totals in a `counters` table rather than row counts, since cleanup deletes rows and a live count would shrink. The user count is live on purpose: people holding an address now, not people who ever did, so it goes down. A missing table reads as zero and breaks nothing.

## Upgrading an existing deployment

Fresh installs get everything from `schema.sql`. Older databases need each migration they're missing, applied once and in order. The [release notes](https://github.com/Cindermail/cindermail/releases) say which ones a version needs. Run each like this:

```bash
npx wrangler d1 execute cinderbox --remote --file=migrations/0011_index_deleted_inbox.sql
```

| Migration | Adds |
|---|---|
| `0001_add_revoked_at.sql` | When an address was torched |
| `0002_add_receiver_data.sql` | No-domain support |
| `0003_add_permanent.sql` | Permanent addresses |
| `0004_add_counters.sql` | Status page totals |
| `0005_add_received_counter.sql` | The emails received total |
| `0006_add_note.sql` | Notes |
| `0007_add_expiry_reminders.sql` | Expiry reminders |
| `0008_add_short_id.sql` | Short ids in `/list` |
| `0009_add_webview.sql` | Webview links |
| `0010_add_inbox.sql` | The web inbox |
| `0011_index_deleted_inbox.sql` | Faster cleanup of stored mail |

Re-run `npm run register-commands` afterward, so Discord picks up new command options.

Same dashboard alternative as loading the initial schema: **D1 SQLite Database → your database → Console**, paste each migration file's contents in order, run it. `register-commands` has no dashboard equivalent either way: it's a script that talks to Discord's API directly, not a Cloudflare operation.
