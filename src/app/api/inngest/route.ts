import { serve } from "inngest/next";
import { inngest, reconcileOutbox } from "@/lib/integrations/workflows";
export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [reconcileOutbox],
});
