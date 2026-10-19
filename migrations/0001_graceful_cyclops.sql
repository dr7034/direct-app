CREATE TABLE "notifications" (
	"id" text PRIMARY KEY NOT NULL,
	"case_id" text NOT NULL,
	"recipient_id" text NOT NULL,
	"dedupe_key" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"href" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "property_questions" (
	"id" text PRIMARY KEY NOT NULL,
	"case_id" text NOT NULL,
	"asked_by" text NOT NULL,
	"question" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"answer" text,
	"sources" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"answered_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "purchase_actions" (
	"id" text PRIMARY KEY NOT NULL,
	"case_id" text NOT NULL,
	"offer_id" text NOT NULL,
	"buyer_id" text NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "report_findings" (
	"id" text PRIMARY KEY NOT NULL,
	"report_id" text NOT NULL,
	"page" integer NOT NULL,
	"label" text NOT NULL,
	"value" text NOT NULL,
	"group" text NOT NULL,
	"excerpt" text NOT NULL,
	"adverse" boolean DEFAULT false NOT NULL,
	"limitation" boolean DEFAULT false NOT NULL,
	"review" text DEFAULT 'pending' NOT NULL,
	"review_note" text DEFAULT '' NOT NULL,
	"reviewed_by" text,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "finding_page_positive" CHECK ("report_findings"."page">0)
);
--> statement-breakpoint
CREATE TABLE "reports" (
	"id" text PRIMARY KEY NOT NULL,
	"case_id" text NOT NULL,
	"checksum" text NOT NULL,
	"original_name" text NOT NULL,
	"uploaded_by" text NOT NULL,
	"status" text DEFAULT 'in_review' NOT NULL,
	"pages" jsonb NOT NULL,
	"warnings" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "viewing_feedback" (
	"booking_id" text PRIMARY KEY NOT NULL,
	"buyer_id" text NOT NULL,
	"interest" text NOT NULL,
	"positives" text NOT NULL,
	"concerns" text NOT NULL,
	"follow_up" boolean NOT NULL,
	"status" text DEFAULT 'shared' NOT NULL,
	"seller_response" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "property_questions" ADD CONSTRAINT "property_questions_id_tasks_id_fk" FOREIGN KEY ("id") REFERENCES "public"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "property_questions" ADD CONSTRAINT "property_questions_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_actions" ADD CONSTRAINT "purchase_actions_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_actions" ADD CONSTRAINT "purchase_actions_offer_id_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."offers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_findings" ADD CONSTRAINT "report_findings_report_id_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."reports"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_id_documents_id_fk" FOREIGN KEY ("id") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "viewing_feedback" ADD CONSTRAINT "viewing_feedback_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "notification_dedupe" ON "notifications" USING btree ("recipient_id","dedupe_key");--> statement-breakpoint
CREATE INDEX "notification_recipient_idx" ON "notifications" USING btree ("recipient_id","created_at");--> statement-breakpoint
CREATE INDEX "question_case_idx" ON "property_questions" USING btree ("case_id","status");--> statement-breakpoint
CREATE INDEX "question_asker_idx" ON "property_questions" USING btree ("asked_by");--> statement-breakpoint
CREATE INDEX "purchase_buyer_idx" ON "purchase_actions" USING btree ("buyer_id","case_id");--> statement-breakpoint
CREATE INDEX "finding_report_idx" ON "report_findings" USING btree ("report_id");--> statement-breakpoint
CREATE UNIQUE INDEX "report_case_checksum" ON "reports" USING btree ("case_id","checksum");--> statement-breakpoint
CREATE INDEX "report_case_idx" ON "reports" USING btree ("case_id");--> statement-breakpoint
CREATE INDEX "feedback_buyer_idx" ON "viewing_feedback" USING btree ("buyer_id");