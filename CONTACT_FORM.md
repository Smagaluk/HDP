# HDP contact form — deployment and testing

The public form posts JSON to `/api/contact`. The server validates the inquiry and calls the Resend transactional email API, using server-side environment variables. Success is shown only when Resend accepts the message and returns a message ID. A provider acceptance does not by itself prove mailbox delivery.

## Email configuration

1. Use the HDP Vercel project and provision Resend (or connect an existing Resend account). Use a sending-only API key restricted to the sender domain where available.
2. Verify a domain you own in Resend. A dedicated sending-only subdomain such as `notifications.hrtgdev.com` is recommended so existing Microsoft 365 incoming mail records, including the MX record and aliases, are untouched. Apply only the exact DNS records required by Resend for that subdomain.
3. In Vercel Project Settings → Environment Variables, set:
   - `RESEND_API_KEY` — the secret sending-only key; never commit it.
   - `CONTACT_FROM_EMAIL` — a verified sender, e.g. `HDP Website <website@notifications.hrtgdev.com>` (only after that domain is verified).
   Select Preview first; after testing, set the same values for Production and redeploy. Do not use `NEXT_PUBLIC_` for credentials.
4. Recipient is always `info@hrtgdev.com`, the Microsoft 365 alias for Ben Smith. Visitors' email addresses are reply-to addresses, never sender or recipient overrides.

## Testing

```sh
node --test tests/contact.test.js
npm ci
npm run build
```

CI runs the tests, production build and project data verification from the feature branch; tests mock the provider and never send email. Once the Preview environment is configured, submit one clearly labeled test via the Preview contact page. Confirm the provider's delivery event **and** receipt in the HDP mailbox (including junk folder if needed). Repeat one controlled production delivery test after merge and deployment.

## Safeguards and operations

- Fixed destination; plain text emails; server-side validation; body-size limit; same-origin check; hidden spam-trap field; idempotent retries; short provider timeout; honest client error state.
- In-memory throttling provides limited burst protection per server instance, not a shared or durable rate limit. Add a Vercel Firewall rate-limit rule for POST `/api/contact` if persistent abuse occurs.
- The received mailbox message is the inquiry record. Resend's send history is supplemental, subject to its retention settings; no public storage of visitor messages and no independent database or long-term archive.
- Monitor provider delivery and bounce events, and contact the listed alias directly if the form cannot send. The server logs only coarse failure reasons/statuses, never inquiry content or credentials.
