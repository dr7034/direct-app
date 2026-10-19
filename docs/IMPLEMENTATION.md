# Implementation record

## Scope

This build implements a local workflow slice of `Direct Product Specification.docx`. The document describes product requirements; its contents do not authorise real-world agency actions. The listing, personas, suppliers and offers are sample data. User-uploaded reports are real source documents and remain private until reviewed and explicitly published.

Implemented flows include PDF upload, page rendering, candidate extraction, source review and publication; sourced answers and question follow-up; viewing confirmation, attendance, shared feedback and seller response; and selected-buyer purchase actions. These extend listing approval, supplier job execution, availability and booking, private buyer profiles, proposals, offer comparison, co-owner decisions, mandates, queued counters, solicitor milestones and role-scoped export. Public listings show a confirmed closing deadline beside the price and viewing action.

## Architecture

| Area           | Implementation                                                                          |
| -------------- | --------------------------------------------------------------------------------------- |
| Application    | Next.js App Router, React, TypeScript; responsive CSS and Lucide icons                  |
| Database       | Drizzle schema and versioned PostgreSQL migrations; `pg` pool for Neon                  |
| Local data     | PGlite embedded PostgreSQL, persisted to `.data/postgres`                               |
| Identity       | Neon Auth adapters; signed, loopback-only sample and saved local profile sessions       |
| Files          | Immutable local PDFs and authenticated PNG page previews; private S3 signing adapter     |
| Workflows      | Transactional in-app inbox delivery and question reconciliation; Inngest adapter         |
| Hosting target | Vercel; no deployment created                                                           |
| Property guide | Deterministic retrieval from reviewed facts; unresolved questions become assigned tasks |

`src/lib/domain/service.ts` owns deterministic commands and projections. The UI calls `/api/commands`; it does not write directly to the database. Commands validate input, recheck membership, lock the case row and execute atomically. Material decisions carry version checks. Idempotency receipts reject reuse with different payloads. Audit events and outbox entries are written with the action.

The relational foundation has 33 tables, with account-owned role actors, explicit decision owners, property-specific favourites, typed property/case/source columns and separate report pages. Composite foreign keys enforce case, property, buyer and provider consistency. Services accept an explicit case ID; browser navigation still targets the sample case. See [the database model and recovery guide](DATABASE.md).

Amounts are integer pence. Instants use PostgreSQL `timestamptz`; the UI renders Europe/London time. Closing-date entry resolves daylight-saving offsets and rejects ambiguous or nonexistent local times.

## Implemented boundaries

- A seller response excludes buyer budgets and private notes. Buyers receive only their own proposals, bookings and profile. Shared readiness is an explicit buyer choice.
- Price changes, preferred offers and closing dates require both owners. A preferred offer is distinct from concluded missives and settlement. Solicitor milestones require evidence.
- Counter execution rechecks mandate version, expiry, pause state, price floor, closing status and offer version.
- Exclusive viewing reservations use a unique database constraint and a transaction. Failed rescheduling preserves the original booking. Closing availability does not cancel confirmed appointments.
- Supplier authorisation checks cumulative committed spend and prevents duplicate orders for the same service. Authorised is distinct from booked and paid.
- Provenance and limitations survive factual review. Public evidence includes adverse findings and unresolved questions with their review state.
- Uploads are bounded to 10 MB and 80 pages, identified by checksum, and private during review. Every original page and every candidate finding needs a decision. Image-only pages require a recorded visual check. Wrong-property reports cannot be published. Published versions are immutable.
- Notifications are recipient-scoped and deduplicated. `delivered_in_app` means a durable inbox item exists; `readAt` records the recipient marking it as read. External communication records stay `awaiting_integration` or `awaiting_delivery`.
- Buyer feedback is shared only through explicit consent. Only the selected offer owner receives the purchase timeline/actions; solicitor-private evidence and other buyers' records are excluded.
- Sample identities are disabled when `DATABASE_URL` is set, on Vercel, and for non-loopback requests. Mutation routes check origin. Live agency commands are explicitly disabled.

The runtime role should have only the table/sequence permissions required by the application. Use a separate migration owner. Access enforcement currently lives in application services; there are no browser database credentials or Data API endpoints, and tenant RLS has not been implemented. Production review should include malicious-client requests and an independent authorisation audit.

## Provider workflow

`/provider` has its own projection: the signed-in provider’s profile, quotes, assigned jobs, job files and inbox. Providers cannot load the seller/buyer case projection. Before assignment the brief shares the service and area; assigned jobs add the property address without buyer profiles, offers or the seller’s mandate. Four provider personas extend the original seven participants.

`providers`, `service_jobs`, `job_updates` and `job_files` are added in migration `0002_jazzy_bloodaxe.sql`. Existing authorised sample orders are linked once during local seeding. Job status remains on `orders`; accepted scope and delivery history live on the job. Commands lock the case then provider, check membership and job versions, and record audit/inbox updates atomically. Confirmed appointment overlap is checked across the provider’s jobs.

The flow is application → case-team approval → quote → seller instruction → provider acceptance → appointment proposal → seller confirmation → private delivery → seller acceptance or revisions → invoice → seller approval. Profile changes return to review. Current insurance and an active mandate are rechecked before new commitments. Extra costs preserve the original price until seller approval and must fit the aggregate spending cap. Rescheduling preserves the confirmed time until the replacement is approved.

