# Mail import

Reports mailed to the reports mailbox are loaded by `/api/mail-import` (rules in `lib/mail-rules.ts`). Admin > Mail import shows what could not be read or mapped and has a "Check mail now" button.

## Automatic run

1. Put `MAIL_IMPORT_TOKEN=<32 or more random characters>` in `.env.local` (never in code).
2. Register a Windows scheduled task that runs `scripts/mail-import-tick.ps1` every 5 minutes:

```
schtasks /Create /TN "One Transind mail import" /SC MINUTE /MO 5 /F /TR "powershell.exe -NoProfile -ExecutionPolicy Bypass -File D:\Projects\Sheikh\one_transind\scripts\mail-import-tick.ps1"
```

Use `/RU SYSTEM` on the server so it runs without anyone signed in. The script writes loaded, failed and marked-read mails to `mail-import.log` in the project folder.

The call has to come from outside the app: the app's data layer only works inside a web request, so a timer inside the app fails.
