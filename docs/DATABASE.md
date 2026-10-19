# Direct database

Direct uses PostgreSQL with Drizzle migrations. The local app runs PostgreSQL through PGlite; the Neon adapter uses the same schema through `pg`. The relational foundation has 33 tables and separates accounts, role identities, properties, sale cases and provider businesses. Domain services accept a case ID; the current browser routes still open the fictional Learmonth case.

## Core relationships

```mermaid
erDiagram
    accounts ||--o{ actors : owns
    accounts ||--o{ account_registrations : registers
    actors ||--o{ memberships : participates
    cases ||--o{ memberships : grants_access
    memberships ||--o| case_owners : approves_decisions
    properties ||--o{ cases : marketed_through
    actors ||--o| buyer_profiles : buyer_identity
    buyer_profiles ||--o{ saved_homes : saves
    properties ||--o{ saved_homes : shortlisted
    cases ||--o{ slots : offers_viewings
    slots ||--o{ bookings : reserved_in
    buyer_profiles ||--o{ bookings : books
    buyer_profiles ||--o{ offers : proposes
    cases ||--o{ offers : receives
    actors ||--o| providers : operates
    providers ||--o{ quotes : quotes
    cases ||--o{ quotes : commissions
    quotes o|--o| orders : authorises
    orders ||--o| service_jobs : executes
    properties ||--o{ documents : evidenced_by
    documents ||--o| reports : parsed_as
    reports ||--o{ report_pages : contains
    report_pages ||--o{ report_findings : supports
    documents ||--o{ facts : sources
```

The diagram shows the principal relationships. Composite foreign keys additionally require related rows to belong to the same case, property, buyer or provider.

| Area | Tables | Responsibility |
| --- | --- | --- |
| Identity | `accounts`, `actors`, `account_registrations` | Contact identity, one role identity per account/role, registration intake and status |
| Sale authority | `properties`, `cases`, `memberships`, `case_owners` | Physical property, individual sale, access and joint decision owners |
| Buyer activity | `buyer_profiles`, `saved_homes`, `slots`, `bookings`, `viewing_feedback`, `offers`, `counter_actions`, `purchase_actions` | Private buyer record, property-specific favourites, appointments, proposals and purchase actions |
| Provider work | `providers`, `quotes`, `orders`, `service_jobs`, `job_updates`, `job_files` | Business approval, priced scope, instruction, execution and private deliverables |
| Evidence | `documents`, `facts`, `reports`, `report_pages`, `report_findings`, `property_questions` | Original document metadata, sourced facts, reviewed pages and follow-up questions |
| Decisions and delivery | `approvals`, `tasks`, `audit_events`, `outbox`, `notifications`, `command_receipts` | Decisions, work queue, durable history, delivery intent, inbox and retry protection |

## Identity and access

An account can own separate seller, buyer and provider actors. Staff and solicitor actors use the same identity model but cannot be created through public registration. Registering a role does not grant access to a sale: a membership connects an actor to a case. Composite keys prevent a registration from claiming another account's actor or a membership from changing that actor's role.

`case_owners` identifies the seller members whose approval is required. It records decision authority in the app, not proof of legal title. Ownership verification, invitations and live case activation remain separate product work. Pending seller registrations from the previous schema can retain a null actor link; new registrations create a role identity without granting case membership.

A buyer profile belongs to the buyer actor across cases. `saved_homes` is keyed by buyer and property, so one favourite no longer means every property. Readiness is not proof of funds. A provider record currently has one lead provider actor; teams and delegated staff need a business-membership table when that workflow is introduced.

Server services enforce visibility and permissions. A foreign key proves a valid relationship, not that the current requester may read it. There are no browser database credentials or Data API routes, and **RLS is not implemented**. Before live activation, provision a restricted runtime role, a separate migration owner, verified case memberships and staff authentication. The runtime role must not own tables, create objects, disable triggers or truncate history. Do not expose the database directly to clients.

## Storage and integrity rules

