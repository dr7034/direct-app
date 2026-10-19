CREATE TABLE "accounts" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"auth_kind" text NOT NULL,
	"active_role" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accounts_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "account_registrations" (
	"account_id" text NOT NULL,
	"role" text NOT NULL,
	"actor_id" text,
	"status" text NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_registrations_account_id_role_pk" PRIMARY KEY("account_id","role"),
	CONSTRAINT "account_registrations_actor_id_unique" UNIQUE("actor_id"),
	CONSTRAINT "registration_public_role" CHECK ("account_registrations"."role" in ('seller', 'buyer', 'provider'))
);
--> statement-breakpoint
ALTER TABLE "account_registrations" ADD CONSTRAINT "account_registrations_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "registration_status_idx" ON "account_registrations" USING btree ("role","status");