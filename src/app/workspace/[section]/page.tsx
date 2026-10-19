import { DirectApp } from "@/components/direct-app";
import { AccountWorkspace } from "@/components/account-workspace";
import { notFound } from "next/navigation";
export default async function Workspace({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (section === "profile") return <AccountWorkspace />;
  if (
    ![
      "overview",
      "evidence",
      "suppliers",
      "viewings",
      "offers",
      "sale",
      "costs",
      "activity",
      "mandate",
      "profile",
      "buyer-profile",
      "operations",
      "reports",
      "work",
      "inbox",
    ].includes(section)
  )
    notFound();
  return <DirectApp initialSection={section} />;
}