- Stable opaque text IDs preserve existing records, including Neon identity IDs and prefixed UUIDs. They are never derived from email. Emails have a unique index on `lower(btrim(email))`.
- Property address, measurements, tenure note, sample marker and report dates are typed columns. The property survives successive sale cases. Case columns hold price, listing state, closing deadline, mandate limits and the selected transaction.
- Money is integer pence in `bigint`, bounded to JavaScript's safe integer range at the database boundary. Area uses fixed-precision `numeric(12,2)`. Calendar dates use `date`; instants use `timestamptz` and project to ISO UTC strings. The UI renders Europe/London time.
- Composite foreign keys reject a booking with another case's slot, a buyer without case membership, a preferred offer from another sale, a report for another property, and a service job assigned to a different provider from its order. Feedback must belong to the booking's buyer. Purchase actions must belong to the referenced offer, case and buyer.
- Report pages are individual rows, keyed by report and page number. Findings must point to an existing page. Reviewed pages require a reviewer. Fact citations retain the document ID plus the source name, version, date, page and exact passage as an evidence snapshot.
- Historical orders without a quote can have no provider link. An order with a quote must link to its provider. Amounts cannot be negative, and paid amounts cannot exceed the order total. Invoice approval does not record payment.
- Confirmed viewing slots have an exclusive partial unique index. Notifications deduplicate by case, recipient and key. Command receipts are keyed by case, actor and idempotency key; payload digests detect conflicting reuse.
- Foreign keys use restrictive deletion. There are no broad cascades that silently erase a transaction or its evidence. Account erasure and statutory retention need a deliberate, reviewed retention workflow.
- Audit events reject updates, deletes and truncation through database triggers in migration `0007`. A correction is a new event. This protects application-level history; a database owner can still change schema and triggers, so separate privileges remain necessary.

Indexes support membership lookup, case timelines, buyer/provider activity, source documents and referencing foreign keys. The case-time audit index includes the event ID for deterministic pagination. Application queries still return bounded or case-scoped data; indexes do not replace future pagination and query-plan measurement on representative production volumes.

## JSON policy and extension points

Core identities, ownership, foreign keys, prices, authority limits, dates and report pages are relational. JSON remains for registration intake, evidence warnings, offer and quote terms, approval payloads/votes, provider details, service-job terms/delivery revisions, answer citation snapshots, audit before/after snapshots and receipt results.

These objects have different lifecycles. Audit snapshots are append-only; provider details, approval votes and job details remain mutable aggregates controlled by versioned domain commands. Their internal links are not all enforced by foreign keys. Introduce child tables when a field becomes independently queried, assigned, scheduled or amended—for example provider team memberships, service offerings, appointment revisions, delivery-file associations or individual approval votes. Do not place new authoritative entity references in arbitrary JSON merely to avoid a migration.

`src/lib/db/records.ts` projects relational rows into workflow records. This keeps UI/domain shapes stable while storage changes. Services take `caseId` explicitly, with the existing sample as a compatibility default. Tests exercise two properties with shared actors. A multi-property selector, search/matching, verified onboarding and route-level case selection remain to be built.

## Commands and concurrency

A command rechecks membership, locks the case, checks the receipt and expected versions, then writes state, audit, delivery intent and inbox rows in one transaction. Buyer-profile edits also lock the shared buyer profile so edits from two cases cannot overwrite one another. Provider commands lock the provider after the case; cross-case appointment checks therefore serialize against the provider's work. Preserve this lock order in new commands.

Account commands lock the account. Local registration locks the sample case before the account when it grants sample membership. Optimistic versions reject stale forms. Retries reuse the original idempotency key; unrelated commands need new keys.

## Migrations

| Migration | Change |
| --- | --- |
| `0000`–`0003` | Existing workflow, evidence, provider and account schemas |
| `0004_relational_foundation` | Typed property/case/source fields; actors, decision owners, saved homes and report pages; scope backfill and constraints |
| `0005_report_page_integrity` | Finding-to-page foreign key and review checks |
| `0006_relational_constraints` | Buyer/provider role constraints, provider assignment on orders, amount bounds |
| `0007_audit_history_guard` | Append-only audit triggers |

