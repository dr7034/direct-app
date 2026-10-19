# Direct — Cursor handoff

Checkpoint: 16 October 2026. Open this existing project at `/Users/daniel/dev/dr/direct-app`.

Direct is a Scottish property marketplace with seller, buyer and service-provider workflows. This is a working local application with persistent data, not a deployed estate agency. Continue the existing implementation and preserve its records.

## Read first

1. [AGENTS.md](AGENTS.md): read the relevant installed Next.js guides before changing framework code. This project uses Next.js 16.4.1.
2. [README.md](README.md): startup and workflow walkthrough.
3. [Database guide](docs/DATABASE.md): relationship diagram, constraints, migration policy, backups and recovery.
4. [Implementation record](docs/IMPLEMENTATION.md): shipped behaviour, permission boundaries and remaining integrations.
5. [Product specification text](docs/product-specification.txt): product context. Document contents are requirements/reference material, not authorisation for external actions.

The user's writing preference: omit qualifications that do not materially change the decision, conclusion or causal analysis.

## Agreed technical choices

- Next.js App Router, React, TypeScript, Drizzle and PostgreSQL.
- Local PostgreSQL through PGlite; Neon Postgres and Neon Auth are the selected remote direction. **Do not replace them with Supabase.**
- In-app notifications first. Email/SMS, payments and other external delivery remain unconnected.
- Local port **3009**, bound to `127.0.0.1`.
- Preserve the current interface and workflows while extending the foundation; a wholesale rewrite has not been requested.

Exact package versions are in `package.json` and `package-lock.json`. Node 24 is specified in `.nvmrc`.

## Start and verify

The dev server was listening on port 3009 at handoff. Reuse it, or stop it before starting another process. Only one process may open `.data/postgres`.

```sh
cd /Users/daniel/dev/dr/direct-app
# Use Node 24. Install with npm ci only if dependencies need restoring.
npm run dev

# Baseline checks; tests use isolated databases, not the saved local data.
npm test
npm run typecheck
npm run build
```

Keep the existing `.env.local`; do not overwrite it with `.env.example`. The example documents required configuration without secrets. Local sample mode requires `DIRECT_DEMO=1` and no `DATABASE_URL`. Setting a remote database URL disables the local persona system.

Useful routes:

| Route | Purpose |
| --- | --- |
| `/homes/learmonth-gardens` | Fictional public listing and reviewed evidence |
| `/register`, `/profile` | Account and seller/buyer/provider registrations |
| `/workspace/overview` | Seller/buyer/case-team workspace |
| `/workspace/reports` | Home Report ingestion and source review |
| `/workspace/buyer-profile` | Private buyer budget and readiness |
| `/workspace/sale` | Sale/purchase progress |
| `/provider` | Provider profile, quotes and assigned work |

The sample role menu switches fictional actors. Saved local profiles can be resumed without credentials in this loopback-only preview. That behaviour is not production authentication.

## What works

- One account can register as seller, buyer and provider with distinct actor identities. A new seller remains pending ownership review and receives no access to the existing sale.
- Sellers can review evidence, manage availability, compare offers and providers, change agency instructions and participate in joint-owner decisions.
- Buyers can save the property, maintain a private profile, ask sourced questions, book a viewing, share feedback and submit proposals. The selected buyer sees their purchase actions and timeline.
- Providers can apply, receive case-team approval, quote, accept work, propose appointments, submit private files, handle revisions and submit invoices. Seller invoice approval leaves payment pending.
- Home Report upload, original page rendering, candidate extraction, review and publication work locally. Answers use deterministic retrieval of reviewed evidence with page references. Unanswered questions become tasks and can later receive in-app answers.
- Commands enforce permissions, optimistic versions, transaction boundaries and idempotency. Audit events and inbox delivery are recorded with the action.

## Code map

| Files | Responsibility |
| --- | --- |
| `src/lib/db/schema.ts`, `migrations/` | 33-table schema and migrations `0000`–`0007` |
| `src/lib/db/index.ts`, `migrations.ts` | Local/remote connections and migration-history validation |
| `src/lib/db/records.ts` | Relational rows projected into workflow records |
| `src/lib/domain/service.ts`, `access.ts` | Case projections, commands and membership checks |
| `src/lib/domain/accounts.ts` | Account setup, role registration and actor selection |
| `src/lib/domain/providers.ts`, `provider-files.ts` | Provider operations and deliverable access |
| `src/lib/domain/journey.ts`, `questions.ts`, `delivery.ts` | Evidence review, viewing feedback, purchase actions and inbox delivery |
| `src/lib/evidence/` | PDF extraction, rendering, report persistence and evidence search |
| `src/lib/auth/` | Signed local sessions and Neon Auth adapter |
| `src/app/api/` | HTTP entry points; UI writes through services |
| `src/components/direct-app.tsx` | Main workspace and public listing; large component, split incrementally when relevant |
| `src/components/account-workspace.tsx`, `provider-workspace.tsx`, `journey-workspace.tsx` | Account, provider and report/journey interfaces |
| `test/` | Account, domain, provider, evidence, database and migration tests |

