# Public API

Your code can create a disposable email address and read the mail it gets. It's free, and you don't need an account or an API key.

Everything lives at this address:

```text
https://api.cindermail.xyz
```

> Just need an address? Get one in your browser on the [free email page](https://cindermail.xyz/mail/).
>
> Want addresses in Discord, Telegram or Slack instead? You don't need this page. Follow the guide for [Discord](discord-adapter.md), [Telegram](telegram-adapter.md) or [Slack](slack-adapter.md).

## How it works

1. **Ask which domains you can use.** They can change, so ask each time instead of saving one.
2. **Create an address.** Pick a name and make up a password. If the name is taken, try another. Keep the password, because it can't be reset.
3. **Sign in.** Send the address and password, and you get back a token. It's what lets you read that address's mail, and it works until you delete the address.
4. **Read the mail.** Ask for the list of emails, then open the one you want.

## Build it with an AI agent

Using Claude Code, Cursor or another AI agent? Paste this in, and change the last line to what you want:

```text
Use the Cindermail public API in my project. Read this page first:
https://cindermail.xyz/docs/public-api.md

It's free and needs no account or API key. Look up the domain each time
instead of saving it, and stay under the limits on that page.

When it's done, create a test address, tell me what it is, and wait for
me to send it an email so we can check that it works.

What I want to build: DESCRIBE IT HERE
```

There's also an [llms.txt](https://cindermail.xyz/llms.txt), a short index of all our docs for AI tools.

## Full example

This does all four steps: it makes an address, waits for one email and prints it. It needs [Node.js](https://nodejs.org) 18 or newer.

Save it as `example.mjs`, open a terminal in the same folder and run `node example.mjs`. Then send an email to the address it shows.

```js
const api = "https://api.cindermail.xyz";

async function call(path, { token, body } = {}) {
  const response = await fetch(api + path, {
    method: body ? "POST" : "GET",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message);
  return data;
}

const [{ domain }] = await call("/domains");
const login = {
  address: `test-${crypto.randomUUID().slice(0, 8)}@${domain}`,
  password: crypto.randomUUID(),
};
await call("/accounts", { body: login });
const { token } = await call("/token", { body: login });
console.log("Send an email to", login.address);

let messages = [];
while (!messages.length) {
  await new Promise((done) => setTimeout(done, 2000));
  messages = await call("/messages", { token });
}
const email = await call(`/messages/${messages[0].id}`, { token });
console.log(email.subject);
console.log(email.text);
```

## Everything you can ask for

The first three need no token. For all the others, send it in a header: `Authorization: Bearer TOKEN`. Send and receive everything as JSON.

| Request | What it does |
|---|---|
| `GET /domains` | Lists the domains you can use |
| `POST /accounts` | Creates an address. Send `address` and `password` |
| `POST /token` | Gets a token. Send `address` and `password` |
| `GET /me` | Shows your address, its `id` and how much space it uses |
| `DELETE /accounts/ID` | Deletes your address and all its mail. Use the `id` from `/me` |
| `GET /messages` | Lists your mail, newest first, 30 at a time. Add `?page=2` for more |
| `GET /messages/ID` | Shows one full email, with `text`, `html` and `attachments` |
| `PATCH /messages/ID` | Marks an email as read. Send `{"seen": true}` |
| `DELETE /messages/ID` | Deletes one email |
| `GET /messages/ID/attachment/FILE_ID` | Downloads an attachment. Each one's `downloadUrl` is in the full email |
| `GET /messages/ID/download` | Downloads the original email as a file |
| `GET /sources/ID` | Shows the original email as text |
| `GET /events` | Sends you new mail as it arrives |

## Get new mail as it arrives

The example above asks for new mail every 2 seconds, which is fine for most things. If you'd rather be told, open `/events` with your token and keep the connection open. Each new email shows up within a few seconds.

The connection closes after about a minute, so open it again when it does. Send the last `id` you received as a `Last-Event-ID` header and you won't miss anything in between. The format is called [server-sent events](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events), and most languages have a library for it.

## Limits

| | Limit |
|---|---|
| Requests | 8 a second for each IP address |
| Mail | Kept for 7 days |
| Storage | 40 MB for each address |
| Addresses | Last until you delete them |

- Names can be 3 to 64 characters: letters, numbers, dots, dashes and underscores. A few, such as `admin`, are reserved.
- Addresses can receive mail but not send it.
- There's also a daily limit on mail across everyone using the API. Normal use won't reach it.
- A deleted address can't be created again, by you or anyone else.

## Errors

Errors come with a `message` that says what went wrong:

```json
{ "code": 422, "message": "address: This address is already used." }
```

| Code | What it means |
|---|---|
| `400` | Something is missing from your request, or it isn't valid JSON |
| `401` | The token or password is wrong, or the address was deleted |
| `404` | There's nothing there, or it isn't yours |
| `422` | That address can't be used. The message says why |
| `429` | Too many requests. Wait 10 seconds, or a minute if you're signing in |
| `503` | No domains are available right now. Try again later |

## Coming from mail.tm

The paths and replies match mail.tm's, so most code should work once you change `https://api.mail.tm` to `https://api.cindermail.xyz`. You'll need to create new addresses, since the domains are different. Live updates also work differently: use `/events`.

Without an `Accept: application/json` header, lists come wrapped in `hydra:member`, the same as mail.tm.

## Before you rely on it

Anyone can use these domains, so some websites will block them. Don't use an address for anything important, because anyone with its password or token can read its mail.

Using the API means you agree to the [terms](https://cindermail.xyz/terms/). The [privacy policy](https://cindermail.xyz/privacy/) explains what's stored.