Migrations `0004` onward expand nullable columns, backfill existing records, validate constraints, and only then remove replaced JSON fields. Ambiguous legacy favourites or receipts abort instead of guessing their case. Drizzle runs pending PostgreSQL migrations in a transaction; the rollback test checks that failed backfill leaves both records and migration history unchanged.

`verifyMigrationHistory` checks every applied migration's timestamp and content hash against the repository before applying new migrations. Never edit an applied migration. Add a forward migration and review generated SQL, especially constraints, renames and backfills.

```sh
npm run db:generate
npm test
npm run typecheck
npm run build
```

Remote migration is explicit: `npm run db:migrate` requires `MIGRATION_DATABASE_URL`. It uses a dedicated connection, a session advisory lock and a 10-second lock timeout. Another migration causes a fail-fast result. Use a direct or session-capable migration connection; transaction pooling cannot preserve a session advisory lock. Runtime queries use `DATABASE_URL`; remote migrations and seeding do not run on app startup. No Neon database has been migrated or provisioned by this local work.

For large production tables, plan separately for backfill batches, concurrent index creation, lock budgets and compatible application releases. The current transactional upgrade has been rehearsed against the small saved local dataset; it is not an online migration plan for a large live service.

## Local backup, rehearsal and restore

Only one process may open a PGlite directory. Stop the app and any database scripts before copying it. Back up the database **and** report/deliverable files together. The local session secret is also needed to preserve saved sessions. Backups contain private data and stay in the ignored `.data` directory; do not commit or share them.

```sh
mkdir -p .data/backups
# With the app stopped; choose a new backup name each time.
tar -czf .data/backups/direct-before-upgrade.tar.gz \
  -C .data --exclude=backups postgres reports provider-files session-secret

# Rehearse the 0004 upgrade on a NEW directory extracted from a pre-0004 backup.
mkdir -p .data/relational-rehearsal
tar -xzf .data/backups/direct-before-upgrade.tar.gz -C .data/relational-rehearsal
node --import tsx scripts/verify-relational-migration.ts \
  --database-dir="$PWD/.data/relational-rehearsal/postgres"
```

The verification script compares every original row value with its reconstructed relational representation, including JSON decisions and source text. It reports counts without printing private data. It is specifically for the upgrade from `0003`; use migration-specific assertions for later changes. After a successful rehearsal, the stopped original database can be upgraded and verified with the same command using `.data/postgres` and the explicit `--apply-to-local` flag. The normal local app also checks and applies pending migrations on startup.

To restore, stop all database processes, extract the matching backup into a new directory, and move the current `postgres`, `reports`, `provider-files` and `session-secret` entries into a separate recovery directory. Move the extracted entries into `.data` together. Never extract over an open or partly restored database. Use the application revision and migration files that match the backup; the current app may immediately migrate an older restored database. Rehearse the restored copy and check the listing, roles, private report and provider job before resuming work. Keep the recovery copy until validation completes.

The task's pre-upgrade backup is `.data/backups/pre-relational-foundation-20261016.tar.gz`. The rehearsal verified all **502 original rows across 29 tables**, with **43 report pages** and **two saved homes** mapped to new relations. The final schema has 33 tables. Restore and upgrade verification are part of the change, not inferred from a successful empty-database migration.

## Verification

Database tests deliberately submit invalid account-role links, cross-case records, nonexistent report pages, mismatched provider assignments, invalid money/dates and duplicate normalised emails. Two-case tests exercise scoped receipts, inboxes, questions, evidence, provider jobs and favourites, plus competing edits to a shared buyer profile. Migration tests start from populated `0003` data, compare retained values, rerun migrations, reject changed migration history and prove transactional rollback. Audit tests attempt update, delete and truncate. Fact-review tests cover the existing correction state and prevent a shared property’s review from resolving another sale’s task.

These checks supplement the existing account, seller, buyer, evidence and provider workflow suite. Neon credentials, authentication callbacks, production grants, operational backups and external storage still require environment-specific verification.

Design references: [PostgreSQL constraints](https://www.postgresql.org/docs/18/ddl-constraints.html) and [Drizzle indexes and constraints](https://orm.drizzle.team/docs/indexes-constraints).
