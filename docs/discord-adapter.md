# Set up Cindermail on Discord

This guide takes you from nothing to a working Discord bot that hands out disposable email addresses and sends you their mail. Do the steps in order.

## Set it up with an AI agent

Using Claude Code, Cursor or another AI agent that can run commands on your computer? Paste this in and it will walk you through the whole guide:

```text
Set up Cindermail on Discord for me. Follow this guide from start to finish:
https://cindermail.xyz/docs/discord-adapter.md

Run the terminal steps yourself. When a step needs me to click something
in Discord, GitHub or Cloudflare, tell me exactly what to do and wait.

Never ask me to paste tokens or secrets into this chat. Have me type them
into the deploy form or my own terminal.

Check that each step worked before moving on. We're done when /new gives me
an address and a test email reaches my DMs.
```

Doing it yourself? Start here:

## Before you start

You need:

- a [Cloudflare](https://dash.cloudflare.com/sign-up) account (the free plan is enough)
- a [GitHub](https://github.com/signup) account
- a [Discord](https://discord.com) account
- [Node.js](https://nodejs.org) 22.6 or newer
- [Git](https://git-scm.com/downloads)

**Do you have a domain?** You can use Cindermail with or without one.

- **With your own domain:** mail arrives in seconds, and websites rarely block it. The domain must be [added to Cloudflare](https://developers.cloudflare.com/fundamentals/manage-domains/add-site/) first. Don't use one that already receives your email.
- **Without a domain:** it's free, using addresses from our [public API](public-api.md). You don't need to sign up for it. Mail can take up to a minute, and some websites block these addresses. Mail passes through our servers, and is deleted from them when your bot picks it up.

## 1. Create your Discord bot

1. Open the [Discord Developer Portal](https://discord.com/developers/applications) and click **New Application**. Give it a name.
2. On the **General Information** page, copy the **Application ID** and the **Public Key**.
3. On the **Bot** page, click **Reset Token** and copy the token. Discord shows it only once.

![Discord's General Information page, with Application ID and Public Key both visible in plain text](images/discord-general-info.png)

Keep all three somewhere safe for the next steps. The token works like a password for your bot, so don't share it.

## 2. Copy the repo and deploy it

This step copies the Cindermail repo to your GitHub account and puts it online. The deploy page makes the copy for you, so you don't need to fork anything.

Open the [Deploy to Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/Cindermail/cindermail) page. Sign in to Cloudflare and connect GitHub when it asks. Then fill in the form:

| Field | What to enter |
|---|---|
| `DISPOSABLE_DOMAIN` | Your domain, such as `example.com`. No domain? Enter `none` |
| `DISCORD_TOKEN` | Your bot token |
| `DISCORD_PUBLIC_KEY` | Your public key |
| `DISCORD_APPLICATION_ID` | Your application ID |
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

## 5. Add the commands to Discord

This tells Discord about `/new`, `/list` and the rest. Put your own token and application ID between the quotes.

On Mac or Linux:

```bash
DISCORD_TOKEN="your-token" DISCORD_APPLICATION_ID="your-id" npm run register-commands
```

On Windows:

```powershell
$env:DISCORD_TOKEN="your-token"; $env:DISCORD_APPLICATION_ID="your-id"; npm run register-commands
```

It says `Commands registered successfully.` when it's done.

## 6. Connect Discord to your Worker

1. Go back to **General Information** in the Developer Portal.
2. In **Interactions Endpoint URL**, enter your Worker's address with `/interactions` on the end. For example: `https://cinderbox.your-name.workers.dev/interactions`
3. Click **Save Changes**.

![The Interactions Endpoint URL field on Discord's General Information page, with the worker subdomain blurred and the path ending in /interactions](images/discord-interactions.png)

## 7. Turn on incoming mail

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

## 8. Try it

1. In the Developer Portal, open the **Installation** page. Copy the install link and open it in your browser.
2. Add the bot to your account or to a server.
3. In Discord, run `/new`. The bot replies with an address that only you can see.

![A Discord message showing "used /new" followed by an ephemeral reply from the Cindermail app: "Your new disposable address: xovuqshztx@vsvn.net (Discord Test), Expires in 10 days.", with "Only you can see this" underneath](images/discord-reply.png)

Now send an email to that address. It arrives as a DM from your bot:

![A Discord DM from the Cindermail app forwarding a received test email, with From, To, and Subject lines followed by the message body](images/discord-received.png)

You're done. You can run commands anywhere the bot is, and your mail always comes to your DMs.

## Commands

| Command | What it does |
|---|---|
| `/new [expiry] [note]` | Creates an address |
| `/list` | Shows your addresses |
| `/extend <address> [expiry]` | Changes when an address expires |
| `/note <address> [note]` | Labels an address. Leave the note empty to remove it |
| `/torch <address>` | Ends an address for good. Use `all` to end every one |
| `/remind [enabled]` | Sends you a DM about a day before an address expires |
| `/webview [enabled]` | Adds a link to the full email in each DM |

Parts in `[ ]` are optional. Some examples:

```
/new
/new expiry: 7
/new expiry: 7 note: netflix trial
/extend address: 48213 expiry: 30
/note address: 48213 note: bank alerts
/torch address: 48213
/torch address: all
```

**Short ids.** `/list` shows a 5-digit id next to each address, like `#48213`. You can use it in place of the full address, without the `#`.

**Expiry is in days.** `0` means the address never expires. `/new` without an expiry also makes one that never expires. `/extend` counts from today, and without a number it gives you 10 days.

**Notes** can be up to 80 characters. Only you see them.

**Reminders are off until you turn them on** with `/remind enabled: true`. An address that lasts less than two days may expire before a reminder is sent.

**Full email links are off until you turn them on** with `/webview enabled: true`. Whoever runs the bot has to set [`PUBLIC_URL`](configuration.md#the-webview) first. Links stop working after 7 days, or as soon as you run `/webview enabled: false`.

**Limits.** You can have 5 active addresses, create one every 30 seconds, and use each other command 15 times a minute. You can change these in the [configuration](configuration.md).

## If something goes wrong

**Discord won't save the Interactions Endpoint URL.** Check that it ends in `/interactions`. If it does, the public key is probably wrong. Run `npx wrangler secret put DISCORD_PUBLIC_KEY` and paste the right one.

**The commands don't show up.** Do step 5 again and check the application ID. Then restart Discord.

**The bot replies with an error.** The database is probably empty. Do step 4.

**Mail doesn't show up in your DMs.** Your privacy settings may block DMs from the bot. Allow DMs from the server you share with it, or add the bot to your own account.

**You get an address, but no mail arrives.** With your own domain, check that the catch-all rule is on and points to your Worker. If Cloudflare says other MX records exist, the domain is still set up with another email provider, so remove those records first. Without a domain, check that you changed the `crons` line, then wait a minute.

**The terminal says `Required Worker name missing`.** You're in the wrong folder. Go to your `cindermail` folder and run the command again.

**A website won't accept the address.** Some websites block shared addresses like the ones from the public API. Using your own domain usually fixes this.

Still stuck? [Open an issue](https://github.com/Cindermail/cindermail/issues) and say which step you're on. Never include your tokens or secrets.