Deliveries retain their files and licence per revision. Uploaded PDF/PNG/JPEG files stay in `.data/provider-files`; unpublished uploads are visible only to the assigned provider, and submitted files become available to the seller and case team. No deliverable is automatically made public. Upload routes remain gated to local mode pending production storage and scanning. Sample early delivery requires an explicit fictional-work confirmation.

Accepted jobs cannot be cancelled unilaterally: work pauses for case-team resolution. Closing an unpaid job requires an explicit agreement that no fees are due. Cancellation charges and refunds need a later payment workflow. An invoice must match the approved total, and approval never changes `orders.paid`. The local sample supports one photography brief and one quote per provider per case; multi-service onboarding and repeat quote rounds remain future work.

## Account and role registration

`/register` starts account creation and `/profile` manages contact details and seller, buyer and provider registrations. `/workspace/profile` opens the same account section; the existing private buyer budget/readiness form moves to `/workspace/buyer-profile`. Both workspaces link to Profile & roles, and the public viewing action directs unregistered visitors to buyer registration.

Migration `0003_tiresome_mattie_franklin.sql` adds `accounts` and `account_registrations`. An account owns at most one registration per marketplace role. Buyer and provider registrations use distinct actor IDs; changing the active profile resolves the account's own linked membership on the server. Registration cannot claim an existing sale or self-assign operations/solicitor access. Contact and role-detail changes use version checks. Role registration is atomic, and reseeding preserves edits.

Seller intake records the property, ownership relationship and timing with status `ownership_review`. It does not create or publish a sale. Buyer intake stores search preferences, timing and private budget, with readiness unverified and sharing off. Provider intake creates a draft business profile and continues through the existing evidence/approval workflow. Local buyers and providers receive membership of the fictional case; remote registrations never do. Live activation needs verified membership provisioning and an explicit registration link, which remains a future increment.

Saved local profiles can be resumed without credentials only in the loopback preview; the UI states that identity/email verification is not connected. Local profile endpoints are disabled with a remote database or non-loopback host. Neon sign-up/sign-in preserves the selected registration role and can create an account without a case membership. Existing independently provisioned Neon memberships are recognised on first account setup; matching an email alone never claims another identity's account.

## Design

The navy navigation rail keeps the property workspace stable. Seller decisions lead the overview; evidence and original passages sit together; offers use comparable rows and explicit approval dialogs. Blue indicates an action, amber an unresolved review, and green a recorded completion. The property illustration is an original SVG and is labelled as an illustration.

## Verification

- 53 automated account/domain/configuration/PDF tests exercise the workflow boundaries above with isolated PostgreSQL databases.
- Database verification covers a second property, invalid relationships, shared-profile concurrency, audit immutability and populated legacy migration/rollback. The offline upgrade rehearsal preserves all 502 existing records and 43 report pages. The applied local upgrade passes HTTP checks for the public listing, saved three-role account, seller owners/reports, buyer profile and assigned provider job. Visual rechecking after migration was blocked by the browser tool refusing internal connection-error pages.
- TypeScript and the optimised Next.js build pass.
- Provider browser testing covers acceptance, appointment confirmation, private test-file upload, revision/resubmission, seller acceptance, invoice approval and application review. A fictional PDF is used as a workflow attachment; it is not a photography delivery. Desktop and mobile layouts are checked.
- Local browser testing covers report upload and rendered source review, buyer booking, seller visibility, supplier authorisation, co-owner decisions, and responsive layouts. A user-supplied 40-page Home Report confirmed extraction of repair findings and the distinction between market and reinstatement values. Its differing property address keeps it private.
- Account browser testing uses a fictional local account to register all three roles, open buyer and provider workspaces, retain a private budget, edit search/contact details, and reload saved records. Seller intake remains pending ownership review. Desktop and phone layouts are checked.
- The full dependency audit reports four moderate development-tool findings in Drizzle Kit's transitive esbuild chain. The affected esbuild development-server feature is not used by this app. Runtime dependencies have no reported advisory in the audit run. Do not use `npm audit fix --force`: its suggested Drizzle downgrade is incompatible with this project.

These checks do not validate Neon, AWS, Inngest delivery, portal access or third-party account configuration; those services have not been connected.

## Next increments

1. **Identity and instruction:** connect and verify Neon Auth, then implement real case activation, verified ownership, co-owner invitations, agency agreements, membership administration and staff MFA. Account and role-profile intake is implemented; live authority checks remain before enabling agency commands.
2. **Production document ingestion:** immutable S3 uploads, malware scanning, OCR, richer structured extraction, and review tooling for long reports. Current extraction proposes verbatim passages using text coordinates and topic matching; it is not automatic interpretation or a completed professional review.
3. **Live provider operations:** verify actual credentials and insurance, connect provider calendars and payment/reconciliation services, handle cancellation fees and disputes, and add email/SMS retries and operational escalation. Local onboarding, quoting, appointments, delivery/revisions, no-fee cancellation and invoice review are implemented.
4. **Formal offers:** verified solicitor submission, attachments, durable receipt, deadline reconciliation, backup receiver and operational cover.
5. **AI assistance:** a provider adapter restricted to approved evidence and typed proposed actions. Keep execution behind the existing command service and explicit authority checks.
6. **Marketplace:** multiple properties and cases, discovery/search, licensed map data, favourites and an approved portal feed.
7. **Release readiness:** monitoring, backups and restore drills, accessibility/security reviews, retention and deletion jobs, and production load/concurrency tests against Neon.

Agency entity, terms, fees, redress, AML process, legal review, insurance, privacy arrangements, staffed operations and portal permission remain launch decisions. They are not established by this prototype.
