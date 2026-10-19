CREATE TABLE "job_files" (
	"id" text PRIMARY KEY NOT NULL,
	"order_id" text NOT NULL,
	"uploaded_by" text NOT NULL,
	"name" text NOT NULL,
	"mime_type" text NOT NULL,
	"size" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "job_file_size" CHECK ("job_files"."size" > 0 AND "job_files"."size" <= 15728640)
);
--> statement-breakpoint
CREATE TABLE "job_updates" (
	"id" text PRIMARY KEY NOT NULL,
	"order_id" text NOT NULL,
	"actor_name" text NOT NULL,
	"kind" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "providers" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"details" jsonb NOT NULL,
	"review_note" text DEFAULT '' NOT NULL,
	"reviewed_by" text,
	CONSTRAINT "providers_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "service_jobs" (
	"order_id" text PRIMARY KEY NOT NULL,
	"provider_id" text NOT NULL,
	"case_id" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"details" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "provider_id" text;--> statement-breakpoint
ALTER TABLE "job_files" ADD CONSTRAINT "job_files_order_id_service_jobs_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."service_jobs"("order_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_updates" ADD CONSTRAINT "job_updates_order_id_service_jobs_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."service_jobs"("order_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_jobs" ADD CONSTRAINT "service_jobs_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_jobs" ADD CONSTRAINT "service_jobs_provider_id_providers_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."providers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_jobs" ADD CONSTRAINT "service_jobs_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "job_file_order_idx" ON "job_files" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "job_update_order_idx" ON "job_updates" USING btree ("order_id","created_at");--> statement-breakpoint
CREATE INDEX "provider_status_idx" ON "providers" USING btree ("status");--> statement-breakpoint
CREATE INDEX "job_provider_idx" ON "service_jobs" USING btree ("provider_id");--> statement-breakpoint
CREATE INDEX "job_case_idx" ON "service_jobs" USING btree ("case_id");--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_provider_id_providers_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."providers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "quote_provider_idx" ON "quotes" USING btree ("provider_id");