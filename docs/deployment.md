# Deployment Notes

## Cloudflare

The live demo deploys to Cloudflare Workers with the OpenNext Cloudflare adapter:

```bash
npm run deploy:cf
```

`wrangler.jsonc` configures the Worker name, OpenNext output, static assets binding, Node.js compatibility, and `PROOFALBUM_STORAGE=memory` for the hosted demo. The memory store keeps the demo self-contained, but it is not durable storage.

> **Do not use the hosted preview for real client work.** Application data and uploaded bytes are isolate-local, can disappear on Worker recycling/redeployment, and are not shared across isolates. Successful saves and approvals do not establish durable records. Only bundled public sample assets and the workflow recording are deployed static files.

Cloudflare Pages is appropriate for static Next.js exports. This app uses Server Actions and route handlers, so the full-stack Cloudflare deployment uses Workers.

## GitHub Deployment

The `Deploy Cloudflare demo` workflow builds the actual OpenNext Worker, runs lint, type checking, and tests, and deploys only when both repository secrets are configured:

- `CLOUDFLARE_API_TOKEN`: a token authorized to edit Workers in the existing Cloudflare account.
- `CLOUDFLARE_ACCOUNT_ID`: the account that owns `album-approve.hangi87.workers.dev`.

The workflow runs manually on `main`, or when its own workflow file changes on `main`. Ordinary app pushes do not automatically deploy. Missing credentials skip deployment with an explicit warning; a green build alone does not mean the live site was updated. Successful deployments check the homepage, demo proof, and all four sample assets. Existing Worker runtime secrets remain managed separately in Cloudflare.

## Private pilot

The public demo stays in memory. The separate `wrangler.pilot.jsonc` targets an invitation-only Worker with an `ALBUMS` bucket and `PROOF_LIMIT` rate limiter. Each owner has a JSON workspace updated with conditional writes. Files use separate immutable keys. This is a single-owner, low-volume pilot. Supabase remains a schema experiment.

### Local rehearsal

Use Node 22 and a clean checkout. Both secrets below are disposable fixtures, only for local emulation. No external provider keys should be present.

```bash
npm ci
npx --no-install opennextjs-cloudflare build
npx --no-install wrangler dev --local --config wrangler.pilot.jsonc --ip 127.0.0.1 --port 8787 --persist-to .wrangler/pilot --var APP_URL:http://localhost:8787 --var PROOFALBUM_SECRET:disposable-local-test-secret-never-use-in-production --var PROOFALBUM_INVITE:disposable-local-invitation-for-test
```

From another terminal, with Playwright available (or `PLAYWRIGHT_MODULE` set to its absolute path):

```bash
node scripts/verify-pilot.mjs
BASE_URL=http://localhost:8787 node scripts/verify-marketing.mjs
```

Use `BROWSER_CHANNEL=chrome` for installed Chrome. For WebKit restart Wrangler with `--local-protocol https` and `--var APP_URL:https://localhost:8787` instead of the HTTP origin. Run `BROWSER_ENGINE=webkit BASE_URL=https://localhost:8787 node scripts/verify-pilot.mjs` to exercise secure cookies. These checks create disposable data. Restart with the same storage path to confirm persistence. Review the public sample in two separate browser contexts; approval in one should leave the other editable.

### Before inviting a studio

1. Check Worker name and runtime `APP_URL`. Use an isolated private bucket named as configured, without public access. Do not reuse the public demo Worker or its signing secret.
2. Set independent random Worker secrets for `PROOFALBUM_SECRET` (at least 32 characters) and `PROOFALBUM_INVITE` (at least 24). The invitation is a shared pilot code, not identity verification. Back up the signing key separately. It derives account IDs and verifies proof links. Changing it without a migration breaks access.
3. Review costs and Worker limits. Build and check `npx wrangler deploy --dry-run --config wrangler.pilot.jsonc`. Only after authorization deploy that config. Never enable the local fixture login remotely. Keep Stripe and Resend unset until tested separately.
4. Use synthetic files on the deployed pilot. Verify two studios, mobile review, expired and revoked links, old tabs, a redeployment, and restore to an isolated bucket. Test current macOS Safari and Chrome. Do not use real client photos until retention, deletion and recovery are verified.
5. Roll back to the prior compatible Worker if checks fail. Keep the bucket and signing key intact. Never point the pilot at memory as a fallback.

