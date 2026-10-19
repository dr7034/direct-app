-- Expand, backfill, validate, then remove the replaced JSON fields. The migrator runs this in a transaction.
CREATE TABLE "actors" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "actor_account_role_unique" UNIQUE("account_id","role"),
	CONSTRAINT "actor_identity_role_unique" UNIQUE("id","role"),
	CONSTRAINT "actor_registration_identity_unique" UNIQUE("id","account_id","role"),
	CONSTRAINT "actor_role_valid" CHECK ("actors"."role" in ('seller','buyer','provider','operations','solicitor'))
);
--> statement-breakpoint
CREATE TABLE "case_owners" (
	"case_id" text NOT NULL,
	"actor_id" text NOT NULL,
	"role" text DEFAULT 'seller' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "case_owners_case_id_actor_id_pk" PRIMARY KEY("case_id","actor_id"),
	CONSTRAINT "case_owner_seller_role" CHECK ("case_owners"."role"='seller')
);
--> statement-breakpoint
CREATE TABLE "report_pages" (
	"report_id" text NOT NULL,
	"page_number" integer NOT NULL,
	"page_text" text NOT NULL,
	"reviewed" boolean DEFAULT false NOT NULL,
	"reviewed_by" text,
	"visual_note" text,
	CONSTRAINT "report_pages_report_id_page_number_pk" PRIMARY KEY("report_id","page_number"),
	CONSTRAINT "report_page_number_positive" CHECK ("report_pages"."page_number">0),
	CONSTRAINT "report_page_review_consistent" CHECK (not "report_pages"."reviewed" or "report_pages"."reviewed_by" is not null)
);
--> statement-breakpoint
CREATE TABLE "saved_homes" (
	"buyer_id" text NOT NULL,
	"property_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "saved_homes_buyer_id_property_id_pk" PRIMARY KEY("buyer_id","property_id")
);
--> statement-breakpoint
ALTER TABLE "accounts" DROP CONSTRAINT "accounts_email_unique";
--> statement-breakpoint
DROP INDEX "audit_case_time_idx";
--> statement-breakpoint
DROP INDEX "notification_dedupe";
--> statement-breakpoint
ALTER TABLE "command_receipts" DROP CONSTRAINT "command_receipts_actor_id_key_pk";
--> statement-breakpoint
ALTER TABLE "documents" ALTER COLUMN "source_date" SET DATA TYPE date USING "source_date"::date;
--> statement-breakpoint
ALTER TABLE "buyer_profiles" ALTER COLUMN "readiness_date" SET DATA TYPE date USING "readiness_date"::date;
--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;
--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "stage" text;
--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "price_type" text;
--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "listing_status" text;
--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "portal_status" text;
--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "mandate_version" integer;
--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "mandate_enabled" boolean;
--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "mandate_counters" boolean;
--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "min_counter_pence" bigint;
--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "spend_cap_pence" bigint;
--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "mandate_expires_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "closing_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "closing_local_time" text;
--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "closing_approved_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "selected_offer_id" text;
--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "transaction_buyer_name" text;
--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "transaction_stage" text;
--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "transaction_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "transaction_evidence" text;
--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "published_report_id" text;
--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;
--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;
--> statement-breakpoint
ALTER TABLE "command_receipts" ADD COLUMN "case_id" text;
--> statement-breakpoint
ALTER TABLE "command_receipts" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;
--> statement-breakpoint
ALTER TABLE "facts" ADD COLUMN "document_id" text;
--> statement-breakpoint
ALTER TABLE "facts" ADD COLUMN "document_name" text;
--> statement-breakpoint
ALTER TABLE "facts" ADD COLUMN "source_version" integer;
--> statement-breakpoint
ALTER TABLE "facts" ADD COLUMN "page" integer;
--> statement-breakpoint
ALTER TABLE "facts" ADD COLUMN "source_date" date;
--> statement-breakpoint
ALTER TABLE "facts" ADD COLUMN "source_kind" text;
--> statement-breakpoint
ALTER TABLE "facts" ADD COLUMN "excerpt" text;
--> statement-breakpoint
ALTER TABLE "facts" ADD COLUMN "original_pdf" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN "address" text;
--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN "area" text;
--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN "postcode" text;
--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN "property_type" text;
--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN "bedrooms" integer;
--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN "bathrooms" integer;
--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN "floor_area_sqm" numeric(12, 2);
--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN "description" text;
--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN "tenure_note" text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN "is_sample" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN "features" text[] DEFAULT '{}'::text[] NOT NULL;
--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN "inspection_date" date;
--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN "report_date" date;
--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;
--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;
--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "property_id" text;
--> statement-breakpoint
-- Migrate from the single-case prototype. Do not infer authority from an email.
INSERT INTO actors(id,account_id,role)
 SELECT actor_id,account_id,role FROM account_registrations WHERE actor_id IS NOT NULL;
