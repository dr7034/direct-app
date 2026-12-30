# Direct

A working local prototype of the Scottish property sale specification, using **Next.js, React, TypeScript, Drizzle and PostgreSQL**, with adapters for **Neon Auth, S3 and Inngest**.

The first build covers one fictional Edinburgh sale. Seller, co-owner, buyer, provider, operations and solicitor workspaces share persistent records and enforce their permissions on the server.

For the engineering handoff, start with [CURSOR_HANDOFF.md](CURSOR_HANDOFF.md).

## Run locally

Use Node 24 (`.nvmrc`) and npm:

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Open <http://127.0.0.1:3009>. The sample database is migrated and seeded on first access. No service credentials or Docker are needed: PGlite runs the same PostgreSQL schema locally in `.data/postgres`. Stop the app before moving or backing up that directory; only one server process should own it.

Changes persist between restarts. The **Sample role** menu switches between eleven fictional participants. The public property page is at `/homes/learmonth-gardens`.

Start at `/register` to create a local profile, or open **Profile & roles** at `/profile` from either workspace. One account can register as a seller, buyer and service provider, each with separate details and permissions. `/register?new=1` also lets you resume saved local profiles. This is a loopback-only preview without password or email verification; real sign-up uses the Neon Auth adapter when configured.

Useful paths to try:

- **Profile & roles:** add buyer search preferences and a private budget; register a provider business and continue to evidence review; or save a seller's property and ownership relationship. A new seller remains pending ownership review and agency instructions, without access to the existing sample sale. Local buyer/provider profiles connect to the fictional case so their workflows can be tried.
- **Home Report review:** upload a searchable PDF or use the clearly labelled fictional test PDF. The case team checks original page images, approves or excludes each candidate passage, and adds anything missed. An owner can publish after the whole report is reviewed. Reports for another property are blocked from publication.
- **Direct at work / Your inbox:** see what is complete, what needs a decision and unanswered questions. Publishing reviewed evidence can answer waiting questions and deliver a private in-app notification.
- **Property record:** inspect source passages, then switch to Case team to review pending facts. Return to a seller to approve the listing preview.
- **Your providers:** compare prices, deliverables and referral payments; authorise a package within the overall budget, confirm appointments, review delivered files, request revisions and approve the agreed invoice.
- **Provider workspace (`/provider`):** switch to Northlight Studio, Frame & Field or Edinburgh Property Media to manage their own quote and assigned jobs. Providers accept or decline, propose appointments, request extra work, deliver files with a licence, and submit invoices after acceptance. Job updates reach the other party’s in-app inbox.
- **Provider onboarding:** choose New provider, submit business details and an insurance evidence reference, then switch to Case team → Case queue to approve or request changes. Only approved providers with current insurance can quote or accept new work. Checks are fictional in the local sample.
- **Viewings:** Sam Taylor can book or reschedule and receives an in-app confirmation. After attendance is recorded, Sam shares feedback; the owners receive it and can deliver a response. Local sample attendance is explicitly labelled.
- **Offers:** submit a buyer proposal, compare seller-visible offers, and choose a preferred formal offer through both owners’ approvals.
- **Agency instructions:** pause the mandate or change limits; queued counters recheck authority before execution.
- **Sale progress:** switch to Demo solicitor to record supported milestones after a preferred offer is approved. The selected buyer gets their own purchase timeline and actions. Chris Evans owns the sample formal offer.

## Checks

```sh
npm test
npm run typecheck
npm run build
```

Husky runs those three commands before each commit. If they pass, the same commit bumps the patch version in `package.json` and `package-lock.json`. `npm ci` installs the hook through the `prepare` script.

The 53 tests use fresh in-memory PostgreSQL instances. Database tests also cover cross-case integrity, relational migration preservation and rollback, migration-history validation and append-only audit history. They cover account registration, multiple profiles, ownership and identity boundaries, stale profile edits, privacy, role enforcement, co-owner approval, stale decisions, revocation, slot conflicts, atomic rescheduling, idempotency, supplier limits, provider onboarding, assignment privacy, appointment conflicts, scope approvals, delivery revisions, invoice boundaries, PDF extraction/rendering, review/publication, sourced answer delivery, feedback, deadlines and buyer transaction visibility. Browser checks cover desktop/mobile layouts and real form submissions.

Uploaded originals and private page previews live in `.data/reports`; extracted pages and review decisions live in PostgreSQL. Both survive restarts. The original is immutable, and downloads stay restricted until publication. Uploaded files are never sent to an external model. Scanned text needs an OCR copy; image-only covers or diagrams can be checked visually with a recorded reason. The included `output/pdf/example-home-report.pdf` is synthetic test data.

Provider deliverables live privately in `.data/provider-files`. PDF, PNG and JPEG uploads are limited to 15 MB per file; a submitted delivery shares only its selected files with the seller and case team. Files are not automatically published on the listing. Invoice approval leaves payment pending. The sample currently supports one photography brief and one quote per provider for the case.

## Connect Neon

The adapters are implemented, but no external account has been provisioned or tested with credentials.

1. Create a Neon database and enable Neon Auth for the intended branch. Configure its allowed application origin.
2. Set `DIRECT_DEMO=0`, `DATABASE_URL`, `MIGRATION_DATABASE_URL`, `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET` and `APP_ORIGIN` in `.env.local` or the deployment environment. Use the pooled database URL for runtime queries and a separate migration connection. The cookie secret must contain at least 32 random characters.
3. Run `npm run db:migrate` against the intended database. Migrations do not run implicitly against remote databases.
4. Provision real cases and verified memberships through the next onboarding increment. Neon sign-in identifies an account and leads to `/profile`; seller, buyer and provider registration records do not grant live case access. Activation must link the registered profile to an independently verified membership. The browser currently targets case `learmonth`; the services and schema support explicit case scope. The seed command intentionally refuses remote databases.

`/auth/sign-in` and `/auth/sign-up` use Neon Auth. Setting a remote database URL disables the local persona system. Live mutation endpoints remain gated pending verified agency authority and the required staff authentication controls. This is a local workflow prototype, not a live agency deployment.

## Remaining integrations

Local PDF ingestion, review, publication and in-app delivery work. **Ask Direct** uses deterministic retrieval of reviewed evidence with original PDF page references; unanswered questions stay open for a sourced case-team reply. It does not use an AI model. S3 signing and an Inngest endpoint are present; production file storage/scanning, OCR, external provider calendars, payments, emails/SMS, portal feeds and formal solicitor submissions remain unconnected.

See the [database model, migrations and recovery guide](docs/DATABASE.md) and [implementation details and next increments](docs/IMPLEMENTATION.md).
