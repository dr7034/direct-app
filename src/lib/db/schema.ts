import {
  pgTable,
  text,
  integer,
  bigint,
  boolean,
  jsonb,
  timestamp,
  primaryKey,
  uniqueIndex,
  index,
  check,
  date,
  numeric,
  unique,
  foreignKey,
  type PgTableExtraConfigValue,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type {
  FactSource,
  OfferDetails,
  QuoteDetails,
  ApprovalDetails,
  Role,
  ProviderDetails,
  ServiceJobDetails,
  AccountRole,
  RegistrationDetails,
} from "../domain/types";
const money = (name: string) => bigint(name, { mode: "number" });
const time = (name: string) =>
  timestamp(name, { withTimezone: true, mode: "string" });
export const accounts = pgTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    phone: text("phone").notNull().default(""),
    authKind: text("auth_kind").$type<"sample" | "local" | "neon">().notNull(),
    activeRole: text("active_role").$type<AccountRole>(),
    version: integer("version").notNull().default(1),
    createdAt: time("created_at").notNull().defaultNow(),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("account_email_normalized_unique").on(
      sql`lower(btrim(${t.email}))`,
    ),
    check(
      "account_auth_kind",
      sql`${t.authKind} in ('sample', 'local', 'neon')`,
    ),
    check(
      "account_active_role",
      sql`${t.activeRole} is null or ${t.activeRole} in ('seller', 'buyer', 'provider')`,
    ),
    check("account_version_positive", sql`${t.version} > 0`),
    check("account_name_present", sql`length(btrim(${t.name})) > 0`),
  ],
);
// A role identity belongs to an account. Case membership grants access separately.
export const actors = pgTable(
  "actors",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id),
    role: text("role").$type<Role>().notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => [
    unique("actor_account_role_unique").on(t.accountId, t.role),
    unique("actor_identity_role_unique").on(t.id, t.role),
    unique("actor_registration_identity_unique").on(t.id, t.accountId, t.role),
    check(
      "actor_role_valid",
      sql`${t.role} in ('seller','buyer','provider','operations','solicitor')`,
    ),
  ],
);
export const registrations = pgTable(
  "account_registrations",
  {
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id),
    role: text("role").$type<AccountRole>().notNull(),
    actorId: text("actor_id").unique(),
    status: text("status").notNull(),
    details: jsonb("details")
      .$type<RegistrationDetails>()
      .notNull()
      .default({}),
    version: integer("version").notNull().default(1),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.accountId, t.role] }),
    index("registration_status_idx").on(t.role, t.status),
    foreignKey({
      name: "registration_actor_account_fk",
      columns: [t.actorId, t.accountId, t.role],
      foreignColumns: [actors.id, actors.accountId, actors.role],
    }),
    check(
      "registration_status_valid",
      sql`${t.status} in ('active','ownership_review','awaiting_case')`,
    ),
    check("registration_version_positive", sql`${t.version}>0`),
    check(
      "registration_public_role",
      sql`${t.role} in ('seller', 'buyer', 'provider')`,
    ),
  ],
);
export const properties = pgTable(
  "properties",
  {
    id: text("id").primaryKey(),
    address: text("address").notNull(),
    area: text("area").notNull(),
    postcode: text("postcode").notNull(),
    type: text("property_type").notNull(),
    beds: integer("bedrooms").notNull(),
    baths: integer("bathrooms").notNull(),
    areaSqm: numeric("floor_area_sqm", {
      precision: 12,
      scale: 2,
      mode: "number",
    }).notNull(),
    description: text("description").notNull(),
    tenure: text("tenure_note").notNull().default(""),
    sample: boolean("is_sample").notNull().default(false),
    features: text("features")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    inspectionDate: date("inspection_date", { mode: "string" }),
    reportDate: date("report_date", { mode: "string" }),
    createdAt: time("created_at").notNull().defaultNow(),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check(
      "property_measurements_valid",
      sql`${t.beds} >= 0 and ${t.baths} >= 0 and ${t.areaSqm} > 0`,
    ),
    check(
      "property_address_present",
      sql`length(btrim(${t.address})) > 0 and length(btrim(${t.postcode})) > 0`,
    ),
    index("property_postcode_idx").on(t.postcode),
  ],
);
export const cases = pgTable(
  "cases",
  {
    id: text("id").primaryKey(),
    propertyId: text("property_id")
      .notNull()
      .references(() => properties.id),
    version: integer("version").notNull().default(1),
    price: money("price_pence").notNull(),
    stage: text("stage").notNull(),
    priceType: text("price_type").notNull(),
    listing: text("listing_status").notNull(),
    portal: text("portal_status").notNull(),
    mandateVersion: integer("mandate_version").notNull(),
    mandateEnabled: boolean("mandate_enabled").notNull(),
    mandateCounters: boolean("mandate_counters").notNull(),
    minCounter: money("min_counter_pence").notNull(),
    spendCap: money("spend_cap_pence").notNull(),
    mandateExpiresAt: time("mandate_expires_at").notNull(),
    closingAt: time("closing_at"),
    closingLocalTime: text("closing_local_time"),
    closingApprovedAt: time("closing_approved_at"),
    selectedOfferId: text("selected_offer_id"),
    transactionBuyerName: text("transaction_buyer_name"),
    transactionStage: text("transaction_stage").$type<
      "preferred" | "missives_concluded" | "settled"
    >(),
    transactionAt: time("transaction_at"),
    transactionEvidence: text("transaction_evidence"),
    publishedReportId: text("published_report_id"),
    createdAt: time("created_at").notNull().defaultNow(),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (t): PgTableExtraConfigValue[] => [
    unique("case_id_property_unique").on(t.id, t.propertyId),
    index("case_property_idx").on(t.propertyId),
    index("case_selected_offer_idx").on(t.selectedOfferId),
    index("case_report_idx").on(t.publishedReportId),
    foreignKey({
      name: "case_selected_offer_scope_fk",
      columns: [t.id, t.selectedOfferId],
      foreignColumns: [offers.caseId, offers.id],
    }),
    foreignKey({
      name: "case_published_report_scope_fk",
      columns: [t.id, t.publishedReportId],
      foreignColumns: [reports.caseId, reports.id],
    }),
    check(
      "case_price_positive",
      sql`${t.price} > 0 and ${t.price} <= 9007199254740991`,
    ),
    check(
      "case_versions_positive",
      sql`${t.version}>0 and ${t.mandateVersion}>0`,
    ),
    check(
      "case_authority_amounts_valid",
      sql`${t.minCounter}>0 and ${t.minCounter}<=9007199254740991 and ${t.spendCap}>=0 and ${t.spendCap}<=9007199254740991`,
    ),
    check(
      "case_closing_complete",
      sql`num_nonnulls(${t.closingAt},${t.closingLocalTime},${t.closingApprovedAt}) in (0,3)`,
    ),
    check(
      "case_transaction_complete",
      sql`num_nonnulls(${t.selectedOfferId},${t.transactionBuyerName},${t.transactionStage},${t.transactionAt}) in (0,4)`,
    ),
    check(
      "case_transaction_stage_valid",
      sql`${t.transactionStage} is null or ${t.transactionStage} in ('preferred','missives_concluded','settled')`,
    ),
  ],
);
export const memberships = pgTable(
  "memberships",
  {
    caseId: text("case_id")
      .notNull()
      .references(() => cases.id),
    userId: text("user_id").notNull(),
    role: text("role").$type<Role>().notNull(),
    name: text("name").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.caseId, t.userId] }),
    index("membership_user_idx").on(t.userId),
    unique("membership_case_actor_role_unique").on(t.caseId, t.userId, t.role),
    foreignKey({
      name: "membership_actor_role_fk",
      columns: [t.userId, t.role],
      foreignColumns: [actors.id, actors.role],
    }),
  ],
);
export const caseOwners = pgTable(
  "case_owners",
  {
    caseId: text("case_id").notNull(),
    actorId: text("actor_id").notNull(),
    role: text("role").notNull().default("seller"),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.caseId, t.actorId] }),
    index("case_owner_actor_idx").on(t.actorId),
    foreignKey({
      name: "case_owner_membership_fk",
      columns: [t.caseId, t.actorId, t.role],
      foreignColumns: [
        memberships.caseId,
        memberships.userId,
        memberships.role,
      ],
    }),
    check("case_owner_seller_role", sql`${t.role}='seller'`),
  ],
);
export const documents = pgTable(
  "documents",
  {
    id: text("id").primaryKey(),
    propertyId: text("property_id")
      .notNull()
      .references(() => properties.id),
    name: text("name").notNull(),
    version: integer("version").notNull(),
    sourceDate: date("source_date", { mode: "string" }).notNull(),
    description: text("description").notNull(),
    storageKey: text("storage_key"),
    approvedPublic: boolean("approved_public").notNull().default(false),
  },
  (t) => [
    index("document_property_idx").on(t.propertyId),
    unique("document_id_property_unique").on(t.id, t.propertyId),
    check("document_version_positive", sql`${t.version}>0`),
  ],
);
export const facts = pgTable(
  "facts",
  {
    id: text("id").primaryKey(),
    propertyId: text("property_id")
      .notNull()
      .references(() => properties.id),
    label: text("label").notNull(),
    value: text("value").notNull(),
    group: text("group").notNull(),
    status: text("status").notNull(),
    review: text("review").notNull(),
    version: integer("version").notNull().default(1),
    documentId: text("document_id").notNull(),
    documentName: text("document_name").notNull(),
    sourceVersion: integer("source_version").notNull(),
    page: integer("page").notNull(),
    sourceDate: date("source_date", { mode: "string" }).notNull(),
    sourceKind: text("source_kind")
      .$type<"Professional finding" | "Seller declaration">()
      .notNull(),
    excerpt: text("excerpt").notNull(),
    originalPdf: boolean("original_pdf").notNull().default(false),
    reviewedBy: text("reviewed_by"),
  },
  (t) => [
    index("fact_property_idx").on(t.propertyId),
    index("fact_document_idx").on(t.documentId, t.propertyId),
    foreignKey({
      name: "fact_document_property_fk",
      columns: [t.documentId, t.propertyId],
      foreignColumns: [documents.id, documents.propertyId],
    }),
    check(
      "fact_source_valid",
      sql`${t.page}>0 and ${t.sourceVersion}>0 and ${t.version}>0 and ${t.sourceKind} in ('Professional finding','Seller declaration')`,
    ),
    check(
      "fact_review_valid",
      sql`${t.review} in ('approved','pending','rejected','needs_correction')`,
    ),
  ],
);
export const profiles = pgTable(
  "buyer_profiles",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => actors.id),
    actorRole: text("actor_role").notNull().default("buyer"),
    maxBudget: money("max_budget_pence").notNull(),
    privateNotes: text("private_notes").notNull(),
    chain: text("chain").notNull(),
    funding: text("funding").notNull(),
    readiness: text("readiness").notNull(),
    readinessDate: date("readiness_date", { mode: "string" }).notNull(),
    shared: boolean("shared").notNull().default(false),
    version: integer("version").notNull().default(1),
  },
  (t) => [
    check(
      "budget_positive",
      sql`${t.maxBudget} > 0 and ${t.maxBudget} <= 9007199254740991`,
    ),
    check("buyer_actor_role", sql`${t.actorRole}='buyer'`),
    foreignKey({
      name: "buyer_actor_role_fk",
      columns: [t.userId, t.actorRole],
      foreignColumns: [actors.id, actors.role],
    }),
  ],
);
export const savedHomes = pgTable(
  "saved_homes",
  {
    buyerId: text("buyer_id")
      .notNull()
      .references(() => profiles.userId),
    propertyId: text("property_id")
      .notNull()
      .references(() => properties.id),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.buyerId, t.propertyId] }),
    index("saved_home_property_idx").on(t.propertyId),
  ],
);
export const slots = pgTable(
  "slots",
  {
    id: text("id").primaryKey(),
    caseId: text("case_id")
      .notNull()
      .references(() => cases.id),
    start: time("starts_at").notNull(),
    duration: integer("duration_minutes").notNull(),
    host: text("host").notNull(),
    active: boolean("active").notNull().default(true),
  },
  (t) => [
    index("slot_case_idx").on(t.caseId, t.start),
    uniqueIndex("slot_start_unique").on(t.caseId, t.start),
    unique("slot_id_case_unique").on(t.id, t.caseId),
    check("slot_duration_valid", sql`${t.duration}>0 and ${t.duration}<=1440`),
  ],
);
export const bookings = pgTable(
  "bookings",
  {
    id: text("id").primaryKey(),
    caseId: text("case_id")
      .notNull()
      .references(() => cases.id),
    buyerId: text("buyer_id")
      .notNull()
      .references(() => profiles.userId),
    buyerName: text("buyer_name").notNull(),
    slotId: text("slot_id")
      .notNull()
      .references(() => slots.id),
    status: text("status").notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
    version: integer("version").notNull().default(1),
  },
  (t) => [
    uniqueIndex("exclusive_viewing_slot")
      .on(t.slotId)
      .where(sql`${t.status} = 'confirmed'`),
    index("booking_buyer_idx").on(t.buyerId),
    index("booking_case_idx").on(t.caseId),
    index("booking_slot_scope_idx").on(t.slotId, t.caseId),
    unique("booking_id_buyer_unique").on(t.id, t.buyerId),
    foreignKey({
      name: "booking_slot_case_fk",
      columns: [t.slotId, t.caseId],
      foreignColumns: [slots.id, slots.caseId],
    }),
    foreignKey({
      name: "booking_buyer_membership_fk",
      columns: [t.caseId, t.buyerId],
      foreignColumns: [memberships.caseId, memberships.userId],
    }),
    check(
      "booking_status_valid",
      sql`${t.status} in ('confirmed','cancelled','attended')`,
    ),
    check("booking_version_positive", sql`${t.version}>0`),
  ],
);
export const offers = pgTable(
  "offers",
  {
    id: text("id").primaryKey(),
    caseId: text("case_id")
      .notNull()
      .references(() => cases.id),
    buyerId: text("buyer_id")
      .notNull()
      .references(() => profiles.userId),
    amount: money("amount_pence").notNull(),
    kind: text("kind").notNull(),
    status: text("status").notNull(),
    version: integer("version").notNull().default(1),
    receivedAt: time("received_at").notNull().defaultNow(),
    details: jsonb("details").$type<OfferDetails>().notNull(),
  },
  (t) => [
    index("offer_case_idx").on(t.caseId),
    index("offer_buyer_idx").on(t.buyerId),
    check(
      "offer_positive",
      sql`${t.amount}>0 and ${t.amount}<=9007199254740991`,
    ),
    unique("offer_case_id_unique").on(t.caseId, t.id),
    unique("offer_id_case_buyer_unique").on(t.id, t.caseId, t.buyerId),
    foreignKey({
      name: "offer_buyer_membership_fk",
      columns: [t.caseId, t.buyerId],
      foreignColumns: [memberships.caseId, memberships.userId],
    }),
    check("offer_version_positive", sql`${t.version}>0`),
  ],
);
export const providers = pgTable(
  "providers",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .unique()
      .references(() => actors.id),
    name: text("name").notNull(),
    actorRole: text("actor_role").notNull().default("provider"),
    status: text("status").notNull().default("draft"),
    version: integer("version").notNull().default(1),
    details: jsonb("details").$type<ProviderDetails>().notNull(),
    reviewNote: text("review_note").notNull().default(""),
    reviewedBy: text("reviewed_by"),
  },
  (t) => [
    index("provider_status_idx").on(t.status),
    check("provider_actor_role", sql`${t.actorRole}='provider'`),
    foreignKey({
      name: "provider_actor_role_fk",
      columns: [t.userId, t.actorRole],
      foreignColumns: [actors.id, actors.role],
    }),
    check(
      "provider_status_valid",
      sql`${t.status} in ('draft','submitted','approved','changes_required','suspended')`,
    ),
    check("provider_version_positive", sql`${t.version}>0`),
  ],
);
export const quotes = pgTable(
  "quotes",
  {
    id: text("id").primaryKey(),
    caseId: text("case_id")
      .notNull()
      .references(() => cases.id),
    provider: text("provider").notNull(),
    providerId: text("provider_id").references(() => providers.id),
    service: text("service").notNull(),
    amount: money("amount_pence").notNull(),
    details: jsonb("details").$type<QuoteDetails>().notNull(),
  },
  (t) => [
    index("quote_case_idx").on(t.caseId),
    index("quote_provider_idx").on(t.providerId),
    unique("quote_id_case_unique").on(t.id, t.caseId),
    unique("quote_id_case_provider_unique").on(t.id, t.caseId, t.providerId),
    check(
      "quote_amount_positive",
      sql`${t.amount}>0 and ${t.amount}<=9007199254740991`,
    ),
  ],
);
export const orders = pgTable(
  "orders",
  {
    providerId: text("provider_id").references(() => providers.id),
    id: text("id").primaryKey(),
    caseId: text("case_id")
      .notNull()
      .references(() => cases.id),
    quoteId: text("quote_id").references(() => quotes.id),
    provider: text("provider").notNull(),
    service: text("service").notNull(),
    amount: money("amount_pence").notNull(),
    paid: money("paid_pence").notNull().default(0),
    status: text("status").notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("order_quote_unique").on(t.quoteId),
    index("order_case_idx").on(t.caseId),
    unique("order_id_case_unique").on(t.id, t.caseId),
    unique("order_id_case_provider_unique").on(t.id, t.caseId, t.providerId),
    index("order_provider_idx").on(t.providerId),
    foreignKey({
      name: "order_quote_provider_fk",
      columns: [t.quoteId, t.caseId, t.providerId],
      foreignColumns: [quotes.id, quotes.caseId, quotes.providerId],
    }),
    check(
      "order_quoted_provider_required",
      sql`${t.quoteId} is null or ${t.providerId} is not null`,
    ),
    foreignKey({
      name: "order_quote_case_fk",
      columns: [t.quoteId, t.caseId],
      foreignColumns: [quotes.id, quotes.caseId],
    }),
    check(
      "order_amounts_valid",
      sql`${t.amount}>0 and ${t.amount}<=9007199254740991 and ${t.paid}>=0 and ${t.paid}<=${t.amount}`,
    ),
  ],
);
export const serviceJobs = pgTable(
  "service_jobs",
  {
    orderId: text("order_id")
      .primaryKey()
      .references(() => orders.id),
    providerId: text("provider_id")
      .notNull()
      .references(() => providers.id),
    caseId: text("case_id")
      .notNull()
      .references(() => cases.id),
    version: integer("version").notNull().default(1),
    details: jsonb("details").$type<ServiceJobDetails>().notNull(),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("job_provider_idx").on(t.providerId),
    index("job_case_idx").on(t.caseId),
    foreignKey({
      name: "job_order_case_fk",
      columns: [t.orderId, t.caseId],
      foreignColumns: [orders.id, orders.caseId],
    }),
    check("job_version_positive", sql`${t.version}>0`),
    foreignKey({
      name: "job_order_provider_fk",
      columns: [t.orderId, t.caseId, t.providerId],
      foreignColumns: [orders.id, orders.caseId, orders.providerId],
    }),
  ],
);
export const jobUpdates = pgTable(
  "job_updates",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => serviceJobs.orderId),
    actorName: text("actor_name").notNull(),
    kind: text("kind").notNull(),
    body: text("body").notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => [index("job_update_order_idx").on(t.orderId, t.createdAt)],
);
export const jobFiles = pgTable(
  "job_files",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => serviceJobs.orderId),
    uploadedBy: text("uploaded_by")
      .notNull()
      .references(() => actors.id),
    name: text("name").notNull(),
    mimeType: text("mime_type").notNull(),
    size: integer("size").notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("job_file_order_idx").on(t.orderId),
    index("job_file_uploader_idx").on(t.uploadedBy),
    check("job_file_size", sql`${t.size} > 0 AND ${t.size} <= 15728640`),
  ],
);
export const approvals = pgTable(
  "approvals",
  {
    id: text("id").primaryKey(),
    caseId: text("case_id")
      .notNull()
      .references(() => cases.id),
    status: text("status").notNull(),
    caseVersion: integer("case_version").notNull(),
    details: jsonb("details").$type<ApprovalDetails>().notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("approval_case_idx").on(t.caseId),
    unique("approval_id_case_unique").on(t.id, t.caseId),
    check("approval_version_positive", sql`${t.caseVersion}>0`),
  ],
);
export const tasks = pgTable(
  "tasks",
  {
    id: text("id").primaryKey(),
    caseId: text("case_id")
      .notNull()
      .references(() => cases.id),
    title: text("title").notNull(),
    detail: text("detail").notNull(),
    owner: text("owner").notNull(),
    severity: text("severity").notNull(),
    status: text("status").notNull(),
    audience: text("audience").notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("task_case_idx").on(t.caseId),
    unique("task_id_case_unique").on(t.id, t.caseId),
  ],
);
export const events = pgTable(
  "audit_events",
  {
    id: text("id").primaryKey(),
    caseId: text("case_id")
      .notNull()
      .references(() => cases.id),
    actorId: text("actor_id")
      .notNull()
      .references(() => actors.id),
    actorName: text("actor_name").notNull(),
    type: text("type").notNull(),
    detail: text("detail").notNull(),
    audience: text("audience").notNull(),
    before: jsonb("before"),
    after: jsonb("after"),
    mandateVersion: integer("mandate_version").notNull(),
    correlationId: text("correlation_id").notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("audit_case_time_idx").on(t.caseId, t.createdAt, t.id),
    index("audit_actor_idx").on(t.actorId),
  ],
);
export const outbox = pgTable(
  "outbox",
  {
    id: text("id").primaryKey(),
    eventId: text("event_id")
      .notNull()
      .references(() => events.id),
    recipient: text("recipient").notNull(),
    status: text("status").notNull().default("awaiting_integration"),
    attempts: integer("attempts").notNull().default(0),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("outbox_status_idx").on(t.status),
    index("outbox_event_idx").on(t.eventId),
    check("outbox_attempts_valid", sql`${t.attempts}>=0`),
  ],
);
export const commandReceipts = pgTable(
  "command_receipts",
  {
    caseId: text("case_id")
      .notNull()
      .references(() => cases.id),
    createdAt: time("created_at").notNull().defaultNow(),
    actorId: text("actor_id").notNull(),
    key: text("key").notNull(),
    digest: text("digest").notNull(),
    result: jsonb("result").$type<{ message: string; id?: string }>().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.caseId, t.actorId, t.key] }),
    index("receipt_actor_idx").on(t.actorId),
    foreignKey({
      name: "receipt_member_fk",
      columns: [t.caseId, t.actorId],
      foreignColumns: [memberships.caseId, memberships.userId],
    }),
  ],
);
export const counters = pgTable(
  "counter_actions",
  {
    id: text("id").primaryKey(),
    caseId: text("case_id")
      .notNull()
      .references(() => cases.id),
    offerId: text("offer_id")
      .notNull()
      .references(() => offers.id),
    offerVersion: integer("offer_version").notNull(),
    mandateVersion: integer("mandate_version").notNull(),
    amount: money("amount_pence").notNull(),
    status: text("status").notNull(),
    reason: text("reason"),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("counter_case_idx").on(t.caseId),
    index("counter_offer_idx").on(t.offerId, t.caseId),
    foreignKey({
      name: "counter_offer_case_fk",
      columns: [t.caseId, t.offerId],
      foreignColumns: [offers.caseId, offers.id],
    }),
    check(
      "counter_amount_version_valid",
      sql`${t.amount}>0 and ${t.amount}<=9007199254740991 and ${t.offerVersion}>0 and ${t.mandateVersion}>0`,
    ),
  ],
);
export const reports = pgTable(
  "reports",
  {
    propertyId: text("property_id").notNull(),
    id: text("id")
      .primaryKey()
      .references(() => documents.id),
    caseId: text("case_id")
      .notNull()
      .references(() => cases.id),
    checksum: text("checksum").notNull(),
    originalName: text("original_name").notNull(),
    uploadedBy: text("uploaded_by")
      .notNull()
      .references(() => actors.id),
    status: text("status").notNull().default("in_review"),
    warnings: jsonb("warnings").$type<string[]>().notNull(),
    version: integer("version").notNull().default(1),
    createdAt: time("created_at").notNull().defaultNow(),
    publishedAt: time("published_at"),
  },
  (t) => [
    uniqueIndex("report_case_checksum").on(t.caseId, t.checksum),
    index("report_case_idx").on(t.caseId),
    unique("report_case_id_unique").on(t.caseId, t.id),
    foreignKey({
      name: "report_document_property_fk",
      columns: [t.id, t.propertyId],
      foreignColumns: [documents.id, documents.propertyId],
    }),
    foreignKey({
      name: "report_case_property_fk",
      columns: [t.caseId, t.propertyId],
      foreignColumns: [cases.id, cases.propertyId],
    }),
    index("report_uploader_idx").on(t.uploadedBy),
    check(
      "report_status_valid",
      sql`${t.status} in ('needs_ocr','in_review','published')`,
    ),
    check(
      "report_publication_consistent",
      sql`(${t.status}='published') = (${t.publishedAt} is not null)`,
    ),
    check("report_version_positive", sql`${t.version}>0`),
  ],
);
export const reportPages = pgTable(
  "report_pages",
  {
    reportId: text("report_id")
      .notNull()
      .references(() => reports.id),
    number: integer("page_number").notNull(),
    text: text("page_text").notNull(),
    reviewed: boolean("reviewed").notNull().default(false),
    reviewedBy: text("reviewed_by").references(() => actors.id),
    visualNote: text("visual_note"),
  },
  (t) => [
    primaryKey({ columns: [t.reportId, t.number] }),
    index("report_page_reviewer_idx").on(t.reviewedBy),
    check("report_page_number_positive", sql`${t.number}>0`),
    check(
      "report_page_review_consistent",
      sql`not ${t.reviewed} or ${t.reviewedBy} is not null`,
    ),
  ],
);
export const reportFindings = pgTable(
  "report_findings",
  {
    id: text("id").primaryKey(),
    reportId: text("report_id")
      .notNull()
      .references(() => reports.id),
    page: integer("page").notNull(),
    label: text("label").notNull(),
    value: text("value").notNull(),
    group: text("group").notNull(),
    excerpt: text("excerpt").notNull(),
    adverse: boolean("adverse").notNull().default(false),
    limitation: boolean("limitation").notNull().default(false),
    review: text("review").notNull().default("pending"),
    reviewNote: text("review_note").notNull().default(""),
    reviewedBy: text("reviewed_by"),
    version: integer("version").notNull().default(1),
  },
  (t) => [
    index("finding_report_idx").on(t.reportId, t.page),
    foreignKey({
      name: "finding_report_page_fk",
      columns: [t.reportId, t.page],
      foreignColumns: [reportPages.reportId, reportPages.number],
    }),
    check(
      "finding_review_valid",
      sql`${t.review} in ('pending','approved','rejected')`,
    ),
    check("finding_page_positive", sql`${t.page}>0`),
  ],
);
export const notifications = pgTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    caseId: text("case_id")
      .notNull()
      .references(() => cases.id),
    recipientId: text("recipient_id")
      .notNull()
      .references(() => actors.id),
    dedupeKey: text("dedupe_key").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    href: text("href").notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
    readAt: time("read_at"),
  },
  (t) => [
    uniqueIndex("notification_dedupe").on(t.caseId, t.recipientId, t.dedupeKey),
    index("notification_recipient_idx").on(t.recipientId, t.createdAt),
    foreignKey({
      name: "notification_member_fk",
      columns: [t.caseId, t.recipientId],
      foreignColumns: [memberships.caseId, memberships.userId],
    }),
  ],
);
export const viewingFeedback = pgTable(
  "viewing_feedback",
  {
    bookingId: text("booking_id")
      .primaryKey()
      .references(() => bookings.id),
    buyerId: text("buyer_id")
      .notNull()
      .references(() => profiles.userId),
    interest: text("interest").notNull(),
    positives: text("positives").notNull(),
    concerns: text("concerns").notNull(),
    followUp: boolean("follow_up").notNull(),
    status: text("status").notNull().default("shared"),
    sellerResponse: text("seller_response"),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("feedback_buyer_idx").on(t.buyerId),
    foreignKey({
      name: "feedback_booking_buyer_fk",
      columns: [t.bookingId, t.buyerId],
      foreignColumns: [bookings.id, bookings.buyerId],
    }),
    check(
      "feedback_interest_valid",
      sql`${t.interest} in ('interested','considering','not_for_me')`,
    ),
  ],
);
export const purchaseActions = pgTable(
  "purchase_actions",
  {
    id: text("id").primaryKey(),
    caseId: text("case_id")
      .notNull()
      .references(() => cases.id),
    offerId: text("offer_id")
      .notNull()
      .references(() => offers.id),
    buyerId: text("buyer_id")
      .notNull()
      .references(() => profiles.userId),
    title: text("title").notNull(),
    description: text("description").notNull(),
    completedAt: time("completed_at"),
  },
  (t) => [
    index("purchase_buyer_idx").on(t.buyerId, t.caseId),
    index("purchase_case_idx").on(t.caseId),
    index("purchase_offer_idx").on(t.offerId, t.caseId, t.buyerId),
    foreignKey({
      name: "purchase_offer_buyer_fk",
      columns: [t.offerId, t.caseId, t.buyerId],
      foreignColumns: [offers.id, offers.caseId, offers.buyerId],
    }),
  ],
);
export const propertyQuestions = pgTable(
  "property_questions",
  {
    id: text("id")
      .primaryKey()
      .references(() => tasks.id),
    caseId: text("case_id")
      .notNull()
      .references(() => cases.id),
    askedBy: text("asked_by")
      .notNull()
      .references(() => actors.id),
    question: text("question").notNull(),
    status: text("status").notNull().default("open"),
    answer: text("answer"),
    sources: jsonb("sources")
      .$type<Array<FactSource & { id: string; label: string }>>()
      .notNull()
      .default([]),
    dueAt: time("due_at").notNull(),
    answeredAt: time("answered_at"),
  },
  (t) => [
    index("question_case_idx").on(t.caseId, t.status),
    index("question_asker_idx").on(t.askedBy),
    foreignKey({
      name: "question_task_case_fk",
      columns: [t.id, t.caseId],
      foreignColumns: [tasks.id, tasks.caseId],
    }),
    foreignKey({
      name: "question_member_fk",
      columns: [t.caseId, t.askedBy],
      foreignColumns: [memberships.caseId, memberships.userId],
    }),
    check(
      "question_answer_consistent",
      sql`(${t.status}='open' and ${t.answer} is null and ${t.answeredAt} is null) or (${t.status}='answered' and ${t.answer} is not null and ${t.answeredAt} is not null)`,
    ),
  ],
);