--> statement-breakpoint
INSERT INTO actors(id,account_id,role)
 SELECT DISTINCT m.user_id,a.id,m.role FROM memberships m JOIN accounts a ON a.id=m.user_id
 WHERE NOT EXISTS (SELECT 1 FROM actors x WHERE x.id=m.user_id);
--> statement-breakpoint
UPDATE properties SET
 address=details->>'address', area=details->>'area', postcode=details->>'postcode',
 property_type=details->>'type',bedrooms=(details->>'beds')::integer,bathrooms=(details->>'baths')::integer,
 floor_area_sqm=(details->>'areaSqm')::numeric,description=details->>'description',
 tenure_note=coalesce(details->>'tenure',''),is_sample=coalesce((details->>'sample')::boolean,false),
 features=ARRAY(SELECT jsonb_array_elements_text(details->'features')),
 inspection_date=nullif(details->>'inspectionDate','')::date,report_date=nullif(details->>'reportDate','')::date;
--> statement-breakpoint
UPDATE cases SET
 stage=details->>'stage',price_type=details->>'priceType',listing_status=details->>'listing',portal_status=details->>'portal',
 mandate_version=(details#>>'{mandate,version}')::integer,mandate_enabled=(details#>>'{mandate,enabled}')::boolean,
 mandate_counters=(details#>>'{mandate,counters}')::boolean,min_counter_pence=(details#>>'{mandate,minCounter}')::bigint,
 spend_cap_pence=(details#>>'{mandate,spendCap}')::bigint,mandate_expires_at=(details#>>'{mandate,expiresAt}')::timestamptz,
 closing_at=(details#>>'{closing,at}')::timestamptz,closing_local_time=details#>>'{closing,localTime}',closing_approved_at=(details#>>'{closing,approvedAt}')::timestamptz,
 selected_offer_id=details#>>'{transaction,offerId}',transaction_buyer_name=details#>>'{transaction,buyerName}',
 transaction_stage=details#>>'{transaction,stage}',transaction_at=(details#>>'{transaction,at}')::timestamptz,
 transaction_evidence=details#>>'{transaction,evidence}',published_report_id=details->>'publishedReportId';
--> statement-breakpoint
INSERT INTO case_owners(case_id,actor_id)
 SELECT id,jsonb_array_elements_text(details->'owners') FROM cases;
--> statement-breakpoint
UPDATE facts SET document_id=source->>'documentId',document_name=source->>'documentName',source_version=(source->>'version')::integer,
 page=(source->>'page')::integer,source_date=(source->>'date')::date,source_kind=source->>'kind',excerpt=source->>'excerpt',original_pdf=coalesce((source->>'originalPdf')::boolean,false);
--> statement-breakpoint
UPDATE reports r SET property_id=d.property_id FROM documents d WHERE d.id=r.id;
--> statement-breakpoint
INSERT INTO report_pages(report_id,page_number,page_text,reviewed,reviewed_by,visual_note)
 SELECT r.id,(p->>'number')::integer,p->>'text',(p->>'reviewed')::boolean,p->>'reviewedBy',p->>'visualNote'
 FROM reports r CROSS JOIN LATERAL jsonb_array_elements(r.pages) p;
--> statement-breakpoint
-- A legacy global favourite has a unique meaning only when its buyer has one property.
DO $$ BEGIN
 IF EXISTS (SELECT b.user_id FROM buyer_profiles b JOIN memberships m ON m.user_id=b.user_id AND m.role='buyer' JOIN cases c ON c.id=m.case_id WHERE b.saved GROUP BY b.user_id HAVING count(DISTINCT c.property_id)<>1) THEN
  RAISE EXCEPTION 'Ambiguous legacy saved home. Map buyer favourites to properties before migrating.';
 END IF;
 IF EXISTS (SELECT 1 FROM buyer_profiles b WHERE b.saved AND NOT EXISTS (SELECT 1 FROM memberships m WHERE m.user_id=b.user_id AND m.role='buyer')) THEN
  RAISE EXCEPTION 'A legacy saved home has no case membership. Resolve before migrating.';
 END IF;
END $$;
--> statement-breakpoint
INSERT INTO saved_homes(buyer_id,property_id)
 SELECT DISTINCT b.user_id,c.property_id FROM buyer_profiles b JOIN memberships m ON m.user_id=b.user_id AND m.role='buyer' JOIN cases c ON c.id=m.case_id WHERE b.saved;
--> statement-breakpoint
-- Old receipts did not contain scope. Prefer the recorded event; otherwise require one membership.
UPDATE command_receipts r SET case_id=coalesce(
 (SELECT min(e.case_id) FROM audit_events e WHERE e.actor_id=r.actor_id AND e.correlation_id=r.key HAVING count(DISTINCT e.case_id)=1),
 (SELECT min(m.case_id) FROM memberships m WHERE m.user_id=r.actor_id HAVING count(DISTINCT m.case_id)=1));
--> statement-breakpoint
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM command_receipts WHERE case_id IS NULL) THEN
  RAISE EXCEPTION 'Ambiguous legacy command receipt. Resolve its case before migrating.';
 END IF;
END $$;
--> statement-breakpoint
ALTER TABLE "cases" ALTER COLUMN "stage" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "cases" ALTER COLUMN "price_type" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "cases" ALTER COLUMN "listing_status" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "cases" ALTER COLUMN "portal_status" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "cases" ALTER COLUMN "mandate_version" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "cases" ALTER COLUMN "mandate_enabled" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "cases" ALTER COLUMN "mandate_counters" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "cases" ALTER COLUMN "min_counter_pence" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "cases" ALTER COLUMN "spend_cap_pence" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "cases" ALTER COLUMN "mandate_expires_at" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "command_receipts" ALTER COLUMN "case_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "facts" ALTER COLUMN "document_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "facts" ALTER COLUMN "document_name" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "facts" ALTER COLUMN "source_version" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "facts" ALTER COLUMN "page" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "facts" ALTER COLUMN "source_date" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "facts" ALTER COLUMN "source_kind" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "facts" ALTER COLUMN "excerpt" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "properties" ALTER COLUMN "address" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "properties" ALTER COLUMN "area" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "properties" ALTER COLUMN "postcode" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "properties" ALTER COLUMN "property_type" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "properties" ALTER COLUMN "bedrooms" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "properties" ALTER COLUMN "bathrooms" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "properties" ALTER COLUMN "floor_area_sqm" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "properties" ALTER COLUMN "description" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "reports" ALTER COLUMN "property_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "command_receipts" ADD CONSTRAINT "command_receipts_case_id_actor_id_key_pk" PRIMARY KEY("case_id","actor_id","key");
--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approval_id_case_unique" UNIQUE("id","case_id");
--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "booking_id_buyer_unique" UNIQUE("id","buyer_id");
--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "case_id_property_unique" UNIQUE("id","property_id");
--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "document_id_property_unique" UNIQUE("id","property_id");
--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "membership_case_actor_role_unique" UNIQUE("case_id","user_id","role");
--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offer_case_id_unique" UNIQUE("case_id","id");
--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offer_id_case_buyer_unique" UNIQUE("id","case_id","buyer_id");
--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "order_id_case_unique" UNIQUE("id","case_id");
--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quote_id_case_unique" UNIQUE("id","case_id");
--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "report_case_id_unique" UNIQUE("case_id","id");
--> statement-breakpoint
ALTER TABLE "slots" ADD CONSTRAINT "slot_id_case_unique" UNIQUE("id","case_id");
--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "task_id_case_unique" UNIQUE("id","case_id");
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "account_auth_kind" CHECK ("accounts"."auth_kind" in ('sample', 'local', 'neon'));
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "account_active_role" CHECK ("accounts"."active_role" is null or "accounts"."active_role" in ('seller', 'buyer', 'provider'));
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "account_version_positive" CHECK ("accounts"."version" > 0);
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "account_name_present" CHECK (length(btrim("accounts"."name")) > 0);
--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approval_version_positive" CHECK ("approvals"."case_version">0);
--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "booking_status_valid" CHECK ("bookings"."status" in ('confirmed','cancelled','attended'));
--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "booking_version_positive" CHECK ("bookings"."version">0);
--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "case_versions_positive" CHECK ("cases"."version">0 and "cases"."mandate_version">0);
--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "case_authority_amounts_valid" CHECK ("cases"."min_counter_pence">0 and "cases"."spend_cap_pence">=0);
--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "case_closing_complete" CHECK (num_nonnulls("cases"."closing_at","cases"."closing_local_time","cases"."closing_approved_at") in (0,3));
--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "case_transaction_complete" CHECK (num_nonnulls("cases"."selected_offer_id","cases"."transaction_buyer_name","cases"."transaction_stage","cases"."transaction_at") in (0,4));
--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "case_transaction_stage_valid" CHECK ("cases"."transaction_stage" is null or "cases"."transaction_stage" in ('preferred','missives_concluded','settled'));
--> statement-breakpoint
ALTER TABLE "counter_actions" ADD CONSTRAINT "counter_amount_version_valid" CHECK ("counter_actions"."amount_pence">0 and "counter_actions"."offer_version">0 and "counter_actions"."mandate_version">0);
--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "document_version_positive" CHECK ("documents"."version">0);
--> statement-breakpoint
ALTER TABLE "facts" ADD CONSTRAINT "fact_source_valid" CHECK ("facts"."page">0 and "facts"."source_version">0 and "facts"."version">0 and "facts"."source_kind" in ('Professional finding','Seller declaration'));
--> statement-breakpoint
ALTER TABLE "facts" ADD CONSTRAINT "fact_review_valid" CHECK ("facts"."review" in ('approved','pending','rejected','needs_correction'));
--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offer_version_positive" CHECK ("offers"."version">0);
--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "order_amounts_valid" CHECK ("orders"."amount_pence">0 and "orders"."paid_pence">=0 and "orders"."paid_pence"<="orders"."amount_pence");
--> statement-breakpoint
ALTER TABLE "outbox" ADD CONSTRAINT "outbox_attempts_valid" CHECK ("outbox"."attempts">=0);
--> statement-breakpoint
ALTER TABLE "properties" ADD CONSTRAINT "property_measurements_valid" CHECK ("properties"."bedrooms" >= 0 and "properties"."bathrooms" >= 0 and "properties"."floor_area_sqm" > 0);
--> statement-breakpoint
ALTER TABLE "properties" ADD CONSTRAINT "property_address_present" CHECK (length(btrim("properties"."address")) > 0 and length(btrim("properties"."postcode")) > 0);
--> statement-breakpoint
ALTER TABLE "property_questions" ADD CONSTRAINT "question_answer_consistent" CHECK (("property_questions"."status"='open' and "property_questions"."answer" is null and "property_questions"."answered_at" is null) or ("property_questions"."status"='answered' and "property_questions"."answer" is not null and "property_questions"."answered_at" is not null));
--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quote_amount_positive" CHECK ("quotes"."amount_pence">0);
--> statement-breakpoint
ALTER TABLE "account_registrations" ADD CONSTRAINT "registration_status_valid" CHECK ("account_registrations"."status" in ('active','ownership_review','awaiting_case'));
--> statement-breakpoint
ALTER TABLE "account_registrations" ADD CONSTRAINT "registration_version_positive" CHECK ("account_registrations"."version">0);
--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "report_status_valid" CHECK ("reports"."status" in ('needs_ocr','in_review','published'));
--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "report_publication_consistent" CHECK (("reports"."status"='published') = ("reports"."published_at" is not null));
--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "report_version_positive" CHECK ("reports"."version">0);
--> statement-breakpoint
ALTER TABLE "service_jobs" ADD CONSTRAINT "job_version_positive" CHECK ("service_jobs"."version">0);
--> statement-breakpoint
ALTER TABLE "slots" ADD CONSTRAINT "slot_duration_valid" CHECK ("slots"."duration_minutes">0 and "slots"."duration_minutes"<=1440);
--> statement-breakpoint
ALTER TABLE "viewing_feedback" ADD CONSTRAINT "feedback_interest_valid" CHECK ("viewing_feedback"."interest" in ('interested','considering','not_for_me'));
--> statement-breakpoint
CREATE INDEX "case_owner_actor_idx" ON "case_owners" USING btree ("actor_id");
--> statement-breakpoint
CREATE INDEX "report_page_reviewer_idx" ON "report_pages" USING btree ("reviewed_by");
--> statement-breakpoint
CREATE INDEX "saved_home_property_idx" ON "saved_homes" USING btree ("property_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "account_email_normalized_unique" ON "accounts" USING btree (lower(btrim("email")));
--> statement-breakpoint
CREATE INDEX "booking_slot_scope_idx" ON "bookings" USING btree ("slot_id","case_id");
--> statement-breakpoint
CREATE INDEX "case_property_idx" ON "cases" USING btree ("property_id");
--> statement-breakpoint
CREATE INDEX "case_selected_offer_idx" ON "cases" USING btree ("selected_offer_id");
--> statement-breakpoint
CREATE INDEX "case_report_idx" ON "cases" USING btree ("published_report_id");
--> statement-breakpoint
CREATE INDEX "receipt_actor_idx" ON "command_receipts" USING btree ("actor_id");
--> statement-breakpoint
CREATE INDEX "counter_offer_idx" ON "counter_actions" USING btree ("offer_id","case_id");
--> statement-breakpoint
CREATE INDEX "audit_actor_idx" ON "audit_events" USING btree ("actor_id");
--> statement-breakpoint
CREATE INDEX "fact_document_idx" ON "facts" USING btree ("document_id","property_id");
--> statement-breakpoint
CREATE INDEX "job_file_uploader_idx" ON "job_files" USING btree ("uploaded_by");
--> statement-breakpoint
CREATE INDEX "outbox_event_idx" ON "outbox" USING btree ("event_id");
--> statement-breakpoint
CREATE INDEX "property_postcode_idx" ON "properties" USING btree ("postcode");
--> statement-breakpoint
CREATE INDEX "purchase_case_idx" ON "purchase_actions" USING btree ("case_id");
--> statement-breakpoint
CREATE INDEX "purchase_offer_idx" ON "purchase_actions" USING btree ("offer_id","case_id","buyer_id");
--> statement-breakpoint
CREATE INDEX "report_uploader_idx" ON "reports" USING btree ("uploaded_by");
--> statement-breakpoint
CREATE INDEX "audit_case_time_idx" ON "audit_events" USING btree ("case_id","created_at","id");
--> statement-breakpoint
CREATE UNIQUE INDEX "notification_dedupe" ON "notifications" USING btree ("case_id","recipient_id","dedupe_key");
--> statement-breakpoint
ALTER TABLE "actors" ADD CONSTRAINT "actors_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "case_owners" ADD CONSTRAINT "case_owner_membership_fk" FOREIGN KEY ("case_id","actor_id","role") REFERENCES "public"."memberships"("case_id","user_id","role") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "report_pages" ADD CONSTRAINT "report_pages_report_id_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."reports"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "report_pages" ADD CONSTRAINT "report_pages_reviewed_by_actors_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."actors"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "saved_homes" ADD CONSTRAINT "saved_homes_buyer_id_buyer_profiles_user_id_fk" FOREIGN KEY ("buyer_id") REFERENCES "public"."buyer_profiles"("user_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "saved_homes" ADD CONSTRAINT "saved_homes_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_buyer_id_buyer_profiles_user_id_fk" FOREIGN KEY ("buyer_id") REFERENCES "public"."buyer_profiles"("user_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "booking_slot_case_fk" FOREIGN KEY ("slot_id","case_id") REFERENCES "public"."slots"("id","case_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "booking_buyer_membership_fk" FOREIGN KEY ("case_id","buyer_id") REFERENCES "public"."memberships"("case_id","user_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "case_selected_offer_scope_fk" FOREIGN KEY ("id","selected_offer_id") REFERENCES "public"."offers"("case_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "case_published_report_scope_fk" FOREIGN KEY ("id","published_report_id") REFERENCES "public"."reports"("case_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "command_receipts" ADD CONSTRAINT "command_receipts_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "command_receipts" ADD CONSTRAINT "receipt_member_fk" FOREIGN KEY ("case_id","actor_id") REFERENCES "public"."memberships"("case_id","user_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "counter_actions" ADD CONSTRAINT "counter_offer_case_fk" FOREIGN KEY ("case_id","offer_id") REFERENCES "public"."offers"("case_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_actor_id_actors_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."actors"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "facts" ADD CONSTRAINT "fact_document_property_fk" FOREIGN KEY ("document_id","property_id") REFERENCES "public"."documents"("id","property_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "job_files" ADD CONSTRAINT "job_files_uploaded_by_actors_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."actors"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "membership_actor_role_fk" FOREIGN KEY ("user_id","role") REFERENCES "public"."actors"("id","role") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_recipient_id_actors_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."actors"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notification_member_fk" FOREIGN KEY ("case_id","recipient_id") REFERENCES "public"."memberships"("case_id","user_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_buyer_id_buyer_profiles_user_id_fk" FOREIGN KEY ("buyer_id") REFERENCES "public"."buyer_profiles"("user_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offer_buyer_membership_fk" FOREIGN KEY ("case_id","buyer_id") REFERENCES "public"."memberships"("case_id","user_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "order_quote_case_fk" FOREIGN KEY ("quote_id","case_id") REFERENCES "public"."quotes"("id","case_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "buyer_profiles" ADD CONSTRAINT "buyer_profiles_user_id_actors_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."actors"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "property_questions" ADD CONSTRAINT "property_questions_asked_by_actors_id_fk" FOREIGN KEY ("asked_by") REFERENCES "public"."actors"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "property_questions" ADD CONSTRAINT "question_task_case_fk" FOREIGN KEY ("id","case_id") REFERENCES "public"."tasks"("id","case_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "property_questions" ADD CONSTRAINT "question_member_fk" FOREIGN KEY ("case_id","asked_by") REFERENCES "public"."memberships"("case_id","user_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "providers" ADD CONSTRAINT "providers_user_id_actors_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."actors"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "purchase_actions" ADD CONSTRAINT "purchase_actions_buyer_id_buyer_profiles_user_id_fk" FOREIGN KEY ("buyer_id") REFERENCES "public"."buyer_profiles"("user_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "purchase_actions" ADD CONSTRAINT "purchase_offer_buyer_fk" FOREIGN KEY ("offer_id","case_id","buyer_id") REFERENCES "public"."offers"("id","case_id","buyer_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "account_registrations" ADD CONSTRAINT "registration_actor_account_fk" FOREIGN KEY ("actor_id","account_id","role") REFERENCES "public"."actors"("id","account_id","role") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_uploaded_by_actors_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."actors"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "report_document_property_fk" FOREIGN KEY ("id","property_id") REFERENCES "public"."documents"("id","property_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "report_case_property_fk" FOREIGN KEY ("case_id","property_id") REFERENCES "public"."cases"("id","property_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "service_jobs" ADD CONSTRAINT "job_order_case_fk" FOREIGN KEY ("order_id","case_id") REFERENCES "public"."orders"("id","case_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "viewing_feedback" ADD CONSTRAINT "viewing_feedback_buyer_id_buyer_profiles_user_id_fk" FOREIGN KEY ("buyer_id") REFERENCES "public"."buyer_profiles"("user_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "viewing_feedback" ADD CONSTRAINT "feedback_booking_buyer_fk" FOREIGN KEY ("booking_id","buyer_id") REFERENCES "public"."bookings"("id","buyer_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "cases" DROP COLUMN "details";
--> statement-breakpoint
ALTER TABLE "facts" DROP COLUMN "source";
--> statement-breakpoint
ALTER TABLE "buyer_profiles" DROP COLUMN "saved";
--> statement-breakpoint
ALTER TABLE "properties" DROP COLUMN "details";
--> statement-breakpoint
ALTER TABLE "reports" DROP COLUMN "pages";
