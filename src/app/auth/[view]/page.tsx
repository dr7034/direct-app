import { AuthForm } from "@/components/auth-form";
import { notFound } from "next/navigation";
import { isLocalDemo } from "@/lib/auth/session";
export default async function AuthPage({
  params,
  searchParams,
}: {
  params: Promise<{ view: string }>;
  searchParams: Promise<{ role?: string }>;
}) {
  const { view } = await params;
  const { role: requestedRole } = await searchParams;
  const role = ["seller", "buyer", "provider"].includes(requestedRole ?? "")
    ? requestedRole
    : undefined;
  if (!["sign-in", "sign-up"].includes(view)) notFound();
  return (
    <main className="auth-page">
      <AuthForm
        signup={view === "sign-up"}
        demo={await isLocalDemo()}
        role={role}
        configured={
          !!process.env.NEON_AUTH_BASE_URL &&
          !!process.env.NEON_AUTH_COOKIE_SECRET
        }
      />
    </main>
  );
}
