import { DirectApp } from "@/components/direct-app";
import { notFound } from "next/navigation";
export default async function Property({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  if ((await params).slug !== "learmonth-gardens") notFound();
  return <DirectApp initialSection="home" publicView />;
}
