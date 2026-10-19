ALTER TABLE "cases" DROP CONSTRAINT "case_price_positive";
--> statement-breakpoint
ALTER TABLE "cases" DROP CONSTRAINT "case_authority_amounts_valid";
--> statement-breakpoint
ALTER TABLE "counter_actions" DROP CONSTRAINT "counter_amount_version_valid";
--> statement-breakpoint
ALTER TABLE "offers" DROP CONSTRAINT "offer_positive";
--> statement-breakpoint
ALTER TABLE "orders" DROP CONSTRAINT "order_amounts_valid";
--> statement-breakpoint
ALTER TABLE "buyer_profiles" DROP CONSTRAINT "budget_positive";
--> statement-breakpoint
ALTER TABLE "quotes" DROP CONSTRAINT "quote_amount_positive";
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "provider_id" text;
--> statement-breakpoint
ALTER TABLE "buyer_profiles" ADD COLUMN "actor_role" text DEFAULT 'buyer' NOT NULL;
--> statement-breakpoint
ALTER TABLE "providers" ADD COLUMN "actor_role" text DEFAULT 'provider' NOT NULL;
--> statement-breakpoint
UPDATE orders o SET provider_id=q.provider_id FROM quotes q WHERE q.id=o.quote_id AND q.case_id=o.case_id;
--> statement-breakpoint
UPDATE orders o SET provider_id=j.provider_id FROM service_jobs j WHERE j.order_id=o.id AND o.quote_id IS NULL;
--> statement-breakpoint
CREATE INDEX "order_provider_idx" ON "orders" USING btree ("provider_id");
--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "order_id_case_provider_unique" UNIQUE("id","case_id","provider_id");
--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quote_id_case_provider_unique" UNIQUE("id","case_id","provider_id");
--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "case_price_positive" CHECK ("cases"."price_pence" > 0 and "cases"."price_pence" <= 9007199254740991);
--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "case_authority_amounts_valid" CHECK ("cases"."min_counter_pence">0 and "cases"."min_counter_pence"<=9007199254740991 and "cases"."spend_cap_pence">=0 and "cases"."spend_cap_pence"<=9007199254740991);
--> statement-breakpoint
ALTER TABLE "counter_actions" ADD CONSTRAINT "counter_amount_version_valid" CHECK ("counter_actions"."amount_pence">0 and "counter_actions"."amount_pence"<=9007199254740991 and "counter_actions"."offer_version">0 and "counter_actions"."mandate_version">0);
--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offer_positive" CHECK ("offers"."amount_pence">0 and "offers"."amount_pence"<=9007199254740991);
--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "order_quoted_provider_required" CHECK ("orders"."quote_id" is null or "orders"."provider_id" is not null);
--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "order_amounts_valid" CHECK ("orders"."amount_pence">0 and "orders"."amount_pence"<=9007199254740991 and "orders"."paid_pence">=0 and "orders"."paid_pence"<="orders"."amount_pence");
--> statement-breakpoint
ALTER TABLE "buyer_profiles" ADD CONSTRAINT "buyer_actor_role" CHECK ("buyer_profiles"."actor_role"='buyer');
--> statement-breakpoint
ALTER TABLE "buyer_profiles" ADD CONSTRAINT "budget_positive" CHECK ("buyer_profiles"."max_budget_pence" > 0 and "buyer_profiles"."max_budget_pence" <= 9007199254740991);
--> statement-breakpoint
ALTER TABLE "providers" ADD CONSTRAINT "provider_actor_role" CHECK ("providers"."actor_role"='provider');
--> statement-breakpoint
ALTER TABLE "providers" ADD CONSTRAINT "provider_status_valid" CHECK ("providers"."status" in ('draft','submitted','approved','changes_required','suspended'));
--> statement-breakpoint
ALTER TABLE "providers" ADD CONSTRAINT "provider_version_positive" CHECK ("providers"."version">0);
--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quote_amount_positive" CHECK ("quotes"."amount_pence">0 and "quotes"."amount_pence"<=9007199254740991);
--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_provider_id_providers_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."providers"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "order_quote_provider_fk" FOREIGN KEY ("quote_id","case_id","provider_id") REFERENCES "public"."quotes"("id","case_id","provider_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "buyer_profiles" ADD CONSTRAINT "buyer_actor_role_fk" FOREIGN KEY ("user_id","actor_role") REFERENCES "public"."actors"("id","role") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "providers" ADD CONSTRAINT "provider_actor_role_fk" FOREIGN KEY ("user_id","actor_role") REFERENCES "public"."actors"("id","role") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "service_jobs" ADD CONSTRAINT "job_order_provider_fk" FOREIGN KEY ("order_id","case_id","provider_id") REFERENCES "public"."orders"("id","case_id","provider_id") ON DELETE no action ON UPDATE no action;
