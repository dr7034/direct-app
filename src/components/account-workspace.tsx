"use client";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  House,
  Search,
  BriefcaseBusiness,
  Check,
  ShieldCheck,
  LockKeyhole,
} from "lucide-react";
import type { AccountSnapshot } from "@/lib/domain/accounts";
import type { AccountRole, RegistrationDetails } from "@/lib/domain/types";
import { Badge, Panel } from "./ui";
import { human } from "@/lib/format";
type State = {
  demo: boolean;
  profile: AccountSnapshot | null;
  localProfiles: { id: string; name: string }[];
};
const roleInfo = {
  seller: {
    title: "Seller",
    verb: "Sell a property",
    description:
      "Prepare your property, choose providers and manage your sale.",
    icon: House,
  },
  buyer: {
    title: "Buyer",
    verb: "Find your next home",
    description:
      "Keep your preferences, arrange viewings and follow your purchase.",
    icon: Search,
  },
  provider: {
    title: "Service provider",
    verb: "Work with Direct",
    description:
      "Introduce your business, quote for work and manage your jobs.",
    icon: BriefcaseBusiness,
  },
};
const roles: AccountRole[] = ["seller", "buyer", "provider"];
const timings = [
  "As soon as possible",
  "Within 3 months",
  "Within 6 months",
  "Just exploring",
];
async function request(url: string, options?: RequestInit) {
  const r = await fetch(url, options),
    v = await r.json();
  if (!r.ok) throw new Error(v.error ?? "Please try again.");
  return v;
}
function fields(e: FormEvent<HTMLFormElement>) {
  e.preventDefault();
  return new FormData(e.currentTarget);
}
function TextField({
  label,
  name,
  value = "",
  type = "text",
  required = true,
  children,
}: {
  label: string;
  name: string;
  value?: string;
  type?: string;
  required?: boolean;
  children?: ReactNode;
}) {
  return (
    <label>
      {label}
      <input
        name={name}
        type={type}
        defaultValue={value}
        required={required}
        maxLength={name === "email" ? 254 : name === "phone" ? 35 : 200}
      />
      {children}
    </label>
  );
}
function Choice({
  label,
  name,
  value,
  options,
}: {
  label: string;
  name: string;
  value?: string;
  options: string[];
}) {
  return (
    <label>
      {label}
      <select name={name} defaultValue={value}>
        {options.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </label>
  );
}
function SellerFields({ details: d }: { details: RegistrationDetails }) {
  return (
    <>
      <TextField label="Property address" name="address" value={d.address} />
      <div className="form-grid">
        <TextField label="Postcode" name="postcode" value={d.postcode} />
        <Choice
          label="Property type"
          name="propertyType"
          value={d.propertyType}
          options={[
            "Flat",
            "Terraced house",
            "Semi-detached house",
            "Detached house",
            "Other",
          ]}
        />
      </div>
      <div className="form-grid">
        <Choice
          label="Your relationship to the property"
          name="relationship"
          value={d.relationship}
          options={["Sole owner", "Joint owner", "Authorised representative"]}
        />
        <Choice
          label="When are you thinking of selling?"
          name="sellingWhen"
          value={d.sellingWhen}
          options={timings}
        />
      </div>
      <label>
        Anything we should know? <span className="muted">Optional</span>
        <textarea
          name="notes"
          defaultValue={d.notes ?? ""}
          maxLength={2000}
          rows={3}
        />
      </label>
    </>
  );
}
function BuyerSearchFields({ details: d }: { details: RegistrationDetails }) {
  return (
    <>
      <TextField
        label="Where would you like to buy?"
        name="locations"
        value={d.locations}
      />
      <div className="form-grid">
        <label>
          Minimum bedrooms
          <input
            name="bedrooms"
            type="number"
            min={0}
            max={10}
            defaultValue={d.bedrooms ?? 2}
            required
          />
        </label>
        <Choice
          label="When are you hoping to move?"
          name="movingWhen"
          value={d.movingWhen}
          options={timings}
        />
      </div>
    </>
  );
}
function extract(role: AccountRole, f: FormData): Record<string, unknown> {
  if (role === "seller")
    return Object.fromEntries(
      [
        "address",
        "postcode",
        "propertyType",
        "relationship",
        "sellingWhen",
        "notes",
      ].map((k) => [k, String(f.get(k) ?? "")]),
    );
  if (role === "buyer")
    return {
      locations: String(f.get("locations")),
      bedrooms: Number(f.get("bedrooms")),
      movingWhen: String(f.get("movingWhen")),
      maxBudget: Math.round(Number(f.get("maxBudget")) * 100),
      chain: f.get("chain"),
      funding: f.get("funding"),
    };
  return {
    name: f.get("business"),
    description: f.get("description"),
    coverage: f.get("coverage"),
    contactEmail: f.get("contactEmail"),
  };
}
export function AccountWorkspace({
  registration = false,
}: {
  registration?: boolean;
}) {
  const [s, setState] = useState<State | null>(null),
    [chosen, setChosen] = useState<AccountRole | null>(null),
    [newAccount, setNewAccount] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [editing, setEditing] = useState<AccountRole | null>(null);
  const load = async () => {
    const data: State = await request("/api/account");
    setState(data);
    return data;
  };
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search),
      role = params.get("role") ?? params.get("add");
    if (roles.includes(role as AccountRole)) setChosen(role as AccountRole);
    if (registration && params.get("new") === "1") setNewAccount(true);
    void request("/api/account")
      .then((v) => {
        if (active) setState(v);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [registration]);
  const send = async (payload: Record<string, unknown>, navigate = false) => {
    if (busy) return false;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await request("/api/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (navigate && result.href) {
        window.location.assign(result.href);
        return true;
      }
      await load();
      setMessage(result.message ?? "Saved.");
      return true;
    } catch (e) {
      setError((e as Error).message);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const sample = async () => {
    setBusy(true);
    setError("");
    try {
      await request("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actorId: "seller" }),
      });
      window.location.assign("/workspace/overview");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  const p = s?.profile,
    creating = !p || newAccount,
    selected =
      chosen && !p?.roles.some((r) => r.role === chosen) ? chosen : null;
  useEffect(() => {
    if (chosen || editing) {
      document
        .querySelector(".account-role-editor")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [chosen, editing, creating]);
  const choose = (role: AccountRole) => {
    setChosen(role);
    setError("");
    setMessage("");
  };
  return (
    <div className="account-shell">
      <header className="account-topbar">
        <Link className="brand dark" href="/profile">
          <span className="brand-symbol">d</span>direct
          <span className="brand-dot">.</span>
        </Link>
        <div>
          <Link href="/homes/learmonth-gardens" className="text-button">
            Explore a home <ArrowUpRight size={15} />
          </Link>
          {p && !creating && (
            <span className="account-avatar" aria-label={p.account.name}>
              {p.account.name
                .split(/\s+/)
                .slice(0, 2)
                .map((x) => x[0])
                .join("")}
            </span>
          )}
        </div>
      </header>
      {s?.demo && (
        <div className="account-local-note">
          Local preview. Profiles are saved on this computer; sign-in and
          identity verification are not connected.
        </div>
      )}
      <main className="account-main" id="main-content">
        {error && (
          <div className="error-banner" role="alert">
            {error}
            <button
              className="text-button"
              onClick={() =>
                load()
                  .then(() => setError(""))
                  .catch((e) => setError(e.message))
              }
            >
              Refresh
            </button>
          </div>
        )}
        {message && (
          <div className="service-feedback" role="status">
            <Check size={18} />
            {message}
          </div>
        )}
        {!s ? (
          <p>Loading your profile…</p>
        ) : creating ? (
          <>
            <div className="registration-heading">
              <h1>How will you use Direct?</h1>
              <p>
                One account for selling, buying and providing services.
                <br />
                Start with one profile. You can add the others whenever you need
                them.
              </p>
            </div>
            <div
              className="registration-roles"
              role="group"
              aria-label="Choose your first profile"
            >
              {roles.map((role) => {
                const { icon: Icon, ...info } = roleInfo[role];
                return (
                  <button
                    type="button"
                    key={role}
                    className={`registration-role ${chosen === role ? "selected" : ""}`}
                    onClick={() => choose(role)}
                    aria-pressed={chosen === role}
                  >
                    <span className="registration-role-icon">
                      <Icon size={25} />
                    </span>
                    <div>
                      <h2>{info.verb}</h2>
                      <p>{info.description}</p>
                    </div>
                    <span className="registration-choice">
                      {chosen === role ? (
                        <Check size={16} />
                      ) : (
                        <ArrowRight size={16} />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
            {chosen && (
              <div className="registration-layout">
                <Panel
                  className="account-role-editor"
                  title={`Create your ${roleInfo[chosen].title.toLowerCase()} profile`}
                  description="Start with your contact details."
                >
                  <div className="account-pad">
                    {s.demo ? (
                      <form
                        onSubmit={async (e) => {
                          const f = fields(e);
                          if (
                            await send({
                              action: "create_local",
                              name: f.get("name"),
                              email: f.get("email"),
                              phone: f.get("phone"),
                            })
                          ) {
                            window.history.replaceState(
                              null,
                              "",
                              `/profile?add=${chosen}`,
                            );
                            setNewAccount(false);
                          }
                        }}
                      >
                        <TextField label="Your full name" name="name" />
                        <TextField
                          label="Email address"
                          name="email"
                          type="email"
                        />
                        <TextField
                          label="Phone number"
                          name="phone"
                          type="tel"
                          required={false}
                        >
                          <small>
                            Optional. Used for arranging the next steps.
                          </small>
                        </TextField>
                        <button className="button primary" disabled={busy}>
                          Create local profile <ArrowRight size={16} />
                        </button>
                        <p className="account-help">
                          This local preview does not send a verification email
                          or create a Neon login.
                        </p>
                      </form>
                    ) : (
                      <>
                        <p>
                          Create an account or sign in, then complete your{" "}
                          {roleInfo[chosen].title.toLowerCase()} details.
                        </p>
                        <div className="account-actions">
                          <Link
                            className="button primary"
                            href={`/auth/sign-up?role=${chosen}`}
                          >
                            Create account
                          </Link>
                          <Link
                            className="button"
                            href={`/auth/sign-in?role=${chosen}`}
                          >
                            Sign in
                          </Link>
                        </div>
                      </>
                    )}
                  </div>
                </Panel>
                <aside className="registration-aside">
                  <h2>What happens next?</h2>
                  <p>
                    {chosen === "seller"
                      ? "Tell us about your property and when you want to sell. Ownership and agency instructions are checked before a sale workspace is activated."
                      : chosen === "buyer"
                        ? "Set your location, budget and timing. Your maximum budget stays private, and you choose what readiness information to share."
                        : "Add your business and coverage area. You can complete your evidence in the provider workspace for the case team to review."}
                  </p>
                  <div>
                    <LockKeyhole size={19} />
                    <p>
                      Your profiles stay separate, with access matched to the
                      work you’re doing.
                    </p>
                  </div>
                </aside>
              </div>
            )}
            {s.demo && (
              <div className="registration-local-options">
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={sample}
                >
                  Explore the existing sample sale <ArrowRight size={15} />
                </button>
                {s.localProfiles.length > 0 && (
                  <details>
                    <summary>Saved local profiles</summary>
                    <p>
                      Local preview only: reopen a profile stored on this
                      computer.
                    </p>
                    <div className="account-local-list">
                      {s.localProfiles.map((a) => (
                        <button
                          className="button"
                          key={a.id}
                          disabled={busy}
                          onClick={() =>
                            send({ action: "resume_local", id: a.id }, true)
                          }
                        >
                          {a.name}
                          <ArrowRight size={15} />
                        </button>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            )}
          </>
        ) : (
          <>
            <div className="account-page-head">
              <div>
                <p className="account-greeting">Your Direct account</p>
                <h1>{p.account.name}</h1>
                <p>Manage your details and choose how you use Direct.</p>
              </div>
              {p.actor && (
                <Link
                  className="button"
                  href={
                    p.actor.role === "provider"
                      ? "/provider"
                      : "/workspace/overview"
                  }
                >
                  Return to workspace <ArrowUpRight size={16} />
                </Link>
              )}
            </div>
            <div className="account-layout">
              <div className="account-profiles">
                <Panel
                  title="Your profiles"
                  description="Register for each side of Direct using the same account."
                >
                  <div className="account-role-list">
                    {roles.map((role) => {
                      const entry = p.roles.find((r) => r.role === role),
                        info = roleInfo[role],
                        Icon = info.icon;
                      const status =
                        role === "provider" && entry
                          ? human(p.provider?.status ?? "draft")
                          : entry?.status === "ownership_review"
                            ? "Ownership review needed"
                            : entry?.status === "awaiting_case"
                              ? "Workspace setup needed"
                              : entry
                                ? "Registered"
                                : "Not registered";
                      return (
                        <article className="account-role-row" key={role}>
                          <span
                            className={`account-role-icon ${entry ? "registered" : ""}`}
                          >
                            <Icon size={23} />
                          </span>
                          <div>
                            <div className="account-role-title">
                              <h2>{info.title}</h2>
                              {entry && (
                                <Badge
                                  tone={
                                    entry.status === "active" &&
                                    (role !== "provider" ||
                                      p.provider?.status === "approved")
                                      ? "green"
                                      : "amber"
                                  }
                                >
                                  {status}
                                </Badge>
                              )}
                            </div>
                            <p>
                              {entry
                                ? role === "seller"
                                  ? (entry.details.address ??
                                    "Your registered sale")
                                  : role === "buyer"
                                    ? (entry.details.locations ??
                                      "Your private home search")
                                    : p.provider?.name
                                : info.description}
                            </p>
                            {entry && (
                              <div className="account-role-actions">
                                {entry.status === "active" && (
                                  <button
                                    className="text-button"
                                    disabled={busy}
                                    onClick={() =>
                                      send(
                                        { action: "select_role", role },
                                        true,
                                      )
                                    }
                                  >
                                    Open{" "}
                                    {role === "provider" ? "provider" : role}{" "}
                                    workspace <ArrowUpRight size={14} />
                                  </button>
                                )}
                                {role !== "provider" && (
                                  <button
                                    className="text-button"
                                    onClick={() => {
                                      setEditing(
                                        editing === role ? null : role,
                                      );
                                      setChosen(null);
                                    }}
                                  >
                                    Edit{" "}
                                    {role === "seller" ? "property" : "search"}{" "}
                                    details
                                  </button>
                                )}
                                {role === "buyer" &&
                                  entry.status === "active" && (
                                    <button
                                      className="text-button"
                                      disabled={busy}
                                      onClick={async () => {
                                        if (
                                          await send({
                                            action: "select_role",
                                            role,
                                          })
                                        )
                                          window.location.assign(
                                            "/workspace/buyer-profile",
                                          );
                                      }}
                                    >
                                      Budget & readiness
                                    </button>
                                  )}
                              </div>
                            )}
                            {entry &&
                              role === "seller" &&
                              entry.status === "ownership_review" && (
                                <p className="account-role-next">
                                  Next: verify ownership and agree agency
                                  instructions. Your property details are saved;
                                  no listing has been published.
                                </p>
                              )}
                            {entry && entry.status === "awaiting_case" && (
                              <p className="account-role-next">
                                Your profile is saved. A verified case
                                connection is needed before the workspace can be
                                activated.
                              </p>
                            )}
                          </div>
                          {!entry && (
                            <button
                              className="button compact"
                              disabled={busy}
                              onClick={() => {
                                choose(role);
                                setEditing(null);
                              }}
                            >
                              Register as{" "}
                              {role === "provider" ? "provider" : role}
                            </button>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </Panel>
                {selected && (
                  <Panel
                    className="account-role-editor"
                    title={`Register as a ${roleInfo[selected].title.toLowerCase()}`}
                    action={
                      <button
                        className="text-button"
                        onClick={() => setChosen(null)}
                      >
                        Cancel
                      </button>
                    }
                  >
                    <div className="account-pad">
                      <RoleRegistration
                        key={selected}
                        role={selected}
                        email={p.account.email}
                        busy={busy}
                        onSubmit={async (details) => {
                          if (
                            await send({
                              action: "register_role",
                              version: p.account.version,
                              role: selected,
                              details,
                              confirmed: true,
                            })
                          ) {
                            window.history.replaceState(null, "", "/profile");
                            setChosen(null);
                            setMessage(
                              selected === "seller"
                                ? "Seller profile saved. Ownership review is the next step."
                                : selected === "provider"
                                  ? "Provider profile created. Open your workspace to submit your evidence for approval."
                                  : "Buyer profile created. Your budget is private and sharing is off.",
                            );
                          }
                        }}
                      />
                    </div>
                  </Panel>
                )}
                {editing &&
                  editing !== "provider" &&
                  (() => {
                    const entry = p.roles.find((r) => r.role === editing);
                    if (!entry) return null;
                    return (
                      <Panel
                        className="account-role-editor"
                        title={
                          editing === "seller"
                            ? "Your property details"
                            : "Your search preferences"
                        }
                        action={
                          <button
                            className="text-button"
                            onClick={() => setEditing(null)}
                          >
                            Close
                          </button>
                        }
                      >
                        <form
                          className="account-pad"
                          key={entry.role + entry.version}
                          onSubmit={async (e) => {
                            const f = fields(e);
                            if (
                              await send({
                                action: "save_registration",
                                role: editing,
                                version: entry.version,
                                details: extract(editing, f),
                              })
                            )
                              setEditing(null);
                          }}
                        >
                          {editing === "seller" ? (
                            <SellerFields details={entry.details} />
                          ) : (
                            <BuyerSearchFields details={entry.details} />
                          )}
                          <button className="button primary" disabled={busy}>
                            Save{" "}
                            {editing === "seller"
                              ? "property details"
                              : "search preferences"}
                          </button>
                        </form>
                      </Panel>
                    );
                  })()}
                {!p.roles.length && !selected && (
                  <p className="account-help">
                    Choose a profile above to get started.
                  </p>
                )}
              </div>
              <aside>
                <Panel title="Your contact details">
                  <form
                    className="account-pad"
                    key={p.account.version}
                    onSubmit={(e) => {
                      const f = fields(e);
                      void send({
                        action: "save_account",
                        version: p.account.version,
                        name: f.get("name"),
                        phone: f.get("phone"),
                      });
                    }}
                  >
                    <TextField
                      label="Full name"
                      name="name"
                      value={p.account.name}
                    />
                    <label>
                      Email address
                      <input value={p.account.email} readOnly type="email" />
                      <small>
                        {s.demo
                          ? "Local profile address. Email has not been verified."
                          : "Managed by your sign-in account."}
                      </small>
                    </label>
                    <TextField
                      label="Phone number"
                      name="phone"
                      type="tel"
                      value={p.account.phone}
                      required={false}
                    />
                    <button className="button" disabled={busy}>
                      Save contact details
                    </button>
                  </form>
                </Panel>
                <div className="account-privacy">
                  <ShieldCheck size={21} />
                  <h3>One account. Separate permissions.</h3>
                  <p>
                    Your buyer budget and notes stay private. Registering as a
                    seller starts ownership review. Providers need approval
                    before accepting work.
                  </p>
                  <p>Case-team and solicitor access are assigned separately.</p>
                </div>
                {s.demo && (
                  <Link className="text-button" href="/register?new=1">
                    Create or resume a local profile <ArrowRight size={14} />
                  </Link>
                )}
              </aside>
            </div>
          </>
        )}
      </main>
      <footer className="account-footer">
        <span>Direct · Scotland</span>
        <span>Your property. Your decisions.</span>
      </footer>
    </div>
  );
}
function RoleRegistration({
  role,
  email,
  busy,
  onSubmit,
}: {
  role: AccountRole;
  email: string;
  busy: boolean;
  onSubmit: (details: Record<string, unknown>) => Promise<void>;
}) {
  return (
    <form
      onSubmit={(e) => {
        const f = fields(e);
        void onSubmit(extract(role, f));
      }}
    >
      {role === "seller" ? (
        <SellerFields details={{}} />
      ) : role === "buyer" ? (
        <>
          <BuyerSearchFields details={{}} />
          <label>
            Maximum purchase budget · £
            <input
              name="maxBudget"
              type="number"
              min={1}
              max={100000000}
              step="0.01"
              required
            />
            <small>
              <LockKeyhole size={12} />
              Private to your buyer profile.
            </small>
          </label>
          <div className="form-grid">
            <Choice
              label="Chain position"
              name="chain"
              options={["No chain", "Property to sell", "Property under offer"]}
            />
            <Choice
              label="Funding approach"
              name="funding"
              options={["Mortgage", "Cash", "Cash and mortgage"]}
            />
          </div>
          <p className="account-help">
            Readiness starts as unverified. Sharing with sellers is off until
            you choose to enable it.
          </p>
        </>
      ) : (
        <>
          <TextField label="Business or trading name" name="business" />
          <label>
            Services and experience
            <textarea
              name="description"
              minLength={8}
              maxLength={3000}
              rows={3}
              required
            />
          </label>
          <TextField label="Areas you cover" name="coverage" />
          <TextField
            label="Business contact email"
            name="contactEmail"
            type="email"
            value={email}
          />
          <p className="account-help">
            The current service marketplace covers photography and floorplans.
            Add insurance and professional evidence in your provider workspace
            before requesting approval.
          </p>
        </>
      )}
      <label className="checkbox-label">
        <input type="checkbox" required />I confirm these details are accurate.{" "}
        {role === "seller"
          ? "I understand ownership and agency authority still need to be checked."
          : role === "provider"
            ? "I understand the case team must approve my business before I accept work."
            : "I understand this does not verify my funding."}
      </label>
      <button className="button primary" disabled={busy}>
        Create {roleInfo[role].title.toLowerCase()} profile{" "}
        <ArrowRight size={16} />
      </button>
    </form>
  );
}
