"use client";
import { useState } from "react";
import { createAuthClient } from "@neondatabase/auth/next";
import Link from "next/link";
const authClient = createAuthClient();
export function AuthForm({
  signup,
  configured,
  demo,
  role,
}: {
  signup: boolean;
  configured: boolean;
  demo: boolean;
  role?: string;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="auth-card">
      <Link className="brand dark" href="/">
        <span className="brand-symbol">d</span>direct
        <span className="brand-dot">.</span>
      </Link>
      <h1>{signup ? "Find your way home." : "Welcome back."}</h1>
      <p>
        {signup
          ? "Create your Direct account."
          : "Sign in to your property workspace."}
      </p>
      {!configured ? (
        <div className="notice">
          <p>
            {demo
              ? "Create a local profile to try registration. Email sign-in is not connected in this preview."
              : "Account sign-in is not available yet. Please return when registration opens."}
          </p>
        </div>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            setBusy(true);
            setError("");
            try {
              const input = {
                email: String(f.get("email")),
                password: String(f.get("password")),
              };
              const result = signup
                ? await authClient.signUp.email({
                    ...input,
                    name: String(f.get("name")),
                  })
                : await authClient.signIn.email(input);
              if (result.error)
                setError(
                  result.error.message ?? "Sign-in could not be completed.",
                );
              else location.assign(`/profile${role ? `?add=${role}` : ""}`);
            } catch {
              setError(
                "Authentication is unavailable. Check your configuration and try again.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          {signup && (
            <label>
              Your name
              <input name="name" autoComplete="name" required />
            </label>
          )}
          <label>
            Email address
            <input name="email" type="email" autoComplete="email" required />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              minLength={8}
              autoComplete={signup ? "new-password" : "current-password"}
              required
            />
          </label>
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <button className="button primary full" disabled={busy}>
            {busy ? "Please wait…" : signup ? "Create account" : "Sign in"}
          </button>
        </form>
      )}
      <Link
        href={
          (signup ? "/auth/sign-in" : "/auth/sign-up") +
          (role ? `?role=${role}` : "")
        }
      >
        {signup ? "Already registered? Sign in" : "Create an account"}
      </Link>
      {demo && (
        <Link
          href={`/register${role ? `?role=${role}` : ""}`}
          className="button primary"
        >
          Create or resume a local profile
        </Link>
      )}
    </div>
  );
}
