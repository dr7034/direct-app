DROP INDEX "finding_report_idx";--> statement-breakpoint
ALTER TABLE "report_findings" ADD CONSTRAINT "finding_report_page_fk" FOREIGN KEY ("report_id","page") REFERENCES "public"."report_pages"("report_id","page_number") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "finding_report_idx" ON "report_findings" USING btree ("report_id","page");--> statement-breakpoint
ALTER TABLE "report_findings" ADD CONSTRAINT "finding_review_valid" CHECK ("report_findings"."review" in ('pending','approved','rejected'));