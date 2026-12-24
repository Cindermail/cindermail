<div align="center">

![Cindermail](docs/images/banner.png)

[Website](https://cindermail.xyz) | [Docs](https://cindermail.xyz/docs) | [Status](https://status.cindermail.xyz) | [Roadmap](https://cindermail.xyz/roadmap)

[![Release](https://img.shields.io/github/v/release/Cindermail/cindermail)](https://github.com/Cindermail/cindermail/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![CI](https://github.com/Cindermail/cindermail/actions/workflows/ci.yml/badge.svg)](https://github.com/Cindermail/cindermail/actions/workflows/ci.yml)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6.svg?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-f38020.svg?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com)
[![Stars](https://img.shields.io/github/stars/Cindermail/cindermail)](https://github.com/Cindermail/cindermail/stargazers)


</div>

---

Cindermail gives you throwaway email addresses. Use one to sign up somewhere, and its mail shows up in your Discord, Telegram or Slack DMs. Torch it when you're done.

![Example delivery](docs/images/example-dm.png)

- **Your own domain.** Addresses on a domain you own rarely get blocked the way public temp-mail does.
- **No domain? Still works.** It uses free addresses from the [Cindermail public API](docs/public-api.md) instead.
- **Runs on Cloudflare's free plan.** One Worker and one database. There's no server to look after.
- **Nothing kept by default.** Mail is read in memory and delivered. Saved copies are optional.

## Set it up

Pick where you want your mail. Each guide covers everything from start to finish, and has a prompt you can paste into an AI agent to do it with you:

- [Discord](docs/discord-adapter.md)
- [Telegram](docs/telegram-adapter.md)
- [Slack](docs/slack-adapter.md)

You can run more than one at once.

Already know your way around? This button copies the repo to your GitHub, creates the database and deploys the Worker. You still need to load the database schema and connect your chat app afterwards, and the guides show how.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Cindermail/cindermail)

<details>
<summary>Prefer a local clone</summary>

You need Node.js 22.6 or newer.

```bash
git clone https://github.com/Cindermail/cindermail.git
cd cindermail
npm install && npm run setup
```

The setup wizard asks for your domain and chat app credentials, then lists the steps that are left. See [Manual install and upgrades](docs/deploy-cloudflare.md).

</details>

## Commands

| Command | What it does |
|---|---|
| `/new [expiry] [note]` | Creates an address. Permanent unless you give it an expiry in days. |
| `/list` | Shows your addresses, with notes, expiry and how many you have left. |
| `/extend <address/id> [expiry]` | Changes when an address expires. `0` makes it permanent. |
| `/note <address/id> [note]` | Labels an address. Leave the note out to clear it. |
| `/remind [on/off]` | Messages you a day before an address expires. |
| `/webview [on/off]` | Adds a "View full email" link to each message. Off by default. |
| `/torch <address/id\|all>` | Deletes an address. `all` asks you to confirm, then deletes every one. |

`/list` shows a 5-digit id next to each address, such as `#48213`. You can type that id, without the `#`, instead of the full address.

On Slack, commands start with `/cm-`, such as `/cm-new`. On Telegram, they only work in a private chat with the bot. On Discord and Slack, only you can see the replies.

## How it works

1. `/new` creates a random address that belongs to you.
2. Mail sent to it reaches your Worker, which looks up the owner.
3. The email is turned into a readable message and sent to your DMs with its attachments.
4. Mail to unknown, expired or torched addresses is dropped.

With your own domain, mail arrives through Cloudflare Email Routing within seconds. Without one, your Worker checks the public API every minute, and mail passes through Cindermail's servers on the way.

## Optional extras

**Full email links.** `/webview on` adds a link to each message, for long emails or ones that are mostly images. The copy is encrypted with a key that's only in the link, and it's deleted after 7 days. This needs `PUBLIC_URL` to be set.

**Web inbox.** Read and manage your mail in a browser, signed in with Discord. Stored mail is encrypted, but whoever runs the deployment holds the key and can read it. It needs an R2 bucket and two secrets. [Set it up](docs/configuration.md#the-web-inbox).

![The web inbox, with sample mail](docs/images/web-inbox.png)

**Status page.** Your Worker's address shows running totals, also available as JSON at `/counters`. It never shows addresses or owners.

## Limits

| | |
|---|---|
| Active addresses | 5 per person. Change it with `MAX_ACTIVE_ADDRESSES`. |
| Message length | 1,500 characters on Discord, 3,500 on Telegram and Slack. The rest is attached as a file. |
| Attachments | 25 MB per email on Discord, 50 MB per file on Telegram and Slack. |

Every setting is in [Configuration](docs/configuration.md).

## Working on the code

```bash
npm install
npm test
npm run typecheck
```

[Architecture](docs/architecture.md) explains how the code is organized.

## License

MIT. See [LICENSE](./LICENSE).

<div align="center">

[![Built with Cloudflare](https://workers.cloudflare.com/built-with-cloudflare.svg)](https://cloudflare.com)

</div>