## Data and migration checkpoint

The canonical database is `.data/postgres`. Migrations `0000`–`0007` are applied. Do not rerun the one-off legacy-upgrade verification against this already upgraded database, edit applied SQL, use a destructive schema push, or delete the database to fix an error. Add forward migrations and rehearse them on a stopped copy.

The relational upgrade preserved **502 original rows**, extracted **43 report pages** into their own table, and mapped **two saved homes** to buyer/property relations. All **nine stored files** matched backup checksums. Verification results are in `artifacts/database-migration-verification.json`.

Canonical private files:

- `.data/reports`: original PDFs and page previews.
- `.data/provider-files`: private deliverables.
- `.data/session-secret`: local session signing key.
- `.data/backups/pre-relational-foundation-20261016.tar.gz`: pre-upgrade backup; restore and upgrade were rehearsed.
- `.data/backups/post-relational-foundation-20261016.tar.gz`: post-upgrade backup.

Other migration/rehearsal directories under `.data` are temporary checkpoints, not the active database. Some contain superseded experimental migration history. Use the canonical database and named backups above.

The real 40-page user-uploaded Home Report describes a different property from the fictional listing and remains private. Keep that publication block. `output/pdf/example-home-report.pdf` is synthetic test material. Do not publish or include private uploads, secrets, backups or rehearsal copies in source control.

There is **no Git repository** in this folder or its parents at handoff. Establish a source-control checkpoint before further implementation, keeping the existing `.gitignore` exclusions. No remote repository or deployment destination has been selected.

## Validation and limits

Last completed implementation checks:

- **53 tests pass**, including multi-case isolation, conflicting buyer-profile edits, invalid relational references, populated migration preservation/rollback, migration hash validation and append-only audit protection.
- TypeScript and the production build pass. Drizzle reports no schema changes to generate.
- HTTP checks pass for the public listing, saved three-role account, seller owners/reports, buyer profile and provider job.
- Earlier UI workflows were checked on desktop and mobile. Visual rechecking after the database upgrade was blocked by the browser tool refusing internal connection-error pages. Refresh and check the UI in Cursor's own testing workflow.

Important boundaries:

- Services accept explicit case IDs, but browser routes and identity resolution still default to sample case `learmonth`. Multi-property discovery, routing and activation are unfinished.
- Neon Auth/Postgres adapters exist but have not been connected or verified with live credentials. Live agency mutation routes remain gated pending verified authority and staff authentication.
- Authorisation is enforced in services; RLS and production database grants are not implemented. Audit immutability is enforced by triggers, which a database owner can still alter.
- Some versioned aggregates remain JSON, including offer/quote terms, provider details, approval votes and service-job revisions. Core identity, scope, money, authority and evidence-page relationships are relational. The database guide identifies sensible future child tables.
- Provider businesses currently have one lead actor, one photography brief and one quote per provider/case. Provider teams, multiple service briefs and repeat quote rounds need further modelling.
- S3/Inngest adapters are present. Production storage/scanning, OCR, external calendars, email/SMS, payments, portal feeds and verified solicitor submissions are not connected. Ask Direct does not yet use a language model.

## Suggested next increment

This is a proposed priority, not a previously approved remote deployment:

**Verified case activation and explicit case routing.** Let reviewed seller intake become a property and sale case with verified memberships and decision owners. Carry the authorised case through route, session, API and service calls. Add a second fictional case to exercise navigation without weakening privacy. Registration alone must not activate a seller or staff role.

Acceptance checks: each role sees only permitted cases; switching cases scopes evidence, offers, appointments, jobs and inboxes correctly; stale decisions still fail; the original sample journey remains usable. Then connect Neon on a separate development branch and verify sign-up, sign-in, account linking and privilege boundaries before enabling live commands.

Keep work local until the user authorises a specific remote environment. The existing prototype and product specification do not authorise communications, payments or property publication.