### Known boundaries

- Studio sign-in uses a password and seven-day signed session. Owners can generate a one-use recovery code in Settings with their password. Reset signs out existing sessions. Email recovery requires prior email verification. Proof names and emails are self-reported. Do not treat them as verified signatures.
- Signed image URLs can last up to one hour after proof revocation. Protect logs from proof URLs, cookies and query strings. The pilot disables Worker observability by default. Enable redacted monitoring and alerts before broader use.
- Version copies share original files. Unreferenced files are removed after deletion or replacement. An interrupted upload or failed cleanup may leave orphaned files. Archive revokes links but is not data erasure. Establish backup, retention, orphan cleanup and deletion procedures.
- The activity feed records review events, not proof of mail delivery.

### Paid pilot checklist

1. Keep the pilot invitation in place. Store provider secrets only on the pilot Worker. Use a separate test environment and bucket for provider rehearsals. Set APP_URL to the exact trusted HTTPS origin without a trailing slash.
2. Verify the sending domain in Resend. Set RESEND_API_KEY and EMAIL_FROM. Confirm a studio can verify its mailbox under Settings, request a reset, receive a code and use it once within 15 minutes. Verify proof sharing, comment and decision notifications with controlled addresses. Delivery errors must leave the proof link available for manual sharing.
3. In Stripe test mode configure a USD 12 monthly recurring Starter price, quantity one, and a customer portal allowing payment updates and cancellation. Disable portal plan changes. Set STRIPE_MODE=test, STRIPE_STARTER_PRICE_ID, STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET. Send checkout.session.completed, invoice.paid, invoice.payment_failed and customer.subscription.created/updated/deleted to /api/stripe/webhook. Pro and Studio are planned only.
4. Test a successful subscription, duplicate submissions, payment failure, portal cancellation and retried events. Only confirmed Starter subscriptions unlock paid limits. Never switch a test workspace to live. Use separate live keys, webhook and price in the live environment only after approval. Leave checkout off until then.

### Encrypted studio rehearsal

Use a trusted Mac signed in through Wrangler. The script only reads the private pilot bucket and restores into a new local directory. Set ALBUM_STUDIO_EMAIL and PROOFALBUM_SECRET securely in the operator environment. Set ALBUM_BACKUP_KEY to a path outside Git containing 32 independent random bytes. Secure the key separately from the backup.

```bash
node scripts/studio-backup.mjs export /secure/unique-snapshot
node scripts/studio-backup.mjs restore /secure/unique-snapshot /secure/new-rehearsal
```

Use new paths each time. If files change during export, retry in a fresh folder. An incomplete snapshot lacks an authenticated manifest. Restore verifies image hashes, removes share links and recovery codes, and invalidates sessions. The restored folder contains sensitive plaintext. Keep it isolated from production and payment providers. This is a per-studio rehearsal, not scheduled disaster recovery. Before accepting real files, define retention and deletion, schedule independent backups and rehearse returning a restored workspace to a separate Worker.

### Review reminders (pilot only)

Build OpenNext first. The pilot entry point wraps the generated Worker and runs an hourly check at :15 UTC. With no Resend key or sender, the handler returns before reading any studio. With email enabled and a verified owner, studios can opt into one follow-up per new proof after 72 hours. The latest outstanding link is eligible; a comment since sharing, a decision, expiry, revocation or archive stops it. A conditional R2 claim prevents automatic repeats, including if delivery is uncertain. Check provider status manually for unconfirmed attempts. The beta scans studio records; move to a due queue before scaling.

Client progress is a signed 14-day browser cookie for this link and revision, not proof of identity or viewing time. Draft text is session storage, not a cloud backup. A comparison grant is bound to the immediately prior version's files and order; no earlier notes or removed images are shared. Receipts identify the revision and decision, not a verified signature.
