# Set up Cindermail on Slack

This guide takes you from nothing to a working Slack app that hands out disposable email addresses and sends you their mail. Do the steps in order.

## Set it up with an AI agent

Using Claude Code, Cursor or another AI agent that can run commands on your computer? Paste this in and it will walk you through the whole guide:

```text
Set up Cindermail on Slack for me. Follow this guide from start to finish:
https://cindermail.xyz/docs/slack-adapter.md

Run the terminal steps yourself. When a step needs me to click something
in Slack, GitHub or Cloudflare, tell me exactly what to do and wait.

Never ask me to paste tokens or secrets into this chat. Have me type them
into the deploy form or my own terminal.

Check that each step worked before moving on. We're done when /cm-new gives
me an address and a test email reaches my DMs.
```

Doing it yourself? Start here:

## Before you start

You need:

- a [Cloudflare](https://dash.cloudflare.com/sign-up) account (the free plan is enough)
- a [GitHub](https://github.com/signup) account
- a [Slack](https://slack.com) workspace where you're allowed to add apps
- [Node.js](https://nodejs.org) 22.6 or newer
- [Git](https://git-scm.com/downloads)

**Do you have a domain?** You can use Cindermail with or without one.

- **With your own domain:** mail arrives in seconds, and websites rarely block it. The domain must be [added to Cloudflare](https://developers.cloudflare.com/fundamentals/manage-domains/add-site/) first. Don't use one that already receives your email.
- **Without a domain:** it's free, using addresses from our [public API](public-api.md). You don't need to sign up for it. Mail can take up to a minute, and some websites block these addresses. Mail passes through our servers, and is deleted from them when your bot picks it up.

## 1. Copy the repo and deploy it

This step copies the Cindermail repo to your GitHub account and puts it online. The deploy page makes the copy for you, so you don't need to fork anything.

Open the [Deploy to Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/Cindermail/cindermail) page. Sign in to Cloudflare and connect GitHub when it asks. Then fill in the form:

| Field | What to enter |
|---|---|
| `DISPOSABLE_DOMAIN` | Your domain, such as `example.com`. No domain? Enter `none` |
| Every other field | `none` |

Every field needs something in it, so enter `none` rather than leaving one empty. Don't change the names it suggests.

Click **Deploy** and wait for it to finish. Two things now exist:

- your own copy of the repo, at `https://github.com/YOUR-NAME/cindermail`
- a running Worker, which is what Cloudflare calls a small app, with an address like `https://cinderbox.your-name.workers.dev`

Open your copy on GitHub to check that it's there. Then copy the Worker's address, because you'll need it soon.

## 2. Download your copy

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

## 3. Set up the database

Your database is empty at first. This adds the tables Cindermail needs:

```bash
npm run cf:db:init
```

If it asks whether to continue, type `y`. You only do this once.

## 4. Create your Slack app

1. Open [api.slack.com/apps](https://api.slack.com/apps) and click **Create New App**.
2. Choose **From a manifest**, then pick your workspace.
3. Copy the text below into a text editor. Replace every `YOUR-WORKER-URL` with your Worker's address, without `https://`.
4. In Slack, choose the **YAML** tab, paste the text and create the app.

![Slack's "Create new app" dialog, with "From a manifest" selected as the starting point](images/slack-create-app.png)

```yaml
display_information:
  name: Cindermail
  description: Disposable email delivered as a Slack DM
  background_color: "#f38020"

oauth_config:
  scopes:
    bot:
      - commands
      - chat:write

features:
  bot_user:
    display_name: Cindermail
    always_online: true
  slash_commands:
    - command: /cm-new
      url: https://YOUR-WORKER-URL/slack/commands
      description: Create a new disposable address
      usage_hint: "[expiry] [note]"
      should_escape: false
    - command: /cm-list
      url: https://YOUR-WORKER-URL/slack/commands
      description: List your addresses
      should_escape: false
    - command: /cm-extend
      url: https://YOUR-WORKER-URL/slack/commands
      description: Change when an address expires
      usage_hint: "<address/id> [expiry]"
      should_escape: false
    - command: /cm-note
      url: https://YOUR-WORKER-URL/slack/commands
      description: Label an address
      usage_hint: "<address/id> [note]"
      should_escape: false
    - command: /cm-torch
      url: https://YOUR-WORKER-URL/slack/commands
      description: Kill an address, or all of them
      usage_hint: "<address/id|all>"
      should_escape: false
    - command: /cm-webview
      url: https://YOUR-WORKER-URL/slack/commands
      description: Toggle View full email links
      usage_hint: "[on|off]"
    - command: /cm-remind
      url: https://YOUR-WORKER-URL/slack/commands
      description: Toggle expiry reminder DMs
      usage_hint: "[on|off]"
      should_escape: false

settings:
  interactivity:
    is_enabled: true
    request_url: https://YOUR-WORKER-URL/slack/interactions
  org_deploy_enabled: false
  socket_mode_enabled: false
  token_rotation_enabled: false
```

## 5. Allow commands in the app's DM

1. In the left menu, open **App Home**.
2. Under **Messages Tab**, turn the tab on.
3. Check **Allow users to send Slash commands and messages from the messages tab**.

![Slack App Home settings, with the Messages Tab toggled on and "Allow users to send Slash commands and messages from the messages tab" checked](images/slack-messages-tab.png)

## 6. Install the app

1. In the left menu, open **Install App** and click **Install to Workspace**.
2. Click **Allow**.

![Slack's install-consent screen, showing "Send messages as @cindermail" and "Add shortcuts and/or slash commands" as the only two requested permissions](images/slack-install.png)

## 7. Give your Worker the Slack keys

You need two values from Slack.

The first is the **Bot User OAuth Token**. It's on the **Install App** page and starts with `xoxb-`:

![The OAuth Tokens panel showing a redacted Bot User OAuth Token, prefixed xoxb-, with a Copy button](images/slack-oauth-token.png)

In your terminal, run this and paste the token when it asks:

```bash
npx wrangler secret put SLACK_BOT_TOKEN
```

The second is the **Signing Secret**. It's on the **Basic Information** page, under **App Credentials**. Click **Show** to see it:

![The App Credentials panel: App ID and Client ID are safe to leave visible, Client Secret and Signing Secret are masked, and the deprecated Verification Token is blocked out since unlike the other two it isn't masked by default](images/slack-signing-secret.png)

Run this and paste the secret when it asks:

```bash
npx wrangler secret put SLACK_SIGNING_SECRET
```

Both work like passwords, so don't share them.

## 8. Turn on incoming mail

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

## 9. Try it

1. In Slack, open the Cindermail app's DM.
2. Send `/cm-new`. The app replies with an address that only you can see.

![A Slack DM from the Cindermail app: "Your new disposable address: tnh87pazbw@vsvn.net (Slack Test), Expires in 10 days.", marked "Only visible to you"](images/slack-reply.png)

Now send an email to that address. It arrives in the same DM:

![A Slack DM from the Cindermail app forwarding a received test email, with From, To, and Subject lines followed by the message body](images/slack-received.png)

You're done. Every command starts with `/cm-` because Slack already uses some of the shorter names.

## Commands

| Command | What it does |
|---|---|
| `/cm-new [expiry] [note]` | Creates an address |
| `/cm-list` | Shows your addresses |
| `/cm-extend <address> [expiry]` | Changes when an address expires |
| `/cm-note <address> [note]` | Labels an address. Leave the note empty to remove it |
| `/cm-torch <address>` | Ends an address for good. Use `all` to end every one |
| `/cm-remind [on or off]` | Sends you a DM about a day before an address expires |
| `/cm-webview [on or off]` | Adds a link to the full email in each DM |

Parts in `[ ]` are optional. Some examples:

```
/cm-new
/cm-new 7
/cm-new 7 netflix trial
/cm-extend 48213 30
/cm-note 48213 bank alerts
/cm-torch 48213
/cm-torch all
```

**Short ids.** `/cm-list` shows a 5-digit id next to each address, like `#48213`. You can use it in place of the full address, without the `#`.

**Expiry is in days.** `0` means the address never expires. `/cm-new` without an expiry also makes one that never expires. `/cm-extend` counts from today, and without a number it gives you 10 days.

**Notes** can be up to 80 characters. Only you see them.

**Reminders are off until you turn them on** with `/cm-remind on`. An address that lasts less than two days may expire before a reminder is sent.

**Full email links are off until you turn them on** with `/cm-webview on`. Whoever runs the bot has to set [`PUBLIC_URL`](configuration.md#the-webview) first. Links stop working after 7 days, or as soon as you run `/cm-webview off`.

**Limits.** You can have 5 active addresses, create one every 30 seconds, and use each other command 15 times a minute. You can change these in the [configuration](configuration.md).

## If something goes wrong

**Slack shows an error when you run a command.** Check that every `YOUR-WORKER-URL` in the manifest was replaced with your Worker's address. If the addresses are right, do step 7 again, because one of the keys may be wrong.

**You can't type in the app's DM.** Do step 5.

**Commands still fail.** The database may be empty. Do step 3.

**You get an address, but no mail arrives.** With your own domain, check that the catch-all rule is on and points to your Worker. If Cloudflare says other MX records exist, the domain is still set up with another email provider, so remove those records first. Without a domain, check that you changed the `crons` line, then wait a minute.

**The terminal says `Required Worker name missing`.** You're in the wrong folder. Go to your `cindermail` folder and run the command again.

**A website won't accept the address.** Some websites block shared addresses like the ones from the public API. Using your own domain usually fixes this.

Still stuck? [Open an issue](https://github.com/Cindermail/cindermail/issues) and say which step you're on. Never include your tokens or secrets.
