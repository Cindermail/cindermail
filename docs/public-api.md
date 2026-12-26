# Public API

Create disposable email addresses and read their mail from your code. Free, with no account and no API key.

Just need an address? Use the [free email page](https://cindermail.xyz/mail/).

```bash
# 1. Get a domain
curl https://api.cindermail.xyz/domains

# 2. Create an address
curl https://api.cindermail.xyz/accounts \
  -H "Content-Type: application/json" \
  -d '{"address": "you@DOMAIN", "password": "secret"}'

# 3. Get a token
curl https://api.cindermail.xyz/token \
  -H "Content-Type: application/json" \
  -d '{"address": "you@DOMAIN", "password": "secret"}'

# 4. Read your mail
curl https://api.cindermail.xyz/messages \
  -H "Authorization: Bearer TOKEN"
```

Replace `DOMAIN` with the domain from step 1, and `TOKEN` with the token from step 3. Domains can change, so look one up each time. Passwords can't be reset.

## Endpoints

Everything except the first three needs your token.

| Request | What it does |
|---|---|
| `GET /domains` | Lists domains |
| `POST /accounts` | Creates an address |
| `POST /token` | Gets a token |
| `GET /me` | Shows your address and its `id` |
| `DELETE /accounts/ID` | Deletes your address and its mail |
| `GET /messages` | Lists mail, 30 at a time. Add `?page=2` for more |
| `GET /messages/ID` | Opens an email |
| `PATCH /messages/ID` | Marks it as read. Send `{"seen": true}` |
| `DELETE /messages/ID` | Deletes it |
| `GET /messages/ID/attachment/FILE_ID` | Downloads an attachment |
| `GET /messages/ID/download` | Downloads the original email |
| `GET /sources/ID` | Shows the original email as text |
| `GET /events` | Sends new mail as it arrives |

`/events` uses [server-sent events](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events). It closes after about a minute. Connect again with the last `id` in a `Last-Event-ID` header and you won't miss anything.

## Limits

- 8 requests a second for each IP address. Over that, you get a `429`: wait 10 seconds.
- 100 new addresses a day for each IP address.
- Mail is kept for 7 days, up to 40 MB for each address.
- Addresses last until you delete them, and can't be created again after that.
- Receiving only. You can't send mail.

## Using mail.tm already?

Change `api.mail.tm` to `api.cindermail.xyz` and create new addresses. The paths and replies are the same. Only live updates differ: use `/events`.

## Using an AI agent?

Give it this link: `https://cindermail.xyz/docs/public-api.md`

By using the API, you agree to the [terms](https://cindermail.xyz/terms/). See what's stored in the [privacy policy](https://cindermail.xyz/privacy/).
