import { Inngest } from "inngest";
import { eq } from "drizzle-orm";
import { getDb } from "../db";
import { outbox } from "../db/schema";
export const inngest = new Inngest({ id: "direct" });
// Reconciliation is useful before a delivery adapter exists; never claim a message was sent.
export const reconcileOutbox = inngest.createFunction(
  {
    id: "reconcile-outbox",
    triggers: [{ event: "direct/outbox.reconcile" }],
    retries: 3,
  },
  async ({ step }) =>
    step.run("count-pending-deliveries", async () => {
      const db = await getDb();
      const pending = await db
        .select({ id: outbox.id })
        .from(outbox)
        .where(eq(outbox.status, "awaiting_integration"));
      return { pending: pending.length, deliveryConnected: false };
    }),
);
