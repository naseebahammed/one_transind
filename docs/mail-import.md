# Mail import

Reports mailed to the reports mailbox are loaded by `/api/mail-import` (rules in `lib/mail-rules.ts`). Admin > Mail import shows what could not be read or mapped and has a "Check mail now" button.

## Automatic run (Docker)

`docker-compose.yml` starts a second container, `mail-import`, next to the app. It runs `scripts/mail-import-tick.mjs`, which calls the app every 5 minutes with a secret key, so nobody has to be signed in.

1. Put these in `.env.local` on the server (never in code): `MAIL_IMPORT_TOKEN` (32 or more random characters) and the `MAIL_TENANT_ID`, `MAIL_CLIENT_ID`, `MAIL_CLIENT_SECRET` and `MAIL_MAILBOX` settings.
2. `docker compose up -d --build`
3. Watch it with `docker logs -f one-transind-mail-import`. It prints each loaded, failed and marked-read mail.

The call has to come from outside the app: the app's data layer only works inside a web request, so a timer inside the app fails. Only one request is let through without a sign-in: a POST to `/api/mail-import` carrying the exact key (see `proxy.ts` and `lib/mail-token.ts`). Without the key set, that door stays closed.
