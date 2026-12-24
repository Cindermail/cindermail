# Set up Cindermail on Telegram

This guide takes you from nothing to a working Telegram bot that hands out disposable email addresses and sends you their mail. Do the steps in order.

## Set it up with an AI agent

Using Claude Code, Cursor or another AI agent that can run commands on your computer? Paste this in and it will walk you through the whole guide:

```text
Set up Cindermail on Telegram for me. Follow this guide from start to finish:
https://cindermail.xyz/docs/telegram-adapter.md

Run the terminal steps yourself. When a step needs me to click something
in Telegram, GitHub or Cloudflare, tell me exactly what to do and wait.

Never ask me to paste tokens or secrets into this chat. Have me type them
into the deploy form or my own terminal.

Check that each step worked before moving on. We're done when /new gives me
an address and a test email reaches my chat with the bot.
```

Doing it yourself? Start here:

## Before you start

You need:

- a [Cloudflare](https://dash.cloudflare.com/sign-up) account (the free plan is enough)
- a [GitHub](https://github.com/signup) account
- a [Telegram](https://telegram.org) account
- [Node.js](https://nodejs.org) 22.6 or newer
- [Git](https://git-scm.com/downloads)

**Do you have a domain?** You can use Cindermail with or without one.

- **With your own domain:** mail arrives in seconds, and websites rarely block it. The domain must be [added to Cloudflare](https://developers.cloudflare.com/fundamentals/manage-domains/add-site/) first. Don't use one that already receives your email.
- **Without a domain:** it's free, using addresses from our [public API](public-api.md). You don't need to sign up for it. Mail can take up to a minute, and some websites block these addresses. Mail passes through our servers, and is deleted from them when your bot picks it up.

## 1. Create your Telegram bot

1. In Telegram, open a chat with [@BotFather](https://t.me/BotFather).
2. Send `/newbot` and answer its questions. You choose a name and a username for the bot.
3. BotFather replies with a **bot token**. Copy it.

![A Telegram chat with BotFather: /newbot, naming it Cindermail, username CindermailBot, ending with "Done! Congratulations on your new bot" and the HTTP API token blurred](images/telegram-create-bot.png)

You also need a **webhook secret**. This is a password you make up, and it proves that messages really come from Telegram. Use at least 30 random letters and numbers, with no spaces or symbols. A password manager can make one for you.

Keep both somewhere safe for the next steps, and don't share them.

## 2. Copy the repo and deploy it

This step copies the Cindermail repo to your GitHub account and puts it online. The deploy page makes the copy for you, so you don't need to fork anything.

Open the [Deploy to Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/Cindermail/cindermail) page. Sign in to Cloudflare and connect GitHub when it asks. Then fill in the form:

| Field | What to enter |
|---|---|
| `DISPOSABLE_DOMAIN` | Your domain, such as `example.com`. No domain? Enter `none` |
| `TELEGRAM_BOT_TOKEN` | Your bot token |
| `TELEGRAM_WEBHOOK_SECRET` | The webhook secret you made up |
| Every other field | `none` |

Every field needs something in it, so enter `none` rather than leaving one empty. Don't change the names it suggests.

Click **Deploy** and wait for it to finish. Two things now exist:

- your own copy of the repo, at `https://github.com/YOUR-NAME/cindermail`
- a running Worker, which is what Cloudflare calls a small app, with an address like `https://cinderbox.your-name.workers.dev`

Open your copy on GitHub to check that it's there. Then copy the Worker's address, because you'll need it soon.

## 3. Download your copy

Now download the copy that the last step made on your GitHub account.

Open a terminal. On Mac that's the Terminal app, and on Windows it's PowerShell. Run these one at a time, and replace `YOUR-NAME` with your GitHub username:

```bash
git clone https://github.com/YOUR-NAME/cindermail.git
```

```bash
cd cindermail
```

```bash
npm install
```

```bash
npx wrangler login
```

If Git asks you to sign in, use your GitHub account. The last command opens your browser so you can connect your Cloudflare account. Keep this terminal open, because the next steps use it too.

## 4. Set up the database

Your database is empty at first. This adds the tables Cindermail needs:

```bash
npm run cf:db:init
```

If it asks whether to continue, type `y`. You only do this once.

## 5. Connect Telegram to your Worker

This tells Telegram where to send messages for your bot. Before you run it, replace three things:

- `YOUR-TOKEN` with your bot token. Keep the word `bot` in front of it.
- `YOUR-WORKER` with your Worker's address, without `https://`
- `YOUR-SECRET` with your webhook secret

On Mac or Linux:

```bash
curl "https://api.telegram.org/botYOUR-TOKEN/setWebhook?url=https://YOUR-WORKER/telegram-webhook&secret_token=YOUR-SECRET"
```

On Windows:

```powershell
curl.exe "https://api.telegram.org/botYOUR-TOKEN/setWebhook?url=https://YOUR-WORKER/telegram-webhook&secret_token=YOUR-SECRET"
```

It says `Webhook was set` when it's done.

## 6. Turn on incoming mail

Follow **one** of these two, depending on whether you have a domain.

### With your own domain

1. In the [Cloudflare dashboard](https://dash.cloudflare.com), go to **Compute > Email Service > Email Routing**.
2. Click **Onboard Domain**, choose your domain and click **Done**.
3. Open the domain's **Routing Rules** tab and turn on the **Catch-all rule**.
4. Set its action to **Send to a Worker** and choose your Worker.
5. Click **Save**.

It usually starts working within 15 minutes.

### Without a domain

Cindermail needs to check for new mail every minute. Open the file `wrangler.jsonc` in your `cindermail` folder and find this line:

```json
"crons": ["0 3 * * *"]
```

Change it to this and save the file:

```json
"crons": ["0 3 * * *", "*/1 * * * *"]
```

Then run these one at a time:

```bash
npm run cf:deploy
```

```bash
git commit -am "Check for mail every minute"
```

```bash
git push
```

The last two save the change to GitHub, so a later update doesn't undo it.

## 7. Try it

1. In Telegram, open a chat with your bot and press **Start**.
2. Send `/new`. The bot replies with an address.

![A Telegram DM: "/new" sent, followed by the bot's reply "Your new disposable address: lr2ecymcxx@vsvn.net, Permanent, good until you torch it."](images/telegram-mint.png)

Now send an email to that address. It arrives as a message from your bot:

![A Telegram DM from the bot forwarding a received test email, with From, To, and Subject lines followed by the message body](images/telegram-received.png)

You're done. The bot only works in a private chat, not in groups, so nobody else sees your addresses.

## Commands

| Command | What it does |
|---|---|
| `/new [expiry] [note]` | Creates an address |
| `/list` | Shows your addresses |
| `/extend <address> [expiry]` | Changes when an address expires |
| `/note <address> [note]` | Labels an address. Leave the note empty to remove it |
| `/torch <address>` | Ends an address for good. Use `all` to end every one |
| `/remind [on or off]` | Sends you a message about a day before an address expires |
| `/webview [on or off]` | Adds a link to the full email in each message |

Parts in `[ ]` are optional. Some examples:

```
/new
/new 7
/new 7 netflix trial
/extend 48213 30
/note 48213 bank alerts
/torch 48213
/torch all
```

**Short ids.** `/list` shows a 5-digit id next to each address, like `#48213`. You can use it in place of the full address, without the `#`.

**Expiry is in days.** `0` means the address never expires. `/new` without an expiry also makes one that never expires. `/extend` counts from today, and without a number it gives you 10 days.

**Notes** can be up to 80 characters. Only you see them.

**Reminders are off until you turn them on** with `/remind on`. An address that lasts less than two days may expire before a reminder is sent.

**Full email links are off until you turn them on** with `/webview on`. Whoever runs the bot has to set [`PUBLIC_URL`](configuration.md#the-webview) first. Links stop working after 7 days, or as soon as you run `/webview off`.

**Limits.** You can have 5 active addresses, create one every 30 seconds, and use each other command 15 times a minute. You can change these in the [configuration](configuration.md).

## If something goes wrong

**The bot doesn't reply.** The webhook secret on your Worker may not match the one you gave Telegram. Run `npx wrangler secret put TELEGRAM_WEBHOOK_SECRET` and paste your secret, then do step 5 again with the same one.

**It still doesn't reply.** The database may be empty. Do step 4.

**Step 5 says `Unauthorized` or `Not Found`.** The bot token is wrong, or the word `bot` in front of it is missing.

**You get an address, but no mail arrives.** With your own domain, check that the catch-all rule is on and points to your Worker. If Cloudflare says other MX records exist, the domain is still set up with another email provider, so remove those records first. Without a domain, check that you changed the `crons` line, then wait a minute.

**The terminal says `Required Worker name missing`.** You're in the wrong folder. Go to your `cindermail` folder and run the command again.

**A website won't accept the address.** Some websites block shared addresses like the ones from the public API. Using your own domain usually fixes this.

Still stuck? [Open an issue](https://github.com/Cindermail/cindermail/issues) and say which step you're on. Never include your tokens or secrets.

## Advanced: a separate Worker

<details>
<summary>Running both Discord and Telegram and want them on separate Workers instead?</summary>

Not needed for a normal setup: one Worker handling everything is the default for a reason, nothing extra to deploy or keep in sync. This only matters if you specifically want Discord and Telegram bundle-isolated from each other, so a Discord-only change can't bloat what Telegram's Worker ships, and vice versa.

```bash
TOKEN=<paste your bot token here>
SECRET=$(openssl rand -hex 32)
echo "$TOKEN" | npx wrangler secret put TELEGRAM_BOT_TOKEN --config wrangler.telegram.jsonc
echo "$SECRET" | npx wrangler secret put TELEGRAM_WEBHOOK_SECRET --config wrangler.telegram.jsonc
npx wrangler deploy --config wrangler.telegram.jsonc
```

If your main Worker is in domain mode, also set `DISPOSABLE_DOMAIN` on this one to match. Cloudflare doesn't share secrets between Workers, so this has to be kept in sync by hand:

```bash
npx wrangler secret put DISPOSABLE_DOMAIN --config wrangler.telegram.jsonc
```

Skip that and this Worker falls back to public API addresses regardless of what the main Worker does, since it has no way to know otherwise.

Webhook path is `/webhook` on this second Worker (not `/telegram-webhook`), and it needs `TELEGRAM_BOT_TOKEN` set on the **main** Worker too, so it can deliver inbound mail to Telegram users. That part always runs on whichever Worker owns Email Routing and the cron, regardless of which Worker handles the webhook itself. Point `setWebhook` at this second Worker's own URL, still reusing the same `$TOKEN` and `$SECRET`.

</details>
