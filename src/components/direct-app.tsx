"use client";
import { useState, useEffect, useCallback, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  House,
  Files,
  CalendarDays,
  Handshake,
  ArrowUpRight,
  ArrowRight,
  ChevronRight,
  ChevronDown,
  Check,
  Plus,
  Pause,
  Play,
  Settings2,
  LogOut,
  Wallet,
  Activity,
  BriefcaseBusiness,
  ShieldCheck,
  Search,
  Menu,
  X,
  Download,
  BedDouble,
  Bath,
  Maximize2,
  MapPin,
  Clock3,
  Users,
  CheckCircle2,
  Send,
  MessageSquareText,
  Heart,
  Info,
  AlertCircle,
  ExternalLink,
  Leaf,
  LockKeyhole,
  SlidersHorizontal,
  Building2,
  FileText,
  RotateCw,
  Ellipsis,
} from "lucide-react";
import type { Snapshot } from "@/lib/domain/service";
import type { Actor } from "@/lib/domain/types";
import { ServiceJobBoard, ProviderApplications } from "./provider-workspace";
import {
  ReportsWorkspace,
  Inbox,
  WorkDesk,
  ViewingJourney,
  PurchaseActions,
  ClosingNotice,
} from "./journey-workspace";
import {
  currency,
  dateTime,
  dateOnly,
  human,
  nextDate,
  propertyStatus,
} from "@/lib/format";
import {
  Badge,
  Panel,
  Empty,
  ActionLink,
  Dialog,
  StatusIcon,
  SourceLabel,
} from "./ui";
type State = Snapshot & { demo: boolean };
type Modal = { type: string; id?: string } | null;
type Run = (type: string, payload: Record<string, unknown>) => Promise<boolean>;
type Props = {
  s: State;
  run: Run;
  open: (m: Modal) => void;
  go: (section: string) => void;
  busy: boolean;
};
const navItems = [
  ["overview", "Overview", LayoutDashboard],
  ["work", "Direct at work", CheckCircle2],
  ["inbox", "Your inbox", MessageSquareText],
  ["reports", "Home Report review", FileText],
  ["evidence", "Property record", Files],
  ["suppliers", "Your providers", BriefcaseBusiness],
  ["viewings", "Viewings", CalendarDays],
  ["offers", "Offers", Handshake],
  ["sale", "Sale progress", House],
  ["costs", "Costs", Wallet],
  ["activity", "Activity", Activity],
] as const;
const pageNames: Record<string, string> = {
  overview: "Overview",
  evidence: "Property record",
  suppliers: "Your providers",
  viewings: "Viewings",
  offers: "Offers",
  sale: "Sale progress",
  costs: "Costs",
  activity: "Activity",
  mandate: "Agency instructions",
  profile: "Your buyer profile",
  "buyer-profile": "Your buyer profile",
  operations: "Case queue",
  reports: "Home Report review",
  work: "Direct at work",
  inbox: "Your inbox",
};
async function request(url: string, options?: RequestInit) {
  const res = await fetch(url, options);
  const value = await res.json();
  if (!res.ok)
    throw new Error(value.error ?? "Something went wrong. Try again.");
  return value;
}
export function DirectApp({
  initialSection,
  publicView = false,
}: {
  initialSection: string;
  publicView?: boolean;
}) {
  const router = useRouter();
  const [s, setState] = useState<State | null>(null);
  const [personas, setPersonas] = useState<Actor[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  const [modal, setModal] = useState<Modal>(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [chat, setChat] = useState(false);
  const reload = useCallback(async () => {
    setState(await request("/api/state" + (publicView ? "?public=1" : "")));
  }, [publicView]);
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const session = await request("/api/session");
        if (!active) return;
        if (!publicView && !session.identity) {
          router.replace("/register");
          return;
        }
        if (!publicView && !session.actor) {
          router.replace("/profile");
          return;
        }
        if (session.actor?.role === "provider" && !publicView) {
          router.replace("/provider");
          return;
        }
        setPersonas(session.personas);
        if (active) await reload();
      } catch (e) {
        if (active) setError((e as Error).message);
      }
    })();
    return () => {
      active = false;
    };
  }, [reload, publicView]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 6000);
    return () => clearTimeout(timer);
  }, [toast]);
  const go = (section: string) => {
    setMobileNav(false);
    router.push(`/workspace/${section}`);
  };
  const run: Run = async (type, payload) => {
    if (busy) return false;
    setBusy(true);
    setError("");
    try {
      const result = await request("/api/commands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          payload,
          expectedVersion: s?.case.version,
          idempotencyKey: crypto.randomUUID(),
        }),
      });
      await reload();
      setToast(result.message);
      setModal(null);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const switchActor = async (id: string) => {
    setBusy(true);
    try {
      const session = await request("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actorId: id }),
      });
      if (session.actor?.role === "provider") {
        router.push("/provider");
        return;
      }
      setError("");
      setModal(null);
      await reload();
      if (
        initialSection === "home" ||
        !["overview", "evidence", "viewings", "offers"].includes(initialSection)
      )
        router.push("/workspace/overview");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const beginViewing = async () => {
    try {
      const actor = publicView
        ? (await request("/api/session")).actor
        : s?.actor;
      if (!actor) {
        router.push("/register?role=buyer");
        return;
      }
      if (actor.role !== "buyer") {
        router.push("/profile?add=buyer");
        return;
      }
      router.push("/workspace/viewings");
    } catch (e) {
      setError((e as Error).message);
    }
  };
  if (!s)
    return (
      <main className="loading-screen">
        <div className="brand dark">
          <span className="brand-symbol">d</span>direct
          <span className="brand-dot">.</span>
        </div>
        {error ? (
          <>
            <h1>Let’s get your workspace connected.</h1>
            <p role="alert">{error}</p>
            <Link className="button primary" href="/auth/sign-in">
              Sign in
            </Link>
            <button className="button" onClick={() => location.reload()}>
              Try again
            </button>
          </>
        ) : (
          <>
            <div className="loading-bar" />
            <p>Opening your property workspace…</p>
          </>
        )}
      </main>
    );
  const buyer = s.actor?.role === "buyer";
  const legal = s.actor?.role === "solicitor";
  const staff = s.actor?.role === "operations";
  const props = { s, run, open: setModal, go, busy };
  return (
    <div className={publicView ? "public-shell" : "app-shell"}>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      {!publicView && (
        <>
          <aside className={`sidebar ${mobileNav ? "is-open" : ""}`}>
            <Link href="/workspace/overview" className="brand">
              <span className="brand-symbol">d</span>direct
              <span className="brand-dot">.</span>
            </Link>
            <div className="workspace-label">
              {buyer
                ? "Your next home"
                : legal
                  ? "Solicitor workspace"
                  : staff
                    ? "Operations workspace"
                    : "Your seller workspace"}
            </div>
            <div className="property-switch">
              <div className="property-mini">
                <House size={18} />
              </div>
              <div>
                <strong>Learmonth Gardens</strong>
                <span>Edinburgh, EH4</span>
              </div>
              <ChevronDown size={14} />
            </div>
            <nav aria-label="Main navigation">
              {navItems
                .filter(([key]) =>
                  buyer
                    ? [
                        "overview",
                        "evidence",
                        "viewings",
                        "offers",
                        "sale",
                        "work",
                        "inbox",
                      ].includes(key)
                    : legal
                      ? [
                          "overview",
                          "evidence",
                          "offers",
                          "sale",
                          "reports",
                          "work",
                          "inbox",
                        ].includes(key)
                      : true,
                )
                .map(([key, label, Icon]) => (
                  <Link
                    key={key}
                    className={`nav-item ${initialSection === key ? "active" : ""}`}
                    href={`/workspace/${key}`}
                    onClick={() => setMobileNav(false)}
                    aria-current={initialSection === key ? "page" : undefined}
                  >
                    <Icon size={19} />
                    {buyer && key === "overview"
                      ? "Your home search"
                      : buyer && key === "sale"
                        ? "Purchase progress"
                        : label}
                    {key === "inbox" &&
                      s.notifications.some((n) => !n.readAt) && (
                        <span className="nav-count">
                          {s.notifications.filter((n) => !n.readAt).length}
                        </span>
                      )}
                    {key === "offers" && s.offers.length > 0 && (
                      <span className="nav-count">{s.offers.length}</span>
                    )}
                  </Link>
                ))}
              {buyer && (
                <Link
                  className={`nav-item ${initialSection === "buyer-profile" ? "active" : ""}`}
                  href="/workspace/buyer-profile"
                >
                  <Users size={19} />
                  Buyer preferences
                </Link>
              )}
              <Link className="nav-item" href="/profile">
                <Users size={19} />
                Profile & roles
              </Link>
              {staff && (
                <Link
                  className={`nav-item ${initialSection === "operations" ? "active" : ""}`}
                  href="/workspace/operations"
                >
                  <ShieldCheck size={19} />
                  Case queue
                </Link>
              )}
            </nav>
            <div className="sidebar-bottom">
              {s.mandate && (
                <div className="agency-status">
                  <span
                    className={`live-dot ${!s.mandate.enabled ? "paused" : ""}`}
                  />
                  <div>
                    <strong>
                      {s.mandate.enabled
                        ? "Your agency is active"
                        : "Agency actions paused"}
                    </strong>
                    <span>Working within your instructions</span>
                  </div>
                </div>
              )}
              {s.mandate && (
                <Link
                  href="/workspace/mandate"
                  className={`nav-item ${initialSection === "mandate" ? "active" : ""}`}
                >
                  <Settings2 size={18} />
                  Agency instructions
                </Link>
              )}
              <button className="nav-item" onClick={() => setChat(true)}>
                <MessageSquareText size={18} />
                Ask about this property
              </button>
              <div className="sidebar-person">
                <span className="avatar">{s.actor?.initials ?? "D"}</span>
                <div>
                  <strong>{s.actor?.name ?? "Guest"}</strong>
                  <span>{s.actor ? human(s.actor.role) : "Public access"}</span>
                </div>
              </div>
            </div>
          </aside>
          {mobileNav && (
            <button
              className="nav-scrim"
              aria-label="Close navigation"
              onClick={() => setMobileNav(false)}
            />
          )}
        </>
      )}
      <div className="app-content">
        <header className="topbar">
          {publicView ? (
            <Link className="brand dark" href="/workspace/overview">
              <span className="brand-symbol">d</span>direct
              <span className="brand-dot">.</span>
            </Link>
          ) : (
            <div className="breadcrumb">
              <button
                className="icon-button mobile-menu"
                aria-label="Open navigation"
                onClick={() => setMobileNav(!mobileNav)}
              >
                <Menu size={22} />
              </button>
              <span>Your property</span>
              <ChevronRight size={14} />
              <strong>{pageNames[initialSection]}</strong>
            </div>
          )}
          <div className="topbar-actions">
            {s.demo && (
              <>
                <span className="demo-label">
                  <span />
                  Sample workspace
                </span>
                <label className="persona-label">
                  <span className="sr-only">Sample role</span>
                  <select
                    aria-label="Sample role"
                    value={s.actor?.id ?? "public"}
                    disabled={busy}
                    onChange={(e) => switchActor(e.target.value)}
                  >
                    {publicView && (
                      <option value="public">Public property page</option>
                    )}
                    {s.actor && !personas.some((p) => p.id === s.actor!.id) && (
                      <option value={s.actor.id}>
                        {s.actor.name} · {human(s.actor.role)}
                      </option>
                    )}
                    {personas.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · {human(p.role)}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            {!publicView && (
              <Link href="/homes/learmonth-gardens" className="button compact">
                View listing
                <ArrowUpRight size={15} />
              </Link>
            )}
            {publicView && (
              <>
                <Link href="/profile" className="text-button">
                  Profile
                </Link>
                <Link href="/workspace/overview" className="button compact">
                  Your workspace
                  <ArrowUpRight size={15} />
                </Link>
              </>
            )}
          </div>
        </header>
        {s.demo && (
          <div className="demo-banner">
            Local workspace. The listing and personas are fictional. Uploaded
            reports stay private until publication. External services are not
            connected.
          </div>
        )}
        <main
          id="main-content"
          className={publicView ? "public-content" : "main-content"}
        >
          {error && !modal && (
            <div className="error-banner" role="alert">
              <AlertCircle size={18} />
              <span>{error}</span>
              <button
                aria-label="Dismiss error"
                className="icon-button"
                onClick={() => setError("")}
              >
                <X size={16} />
              </button>
            </div>
          )}
          {initialSection === "overview" &&
            (buyer ? (
              <BuyerOverview {...props} />
            ) : legal ? (
              <Sale {...props} />
            ) : (
              <Overview {...props} />
            ))}
          {initialSection === "evidence" && <Evidence {...props} />}
          {initialSection === "suppliers" && <Suppliers {...props} />}
          {initialSection === "viewings" && <Viewings {...props} />}
          {initialSection === "offers" && <Offers {...props} />}
          {initialSection === "sale" && <Sale {...props} />}
          {initialSection === "costs" && <Costs {...props} />}
          {initialSection === "activity" && <ActivityView {...props} />}
          {initialSection === "mandate" && <Mandate {...props} />}
          {initialSection === "buyer-profile" && <Profile {...props} />}
          {initialSection === "operations" && <Operations {...props} />}
          {initialSection === "reports" && (
            <ReportsWorkspace key={s.actor?.id} {...props} onChanged={reload} />
          )}
          {initialSection === "work" && <WorkDesk {...props} />}
          {initialSection === "inbox" && <Inbox {...props} />}
          {publicView && (
            <PropertyPage {...props} beginViewing={beginViewing} />
          )}
          <footer className="workspace-footer">
            <span>Direct · Scotland</span>
            <span>Your property. Your decisions.</span>
            <a href="/api/export">
              Export your records
              <Download size={13} />
            </a>
          </footer>
        </main>
      </div>
      {!chat && (
        <button className="assistant-launcher" onClick={() => setChat(true)}>
          <MessageSquareText size={19} />
          <span>Ask Direct</span>
        </button>
      )}
      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={19} />
          {toast}
        </div>
      )}
      {modal && (
        <ActionModal
          {...props}
          modal={modal}
          close={() => {
            setModal(null);
            setError("");
          }}
          error={error}
        />
      )}
      {chat && <PropertyChat s={s} close={() => setChat(false)} />}
    </div>
  );
}
function PageHead({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {children && <div className="page-head-actions">{children}</div>}
    </div>
  );
}
function PropertyImage({ className = "" }: { className?: string }) {
  return (
    <div className={`property-image ${className}`}>
      <img
        src="/assets/learmonth.svg"
        alt="Illustration of an Edinburgh sandstone tenement, with the sample second-floor flat highlighted"
      />
      <span className="image-caption">Illustration · sample property</span>
    </div>
  );
}
function PropertyCard({ s }: { s: State }) {
  return (
    <section className="panel property-card">
      <PropertyImage />
      <div className="property-card-body">
        <Badge tone="green">{propertyStatus(s.case.stage)}</Badge>
        <h2>{s.property.address}</h2>
        <p>
          <MapPin size={14} />
          {s.property.area}
        </p>
        <div className="property-specs">
          <span>
            <BedDouble size={16} />
            {s.property.beds} beds
          </span>
          <span>
            <Bath size={16} />
            {s.property.baths} bath
          </span>
          <span>
            <Maximize2 size={15} />
            {s.property.areaSqm} m²
          </span>
        </div>
        <div className="property-price">
          <div>
            <span>{s.case.priceType}</span>
            <strong>{currency(s.case.price)}</strong>
          </div>
          <Link
            className="round-link"
            href="/homes/learmonth-gardens"
            aria-label="View property listing"
          >
            <ArrowUpRight size={21} />
          </Link>
        </div>
      </div>
    </section>
  );
}
function Overview({ s, go, open }: Props) {
  const pending = s.facts.filter((f) => f.review !== "approved");
  const upcoming = s.bookings.filter((b) => b.status === "confirmed");
  const costs = s.orders
    .filter((o) => o.status !== "cancelled")
    .reduce((n, o) => n + o.amount, 0);
  const approvals = s.approvals.filter((a) => a.status === "awaiting_owners");
  const currentStage =
    s.case.stage === "Settled"
      ? 4
      : ["Solicitor work", "Missives concluded"].includes(s.case.stage)
        ? 3
        : s.case.stage === "Offers"
          ? 2
          : s.case.stage === "Marketing"
            ? 1
            : 0;
  const photographyOrder = s.orders.find(
    (o) => o.service === "Photography & floorplan" && o.status !== "cancelled",
  );
  const listingApproved = s.case.listing === "approved_preview";
  return (
    <>
      <PageHead
        title={`Your sale, in view.`}
        description={`Here’s where things stand at ${s.property.address}.`}
      >
        <button className="button" onClick={() => go("activity")}>
          <Activity size={16} />
          View activity
        </button>
      </PageHead>
      <div className="stage-rail">
        {[
          "Preparing",
          "On the market",
          "Offers",
          "Solicitor work",
          "Settled",
        ].map((stage, i) => (
          <div
            key={stage}
            className={`stage ${i === currentStage ? "current" : ""} ${i < currentStage ? "complete" : ""}`}
          >
            <span>{i < currentStage ? <Check size={14} /> : i + 1}</span>
            {stage}
            {i === currentStage && <small>Current stage</small>}
          </div>
        ))}
      </div>
      <div className="overview-grid">
        <div className="primary-column">
          <section className="decision-feature">
            <div className="feature-icon">
              <Files size={25} />
            </div>
            <div className="feature-copy">
              <div className="feature-kicker">
                {listingApproved ? "Property record" : "Your next decision"}
              </div>
              <h2>
                {pending.length
                  ? `${pending.length} property facts need a review.`
                  : listingApproved
                    ? "Your listing preview is approved."
                    : "Your property record is ready."}
              </h2>
              <p>
                {pending.length
                  ? "The updated Home Report includes roof findings and shared repair responsibilities. Review the source before approving the listing update."
                  : listingApproved
                    ? "The reviewed facts and your listing approval are recorded. You can revisit the source evidence at any time."
                    : "The material facts have been reviewed. You can approve the updated listing for your property page."}
              </p>
              <button className="button primary" onClick={() => go("evidence")}>
                {pending.length ? "Review property record" : "Review listing"}
                <ArrowRight size={17} />
              </button>
            </div>
            <span className="feature-document">
              <FileText size={66} strokeWidth={0.8} />
              <span className="feature-check">
                <Check size={18} />
              </span>
            </span>
          </section>
          <div className="metric-row">
            <div>
              <span>Asking price</span>
              <strong>{currency(s.case.price)}</strong>
              <button onClick={() => open({ type: "price" })}>
                Change price
                <ArrowUpRight size={13} />
              </button>
            </div>
            <div>
              <span>Received offers</span>
              <strong>{s.offers.length.toString().padStart(2, "0")}</strong>
              <button onClick={() => go("offers")}>
                Compare offers
                <ArrowUpRight size={13} />
              </button>
            </div>
            <div>
              <span>Upcoming viewings</span>
              <strong>{upcoming.length.toString().padStart(2, "0")}</strong>
              <button onClick={() => go("viewings")}>
                Manage calendar
                <ArrowUpRight size={13} />
              </button>
            </div>
          </div>
          <Panel
            title="Decisions & next steps"
            action={<span className="muted">You stay in control</span>}
          >
            <div className="decision-list">
              <button onClick={() => go("offers")}>
                <span className="task-icon violet">
                  <Handshake size={20} />
                </span>
                <div>
                  <strong>Review your offers</strong>
                  <p>Compare price, conditions and each buyer’s position.</p>
                </div>
                <Badge tone="blue">{s.offers.length} received</Badge>
                <ChevronRight size={17} />
              </button>
              {approvals.map((a) => (
                <button
                  key={a.id}
                  onClick={() => open({ type: "approval", id: a.id })}
                >
                  <span className="task-icon orange">
                    <Users size={20} />
                  </span>
                  <div>
                    <strong>
                      {human(a.details.kind)} awaiting joint approval
                    </strong>
                    <p>Your co-owner’s decision is recorded separately.</p>
                  </div>
                  <Badge tone="amber">Approval</Badge>
                  <ChevronRight size={17} />
                </button>
              ))}
              <button onClick={() => go("suppliers")}>
                <span className="task-icon blue">
                  <BriefcaseBusiness size={20} />
                </span>
                <div>
                  <strong>
                    {photographyOrder
                      ? "Track your photography provider"
                      : "Choose your photography provider"}
                  </strong>
                  <p>
                    {photographyOrder
                      ? `${photographyOrder.provider} · ${human(photographyOrder.status)}`
                      : "Compare three sample packages, from £260."}
                  </p>
                </div>
                <ChevronRight size={17} />
              </button>
              <button onClick={() => go("mandate")}>
                <span className="task-icon green">
                  <ShieldCheck size={20} />
                </span>
                <div>
                  <strong>Check your agency instructions</strong>
                  <p>Set spending limits and the work Direct can do for you.</p>
                </div>
                <ChevronRight size={17} />
              </button>
            </div>
          </Panel>
          <Panel
            title="Recent activity"
            action={
              <ActionLink onClick={() => go("activity")}>
                See all activity
              </ActionLink>
            }
          >
            <Timeline events={s.events.slice(0, 4)} />
          </Panel>
        </div>
        <aside className="secondary-column">
          <PropertyCard s={s} />
          <Panel
            title="Coming up"
            action={<CalendarDays size={18} className="muted" />}
          >
            {upcoming.length ? (
              upcoming.slice(0, 2).map((b) => (
                <div className="upcoming-item" key={b.id}>
                  <div className="date-tile">
                    <span>
                      {new Intl.DateTimeFormat("en-GB", {
                        timeZone: "Europe/London",
                        month: "short",
                      }).format(new Date(b.slot.start))}
                    </span>
                    <strong>
                      {new Intl.DateTimeFormat("en-GB", {
                        timeZone: "Europe/London",
                        day: "numeric",
                      }).format(new Date(b.slot.start))}
                    </strong>
                  </div>
                  <div>
                    <strong>Property viewing</strong>
                    <p>{b.buyerName}</p>
                    <span>
                      {dateTime(b.slot.start)} · {b.slot.duration} min
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <p className="panel-padding muted">No upcoming appointments.</p>
            )}
            <button
              className="panel-bottom-link"
              onClick={() => go("viewings")}
            >
              Manage availability
              <ArrowUpRight size={15} />
            </button>
          </Panel>
          <Panel title="Your committed costs">
            <div className="cost-highlight">
              <strong>{currency(costs)}</strong>
              <span>
                of {currency(s.mandate?.spendCap ?? 0)} approved budget
              </span>
            </div>
            <div className="budget-track">
              <span
                style={{
                  width: `${Math.min(100, (costs / (s.mandate?.spendCap || 1)) * 100)}%`,
                }}
              />
            </div>
            <p className="cost-note">
              Itemised services. No additional work without your authority.
            </p>
            <button className="panel-bottom-link" onClick={() => go("costs")}>
              View cost breakdown
              <ArrowUpRight size={15} />
            </button>
          </Panel>
        </aside>
      </div>
    </>
  );
}
function Timeline({ events }: { events: State["events"] }) {
  return events.length ? (
    <ol className="timeline">
      {events.map((e) => (
        <li key={e.id}>
          <span className="timeline-dot">
            <Check size={12} />
          </span>
          <div>
            <p>{e.detail}</p>
            <span>
              {e.actorName} · {dateTime(e.createdAt)}
            </span>
          </div>
        </li>
      ))}
    </ol>
  ) : (
    <Empty title="Your activity will appear here">
      Completed actions and decisions are recorded as they happen.
    </Empty>
  );
}
function Evidence({ s, run, go, busy }: Props) {
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState(
    s.facts.find((f) => f.review !== "approved")?.id ?? s.facts[0]?.id,
  );
  const fact = s.facts.find((f) => f.id === selected);
  const visible = s.facts.filter(
    (f) => filter === "all" || f.review !== "approved",
  );
  const pending = s.facts.filter((f) => f.review !== "approved").length;
  const ops = s.actor?.role === "operations";
  return (
    <>
      <PageHead
        title="A property record you can trust."
        description="Every finding stays connected to its source, date and review."
      >
        <a
          className="button"
          href={`/api/documents/${s.facts.find((f) => f.source.originalPdf)?.source.documentId ?? "survey"}`}
          target="_blank"
          rel="noreferrer"
        >
          <Download size={16} />
          {s.facts.some((f) => f.source.originalPdf)
            ? "Open original PDF"
            : "Open sample report"}
        </a>
      </PageHead>
      <div className="evidence-summary">
        <div>
          <ShieldCheck size={21} />
          <span>
            <strong>{s.facts.length - pending} facts reviewed</strong>
            <small>Against their source passages</small>
          </span>
        </div>
        <div>
          <Clock3 size={21} />
          <span>
            <strong>{pending} awaiting review</strong>
            <small>Material changes need a person</small>
          </span>
        </div>
        <div>
          <FileText size={21} />
          <span>
            <strong>Report dated {dateOnly(s.property.reportDate)}</strong>
            <small>Inspection: {dateOnly(s.property.inspectionDate)}</small>
          </span>
        </div>
      </div>
      <div className="evidence-layout">
        <Panel
          title="Property facts"
          action={
            <div className="segmented">
              <button
                className={filter === "all" ? "selected" : ""}
                onClick={() => setFilter("all")}
              >
                All
              </button>
              <button
                className={filter === "pending" ? "selected" : ""}
                onClick={() => setFilter("pending")}
              >
                Needs review {pending}
              </button>
            </div>
          }
        >
          <div className="fact-list">
            {visible.map((f) => (
              <button
                key={f.id}
                className={`fact-row ${selected === f.id ? "selected" : ""}`}
                onClick={() => setSelected(f.id)}
              >
                <span
                  className={`fact-status ${f.review === "approved" ? "approved" : ""}`}
                >
                  {f.review === "approved" ? (
                    <Check size={13} />
                  ) : (
                    <Clock3 size={13} />
                  )}
                </span>
                <span>
                  <small>{f.group}</small>
                  <strong>{f.label}</strong>
                  <span>{f.value}</span>
                </span>
                <ChevronRight size={16} />
              </button>
            ))}
            {!visible.length && (
              <Empty title="All facts reviewed">
                The property record is ready for listing approval.
              </Empty>
            )}
          </div>
        </Panel>
        {fact && (
          <Panel
            className="source-panel"
            title="Source & review"
            action={
              <Badge tone={fact.review === "approved" ? "green" : "amber"}>
                {human(fact.review)}
              </Badge>
            }
          >
            <div className="source-content">
              <span className="muted">{fact.group}</span>
              <h2>{fact.label}</h2>
              <div className="fact-value">{fact.value}</div>
              <p className="source-kind">
                {fact.source.kind}
                <span>Record v{fact.version}</span>
              </p>
              <div className="source-paper">
                <div className="paper-heading">
                  <FileText size={17} />
                  <strong>{fact.source.documentName}</strong>
                  <span>v{fact.source.version}</span>
                </div>
                <div className="paper-meta">
                  Page {fact.source.page} · {dateOnly(fact.source.date)}
                </div>
                <blockquote>{fact.source.excerpt}</blockquote>
                <span className="sample-watermark">
                  {fact.source.originalPdf
                    ? "Passage from uploaded PDF"
                    : "Synthetic source passage"}
                </span>
              </div>
              <div className="source-explanation">
                <Info size={17} />
                <p>
                  {fact.status === "not_inspected"
                    ? "Not inspected means the condition is unknown. It does not mean no defects were found."
                    : fact.id === "reinstatement"
                      ? "Reinstatement cost is an insurance estimate. It is separate from market valuation and asking price."
                      : "Review checks that the extracted fact matches this source. The professional finding itself stays unchanged."}
                </p>
              </div>
              {ops && fact.review !== "approved" ? (
                <div className="button-row">
                  <button
                    className="button primary"
                    disabled={busy}
                    onClick={() =>
                      run("review_fact", {
                        id: fact.id,
                        version: fact.version,
                        decision: "approved",
                      })
                    }
                  >
                    <Check size={16} />
                    Approve extraction
                  </button>
                  <button
                    className="button"
                    disabled={busy}
                    onClick={() =>
                      run("review_fact", {
                        id: fact.id,
                        version: fact.version,
                        decision: "needs_correction",
                      })
                    }
                  >
                    Needs correction
                  </button>
                </div>
              ) : (
                <p className="review-attribution">
                  {fact.review === "approved"
                    ? `Reviewed by ${fact.reviewedBy}.`
                    : "Assigned to the property evidence team. Use the Case team sample role to review this finding."}
                </p>
              )}
            </div>
          </Panel>
        )}
      </div>
      {s.actor?.role === "seller" && (
        <div className="listing-approval">
          <div>
            <strong>Listing update</strong>
            <p>
              {pending
                ? `${pending} material findings must be reviewed before approval.`
                : "All material facts are reviewed and ready for your approval."}
            </p>
          </div>
          <button
            className="button primary"
            disabled={
              busy || pending > 0 || s.case.listing === "approved_preview"
            }
            onClick={() => run("approve_listing", {})}
          >
            {s.case.listing === "approved_preview"
              ? "Listing approved"
              : "Approve updated listing"}
            <Check size={16} />
          </button>
        </div>
      )}
    </>
  );
}
function Suppliers({ s, open, run, busy }: Props) {
  return (
    <>
      <PageHead
        title="The right people for your property."
        description="Compare the same brief, see the complete price, and choose who does the work."
      />
      <ServiceJobBoard
        jobs={s.serviceWork}
        role={s.actor!.role}
        run={run}
        busy={busy}
        demo={s.demo}
      />
      <div className="brief-strip">
        <div className="task-icon blue">
          <Building2 size={23} />
        </div>
        <div>
          <strong>Photography & measured floorplan</strong>
          <p>
            {s.property.beds}-bedroom flat · {s.property.areaSqm} m² · Edinburgh
            · Exportable media licence required
          </p>
        </div>
        <Badge>Sample quotes</Badge>
      </div>
      <div className="supplier-grid">
        {s.quotes.map((q) => {
          const previousOrder = s.orders.find((o) => o.quoteId === q.id);
          const ordered = !!previousOrder;
          const serviceAssigned = s.orders.some(
            (o) => o.service === q.service && o.status !== "cancelled",
          );
          const available = s.approvedProviders.some(
            (p) =>
              p.id === q.providerId &&
              Date.parse(p.insuranceExpiry + "T23:59:59Z") > Date.now(),
          );
          return (
            <Panel
              key={q.id}
              className={`supplier-card ${q.details.recommended ? "recommended" : ""}`}
            >
              <div className="supplier-top">
                <span className="provider-logo">{q.details.initials}</span>
                {q.details.recommended && (
                  <Badge tone="blue">Suggested fit</Badge>
                )}
              </div>
              <h2>{q.provider}</h2>
              <p className="muted">{q.service}</p>
              <div className="quote-price">
                {currency(q.amount)}
                <span>Illustrative total, including VAT</span>
              </div>
              <p className="quote-scope">{q.details.scope}</p>
              <div className="quote-details">
                <p>
                  <Clock3 size={17} />
                  <span>
                    <strong>Delivery</strong>
                    {q.details.delivery}
                  </span>
                </p>
                <p>
                  <CalendarDays size={17} />
                  <span>
                    <strong>Availability</strong>
                    {q.details.availability}
                  </span>
                </p>
                <p>
                  <ShieldCheck size={17} />
                  <span>
                    <strong>Checks</strong>
                    {q.details.credentials}
                  </span>
                </p>
              </div>
              <details>
                <summary>
                  Terms & referral payments
                  <ChevronDown size={14} />
                </summary>
                <p>
                  {q.details.cancellation}. Referral payment to Direct:{" "}
                  {currency(q.details.referral)}.
                </p>
              </details>
              {q.details.recommended && (
                <p className="recommendation-reason">
                  20 photos and a two-day turnaround, at a lower price than the
                  next-day package.
                </p>
              )}
              <button
                className={`button full ${q.details.recommended ? "primary" : ""}`}
                disabled={
                  ordered ||
                  serviceAssigned ||
                  !available ||
                  s.actor?.role !== "seller"
                }
                onClick={() => open({ type: "quote", id: q.id })}
              >
                {ordered
                  ? previousOrder.status === "cancelled"
                    ? "Request closed"
                    : "Work instructed"
                  : !available
                    ? "Provider review pending"
                    : serviceAssigned
                      ? "Provider already chosen"
                      : "Review & choose"}
                {!ordered && <ArrowRight size={16} />}
              </button>
            </Panel>
          );
        })}
      </div>
      <Panel title="Your instructed work">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Service</th>
                <th>Provider</th>
                <th>Total</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {s.orders.map((o) => (
                <tr key={o.id}>
                  <td>
                    <strong>{o.service}</strong>
                  </td>
                  <td>{o.provider}</td>
                  <td>{currency(o.amount)}</td>
                  <td>
                    <Badge tone={o.status === "paid" ? "green" : "amber"}>
                      {human(o.status)}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <p className="footnote">
        Providers can submit their business details for review in the{" "}
        <Link className="text-button" href="/provider">
          provider workspace
        </Link>
        .
      </p>
    </>
  );
}
function Viewings({ s, run, open, busy }: Props) {
  const buyer = s.actor?.role === "buyer";
  const active = s.bookings.filter((b) => b.status === "confirmed");
  const groups = Object.groupBy(s.slots, (slot) =>
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/London",
      weekday: "long",
      day: "numeric",
      month: "long",
    }).format(new Date(slot.start)),
  );
  return (
    <>
      <PageHead
        title={
          buyer
            ? "Come and see it for yourself."
            : "Make room for the right viewing."
        }
        description="All times are shown in Europe/London. Each viewing lasts 30 minutes, with a 15-minute buffer."
      >
        {!buyer && (
          <button
            className="button primary"
            onClick={() => open({ type: "slot" })}
          >
            <Plus size={17} />
            Add availability
          </button>
        )}
      </PageHead>
      <ViewingJourney s={s} run={run} busy={busy} />
      {active.length > 0 && (
        <Panel
          title={buyer ? "Your confirmed viewing" : "Confirmed appointments"}
        >
          <div className="appointments">
            {active.map((b) => (
              <div className="appointment" key={b.id}>
                <span className="task-icon blue">
                  <CalendarDays size={22} />
                </span>
                <div>
                  <strong>{dateTime(b.slot.start)}</strong>
                  <p>
                    {buyer ? s.property.address : b.buyerName} · {b.slot.host} ·{" "}
                    {b.slot.duration} minutes
                  </p>
                </div>
                <Badge tone="green">Confirmed</Badge>
                <div className="button-row">
                  {buyer && (
                    <button
                      className="button compact"
                      onClick={() => open({ type: "reschedule", id: b.id })}
                    >
                      Reschedule
                    </button>
                  )}
                  <button
                    className="text-button danger-text"
                    onClick={() => open({ type: "cancel", id: b.id })}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}
      <div className="section-title">
        <h2>{buyer ? "Available viewing times" : "Your availability"}</h2>
        <span className="muted">
          <Clock3 size={15} />
          London time
        </span>
      </div>
      <div className="viewing-days">
        {Object.entries(groups).map(([day, slots]) => (
          <Panel title={day} key={day}>
            <div className="slot-list">
              {slots?.map((slot) => {
                const booked = s.bookings.find(
                  (b) => b.slotId === slot.id && b.status === "confirmed",
                );
                return (
                  <div
                    className={`slot ${!slot.active ? "inactive" : ""}`}
                    key={slot.id}
                  >
                    <div>
                      <strong>
                        {new Intl.DateTimeFormat("en-GB", {
                          timeZone: "Europe/London",
                          hour: "2-digit",
                          minute: "2-digit",
                        }).format(new Date(slot.start))}
                      </strong>
                      <span>
                        {slot.duration} min · {slot.host}
                      </span>
                    </div>
                    {buyer ? (
                      <button
                        className="button compact"
                        disabled={
                          !slot.available ||
                          busy ||
                          active.length > 0 ||
                          !!s.case.transaction
                        }
                        onClick={() => open({ type: "book", id: slot.id })}
                      >
                        {slot.available ? "Choose time" : "Unavailable"}
                      </button>
                    ) : (
                      <>
                        <Badge
                          tone={
                            booked ? "blue" : slot.active ? "green" : "neutral"
                          }
                        >
                          {booked ? "Booked" : slot.active ? "Open" : "Closed"}
                        </Badge>
                        <button
                          className="icon-button"
                          aria-label={`${slot.active ? "Close" : "Open"} ${dateTime(slot.start)} slot`}
                          disabled={busy}
                          onClick={() =>
                            run("toggle_slot", {
                              id: slot.id,
                              active: !slot.active,
                            })
                          }
                        >
                          {slot.active ? <X size={17} /> : <Plus size={17} />}
                        </button>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </Panel>
        ))}
      </div>
      {buyer && (
        <p className="footnote">
          Need an accommodation or another time? Ask Direct to route your
          request to the case team. A requested time is not confirmed until
          approved.
        </p>
      )}
    </>
  );
}
function Offers({ s, open, run, busy }: Props) {
  const buyer = s.actor?.role === "buyer";
  return (
    <>
      <PageHead
        title={
          buyer ? "Your interest, clearly recorded." : "See the whole offer."
        }
        description={
          buyer
            ? "Track your proposals and their status. A formal Scottish offer is handled by your solicitor."
            : "Compare every received offer, with conditions and buyer-authorised readiness shown together."
        }
      >
        {buyer ? (
          <button
            className="button primary"
            onClick={() => open({ type: "proposal" })}
          >
            <Plus size={17} />
            Make informal proposal
          </button>
        ) : (
          s.actor?.role === "seller" && (
            <button
              className="button"
              onClick={() => open({ type: "closing" })}
            >
              <CalendarDays size={16} />
              Propose closing date
            </button>
          )
        )}
      </PageHead>
      {s.case.closing && (
        <div className="notice">
          <Clock3 size={19} />
          <div>
            <strong>Closing date: {dateTime(s.case.closing.at)}</strong>
            <p>
              Routine automated counters are paused. External notice delivery is
              not connected.
            </p>
          </div>
        </div>
      )}
      {s.offers.length ? (
        <Panel
          title={buyer ? "Your submissions" : "Offer comparison"}
          action={<Badge>{s.offers.length} received</Badge>}
        >
          <div className="table-wrap">
            <table className="offers-table">
              <thead>
                <tr>
                  <th>Buyer & submission</th>
                  <th>Amount</th>
                  <th>Buyer position</th>
                  <th>Proposed entry</th>
                  <th>Status</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {s.offers.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <strong>
                        {buyer
                          ? human(o.kind) + " proposal"
                          : o.details.buyerName}
                      </strong>
                      <span>
                        {o.kind === "formal"
                          ? "Formal solicitor offer"
                          : "Informal buyer proposal"}
                      </span>
                      {o.details.late && (
                        <Badge tone="amber">Late · retained for review</Badge>
                      )}
                    </td>
                    <td>
                      <strong className="offer-amount">
                        {currency(o.amount)}
                      </strong>
                      <span>
                        {o.amount >= s.case.price ? "+" : "−"}
                        {currency(Math.abs(o.amount - s.case.price))} vs asking
                      </span>
                    </td>
                    <td>
                      <strong>{o.details.chain}</strong>
                      <span>{o.details.readiness}</span>
                    </td>
                    <td>{dateOnly(o.details.entryDate)}</td>
                    <td>
                      <Badge tone={o.status === "preferred" ? "green" : "blue"}>
                        {human(o.status)}
                      </Badge>
                    </td>
                    <td>
                      <button
                        className="button compact"
                        onClick={() => open({ type: "offer", id: o.id })}
                      >
                        Review
                        <ArrowUpRight size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : (
        <Empty title="No proposals yet">
          You can submit an informal proposal without first noting interest.
        </Empty>
      )}
      <div className="two-columns offer-notes">
        <Panel title="A preferred buyer is a commercial choice">
          <p className="panel-padding">
            Choosing a preferred offer starts the solicitor stage. The contract
            is recorded as binding only when the solicitor confirms concluded
            missives with evidence.
          </p>
        </Panel>
        <Panel title="Private information stays private">
          <p className="panel-padding">
            Sellers see only the readiness summary the buyer chose to share.
            Maximum budgets, private notes and raw financial documents are
            excluded.
          </p>
        </Panel>
      </div>
      {s.approvals.filter(
        (a) =>
          a.status === "awaiting_owners" ||
          a.status === "awaiting_professional",
      ).length > 0 && (
        <Panel title="Decisions awaiting approval">
          <div className="decision-list">
            {s.approvals
              .filter(
                (a) =>
                  a.status === "awaiting_owners" ||
                  a.status === "awaiting_professional",
              )
              .map((a) => (
                <button
                  key={a.id}
                  onClick={() => open({ type: "approval", id: a.id })}
                >
                  <span className="task-icon orange">
                    <Users size={20} />
                  </span>
                  <div>
                    <strong>{human(a.details.kind)} decision</strong>
                    <p>{human(a.status)}</p>
                  </div>
                  <ChevronRight size={16} />
                </button>
              ))}
          </div>
        </Panel>
      )}
      {s.counters.length > 0 && (
        <Panel title="Commercial counters">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Amount</th>
                  <th>Authority version</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {s.counters.map((c) => (
                  <tr key={c.id}>
                    <td>{currency(c.amount)}</td>
                    <td>Mandate v{c.mandateVersion}</td>
                    <td>
                      <Badge tone={c.status === "blocked" ? "red" : "amber"}>
                        {human(c.status)}
                      </Badge>
                      <span>{c.reason}</span>
                    </td>
                    <td>
                      {c.status === "queued" && (
                        <button
                          className="button compact"
                          disabled={busy}
                          onClick={() => run("execute_counter", { id: c.id })}
                        >
                          Check & process
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </>
  );
}
function Sale({ s, open, run, busy }: Props) {
  const transaction = s.case.transaction;
  const steps = [
    [
      "preferred",
      "Preferred offer selected",
      "A commercial decision by all owners.",
    ],
    [
      "missives_concluded",
      "Missives concluded",
      "Requires solicitor confirmation and evidence.",
    ],
    [
      "settled",
      "Settlement confirmed",
      "Recorded separately from the target entry date.",
    ],
  ];
  const index = transaction
    ? steps.findIndex((x) => x[0] === transaction.stage)
    : -1;
  return (
    <>
      <PageHead
        title={
          s.actor?.role === "buyer"
            ? "Your purchase, step by step."
            : "Know exactly where the sale stands."
        }
        description="Professional milestones are confirmed by the responsible solicitor."
      />
      <div className="sale-layout">
        <Panel
          title={
            transaction
              ? `Purchase by ${transaction.buyerName}`
              : "Your transaction"
          }
        >
          {!transaction ? (
            <Empty
              title={
                s.actor?.role === "buyer"
                  ? "Your offer has not been selected"
                  : "No preferred offer selected"
              }
            >
              {s.actor?.role === "buyer"
                ? "Your own purchase timeline will appear here if the sellers select your formal offer. Other buyers’ transactions remain private."
                : "Compare your offers and record the owners’ decision to start the transaction workspace."}
            </Empty>
          ) : (
            <div className="sale-steps">
              {steps.map(([key, title, description], i) => (
                <div key={key} className="sale-step">
                  <StatusIcon done={i <= index} />
                  <div>
                    <h3>{title}</h3>
                    <p>{description}</p>
                    {i === index && <Badge tone="blue">Current stage</Badge>}
                  </div>
                  {s.actor?.role === "solicitor" && i === index + 1 && (
                    <button
                      className="button"
                      onClick={() => open({ type: "milestone", id: key })}
                    >
                      Record confirmation
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
          {transaction?.evidence && (
            <div className="evidence-confirmation">
              <strong>Latest solicitor evidence</strong>
              <p>{transaction.evidence}</p>
              <span>{dateTime(transaction.at)}</span>
            </div>
          )}
        </Panel>
        <Panel title="What happens next">
          <div className="panel-padding">
            <p>
              {transaction
                ? "Your solicitor handles the formal legal work. Direct tracks outstanding tasks and records confirmed milestones."
                : "Once all owners select a formal offer, the transaction will appear here with the agreed commercial terms."}
            </p>
            <p className="muted">
              A scheduled date passing never marks a sale as settled.
            </p>
          </div>
        </Panel>
      </div>
      {transaction && <PurchaseActions s={s} run={run} busy={busy} />}
      {s.actor?.role === "solicitor" &&
        s.approvals.some((a) => a.status === "awaiting_professional") && (
          <Panel title="Closing dates awaiting your review">
            <div className="decision-list">
              {s.approvals
                .filter((a) => a.status === "awaiting_professional")
                .map((a) => (
                  <button
                    key={a.id}
                    onClick={() => open({ type: "approval", id: a.id })}
                  >
                    <CalendarDays size={20} />
                    <div>
                      <strong>
                        {a.details.payload.at && dateTime(a.details.payload.at)}
                      </strong>
                      <p>
                        Both owners have approved. Review the proposed process.
                      </p>
                    </div>
                    <ChevronRight size={17} />
                  </button>
                ))}
            </div>
          </Panel>
        )}
    </>
  );
}
function Costs({ s }: Props) {
  const total = s.orders
    .filter((o) => o.status !== "cancelled")
    .reduce((n, o) => n + o.amount, 0);
  const paid = s.orders.reduce((n, o) => n + o.paid, 0);
  return (
    <>
      <PageHead
        title="Every cost, out in the open."
        description="Example supplier prices include VAT. No payments are collected by this local app."
      />
      <div className="cost-summary">
        <div>
          <span>Approved spending limit</span>
          <strong>{currency(s.mandate?.spendCap ?? 0)}</strong>
        </div>
        <div>
          <span>Committed</span>
          <strong>{currency(total)}</strong>
        </div>
        <div>
          <span>Paid in sample case</span>
          <strong>{currency(paid)}</strong>
        </div>
        <div>
          <span>Remaining within limit</span>
          <strong>{currency((s.mandate?.spendCap ?? 0) - total)}</strong>
        </div>
      </div>
      <Panel title="Itemised services">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Service & provider</th>
                <th>Committed</th>
                <th>Paid</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {s.orders.map((o) => (
                <tr key={o.id}>
                  <td>
                    <strong>{o.service}</strong>
                    <span>{o.provider}</span>
                  </td>
                  <td>{currency(o.status === "cancelled" ? 0 : o.amount)}</td>
                  <td>{currency(o.paid)}</td>
                  <td>
                    <Badge tone={o.status === "paid" ? "green" : "amber"}>
                      {human(o.status)}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <div className="notice">
        <Info size={19} />
        <div>
          <strong>Agency fee remains a launch decision</strong>
          <p>
            The fixed fee, billing trigger and cancellation terms must be
            approved before taking real instructions.
          </p>
        </div>
      </div>
    </>
  );
}
function ActivityView({ s }: Props) {
  return (
    <>
      <PageHead
        title="A clear record of what happened."
        description="Completed actions, approvals and changes, with the person and time recorded."
      >
        <a className="button" href="/api/export">
          <Download size={16} />
          Export records
        </a>
      </PageHead>
      <Panel title="Case history">
        <Timeline events={s.events} />
      </Panel>
    </>
  );
}
function Mandate({ s, run, busy }: Props) {
  const m = s.mandate;
  if (!m)
    return (
      <Empty title="Seller access required">
        Agency instructions are private to the seller’s case.
      </Empty>
    );
  return (
    <>
      <PageHead
        title="Your agency. Your instructions."
        description="Set the boundaries for spending and commercial counters. Every change creates a new version."
      />
      <div className="mandate-layout">
        <Panel title={`Current mandate · version ${m.version}`}>
          <form
            className="form-pad"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              run("mandate", {
                enabled: f.get("enabled") === "on",
                counters: f.get("counters") === "on",
                minCounter: Math.round(Number(f.get("minCounter")) * 100),
                spendCap: Math.round(Number(f.get("spendCap")) * 100),
                expiresAt: new Date(
                  String(f.get("expiry")) + "T23:59:59Z",
                ).toISOString(),
              });
            }}
            key={m.version}
          >
            <label className="toggle-row">
              <div>
                <strong>Agency actions enabled</strong>
                <span>
                  Pause outgoing work without losing viewings or submissions.
                </span>
              </div>
              <input
                type="checkbox"
                name="enabled"
                defaultChecked={m.enabled}
              />
            </label>
            <label className="toggle-row">
              <div>
                <strong>Allow commercial counters</strong>
                <span>
                  Only within this mandate. Formal acceptance stays with the
                  solicitor.
                </span>
              </div>
              <input
                type="checkbox"
                name="counters"
                defaultChecked={m.counters}
              />
            </label>
            <div className="form-grid">
              <label>
                Private minimum counter (£)
                <input
                  name="minCounter"
                  type="number"
                  min="1"
                  step="1"
                  required
                  defaultValue={m.minCounter / 100}
                />
                <small>Never shown to buyers.</small>
              </label>
              <label>
                Total supplier spending limit (£)
                <input
                  name="spendCap"
                  type="number"
                  min="1"
                  step="1"
                  required
                  defaultValue={m.spendCap / 100}
                />
                <small>All committed services count towards this limit.</small>
              </label>
            </div>
            <label>
              Mandate expiry
              <input
                name="expiry"
                type="date"
                required
                min={nextDate(0)}
                defaultValue={m.expiresAt.slice(0, 10)}
              />
            </label>
            <button className="button primary" disabled={busy}>
              Save instructions
              <Check size={16} />
            </button>
          </form>
        </Panel>
        <Panel title="What still needs your approval">
          <div className="authority-list">
            {[
              "Changing your asking price",
              "Setting a closing date",
              "Choosing a preferred offer",
              "Spending beyond your approved limit",
            ].map((x) => (
              <p key={x}>
                <ShieldCheck size={18} />
                {x}
              </p>
            ))}
          </div>
          <p className="panel-padding muted">
            Both owners approve price, closing date and preferred-offer
            decisions. Queued counters recheck the latest mandate before
            proceeding.
          </p>
        </Panel>
      </div>
    </>
  );
}
function Profile({ s, run, busy }: Props) {
  const p = s.profile;
  if (!p)
    return (
      <Empty title="Buyer access required">
        Switch to a sample buyer to manage their private profile.
      </Empty>
    );
  return (
    <>
      <PageHead
        title="Your position, on your terms."
        description="Keep your budget and notes private. Choose the summary a seller can receive."
      />
      <div className="mandate-layout">
        <Panel title="Private buyer profile">
          <form
            className="form-pad"
            key={p.version}
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              run("save_profile", {
                maxBudget: Math.round(Number(f.get("budget")) * 100),
                privateNotes: String(f.get("notes")),
                chain: String(f.get("chain")),
                funding: String(f.get("funding")),
                shared: f.get("shared") === "on",
                saved: p.saved,
                version: p.version,
              });
            }}
          >
            <label>
              Maximum budget (£)
              <input
                type="number"
                name="budget"
                min="1"
                required
                defaultValue={p.maxBudget / 100}
              />
              <small>
                <LockKeyhole size={12} />
                Only you can see this.
              </small>
            </label>
            <div className="form-grid">
              <label>
                Chain position
                <select name="chain" defaultValue={p.chain}>
                  {["No chain", "Property to sell", "Property under offer"].map(
                    (v) => (
                      <option key={v}>{v}</option>
                    ),
                  )}
                </select>
              </label>
              <label>
                Funding approach
                <select name="funding" defaultValue={p.funding}>
                  {["Mortgage", "Cash", "Cash and mortgage"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Private notes
              <textarea name="notes" rows={4} defaultValue={p.privateNotes} />
            </label>
            <label className="checkbox-label">
              <input name="shared" type="checkbox" defaultChecked={p.shared} />
              <span>
                Include my chain position and readiness summary in future
                proposals to this property’s sellers.
              </span>
            </label>
            <button className="button primary" disabled={busy}>
              Save private profile
              <Check size={16} />
            </button>
          </form>
        </Panel>
        <Panel title="What the seller may receive">
          <div className="panel-padding">
            <SourceLabel>Only when you enable sharing</SourceLabel>
            <dl className="detail-list">
              <div>
                <dt>Recipient</dt>
                <dd>Owners of {s.property.address}</dd>
              </div>
              <div>
                <dt>Chain position</dt>
                <dd>{p.chain}</dd>
              </div>
              <div>
                <dt>Readiness</dt>
                <dd>{p.readiness}</dd>
              </div>
              <div>
                <dt>Evidence date</dt>
                <dd>{dateOnly(p.readinessDate)}</dd>
              </div>
            </dl>
            <p className="muted">
              This is a dated evidence status, not a guarantee of finance. Your
              maximum budget and notes stay private.
            </p>
          </div>
        </Panel>
      </div>
    </>
  );
}
function BuyerOverview({ s, go, run, busy }: Props) {
  return (
    <>
      <PageHead
        title="A little closer to your next home."
        description="Your saved property, viewings and proposals in one place."
      >
        <button className="button" onClick={() => go("buyer-profile")}>
          <Users size={16} />
          Your buyer profile
        </button>
      </PageHead>
      <div className="buyer-overview">
        <PropertyCard s={s} />
        <div>
          <Panel title="Your next steps">
            <div className="decision-list">
              <button onClick={() => go("evidence")}>
                <span className="task-icon blue">
                  <Files size={21} />
                </span>
                <div>
                  <strong>Read the property evidence</strong>
                  <p>Home Report findings and limitations, with sources.</p>
                </div>
                <ChevronRight size={17} />
              </button>
              <button onClick={() => go("viewings")}>
                <span className="task-icon green">
                  <CalendarDays size={21} />
                </span>
                <div>
                  <strong>
                    {s.bookings.some((b) => b.status === "confirmed")
                      ? "Manage your viewing"
                      : "Book a viewing"}
                  </strong>
                  <p>Choose an available, seller-hosted appointment.</p>
                </div>
                <ChevronRight size={17} />
              </button>
              <button onClick={() => go("offers")}>
                <span className="task-icon violet">
                  <Handshake size={21} />
                </span>
                <div>
                  <strong>Review your proposals</strong>
                  <p>Submit a proposal and track its recorded status.</p>
                </div>
                <ChevronRight size={17} />
              </button>
            </div>
          </Panel>
          <Panel title="Your saved home">
            <div className="saved-home-row">
              <Heart
                size={21}
                fill={s.profile?.saved ? "currentColor" : "none"}
              />
              <div>
                <strong>{s.property.address}</strong>
                <p>
                  {s.profile?.saved
                    ? "Saved to your private profile."
                    : "Save this property to your private profile."}
                </p>
              </div>
              <button
                className="button compact"
                disabled={busy || !s.profile}
                onClick={() =>
                  s.profile &&
                  run("save_profile", { ...s.profile, saved: !s.profile.saved })
                }
              >
                {s.profile?.saved ? "Unsave" : "Save home"}
              </button>
            </div>
          </Panel>
        </div>
      </div>
      <Panel title="Your activity">
        <Timeline events={s.events} />
      </Panel>
    </>
  );
}
function Operations({ s, open, run, busy }: Props) {
  if (s.actor?.role !== "operations")
    return <Empty title="Case-team access required" />;
  return (
    <>
      <PageHead
        title="Give every exception an owner."
        description="Resolve the evidence, authority and delivery issues that need a person."
      />
      <ProviderApplications
        profiles={s.providerApplications}
        run={run}
        busy={busy}
      />
      <div className="notice">
        <Info size={19} />
        <div>
          <strong>
            {s.pendingDeliveries ?? 0} communications await an integration
          </strong>
          <p>
            App records are saved. Email, SMS and external portal deliveries
            have not been sent.
          </p>
        </div>
      </div>
      <Panel title="Case queue">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Task</th>
                <th>Owner</th>
                <th>Priority</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {s.tasks.map((t) => (
                <tr key={t.id}>
                  <td>
                    <strong>{t.title}</strong>
                    <span>{t.detail}</span>
                  </td>
                  <td>{t.owner}</td>
                  <td>
                    <Badge tone={t.severity === "Urgent" ? "red" : "amber"}>
                      {t.severity}
                    </Badge>
                  </td>
                  <td>{human(t.status)}</td>
                  <td>
                    {t.status === "open" && t.id !== "task-portal" && (
                      <button
                        className="button compact"
                        onClick={() => open({ type: "task", id: t.id })}
                      >
                        Resolve
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}
function PropertyPage({
  s,
  beginViewing,
}: Props & { beginViewing: () => void }) {
  return (
    <>
      <div className="public-breadcrumb">
        <span>Scotland</span>
        <ChevronRight size={14} />
        <span>Edinburgh</span>
        <ChevronRight size={14} />
        <strong>Comely Bank</strong>
      </div>
      <div className="listing-head">
        <div>
          <Badge tone="green">{propertyStatus(s.case.stage)}</Badge>
          <h1>{s.property.address}</h1>
          <p>
            {s.property.area} · {s.property.postcode}
          </p>
        </div>
        <div className="listing-price">
          <span>{s.case.priceType}</span>
          <strong>{currency(s.case.price)}</strong>
        </div>
      </div>
      <div className="listing-hero">
        <PropertyImage />
        <div className="listing-aside">
          <h2>A home with a little more room.</h2>
          <p>{s.property.description}</p>
          <div className="property-specs">
            <span>
              <BedDouble size={21} />
              {s.property.beds} bedrooms
            </span>
            <span>
              <Bath size={21} />
              {s.property.baths} bathroom
            </span>
            <span>
              <Maximize2 size={21} />
              {s.property.areaSqm} m²
            </span>
          </div>
          <ClosingNotice closing={s.case.closing} />
          <button className="button primary full" onClick={beginViewing}>
            Book a viewing
            <ArrowRight size={17} />
          </button>
          <a
            className="button full"
            href={`/api/documents/${s.facts.find((f) => f.source.originalPdf)?.source.documentId ?? "survey"}`}
            target="_blank"
            rel="noreferrer"
          >
            <FileText size={17} />
            {s.facts.some((f) => f.source.originalPdf)
              ? "Read Home Report PDF"
              : "Read sample Home Report"}
          </a>
          <p className="muted small">
            Essential property information is available without an account.
          </p>
        </div>
      </div>
      <div className="section-title">
        <div>
          <h2>The evidence, up front.</h2>
          <p className="muted">
            Findings, unknowns and limitations from the property record.
          </p>
        </div>
        <SourceLabel>
          Report dated {dateOnly(s.property.reportDate)}
        </SourceLabel>
      </div>
      <div className="public-facts">
        {s.facts
          .filter(
            (f) =>
              f.source.originalPdf ||
              [
                "roof",
                "cellar",
                "epc",
                "area",
                "valuation",
                "repairs",
              ].includes(f.id),
          )
          .map((f) => (
            <Panel key={f.id}>
              <div className="public-fact-top">
                <span>
                  {f.group === "Energy" ? (
                    <Leaf size={21} />
                  ) : (
                    <Files size={21} />
                  )}
                </span>
                <Badge tone={f.review === "approved" ? "green" : "amber"}>
                  {f.review === "approved" ? "Reviewed" : "Awaiting review"}
                </Badge>
              </div>
              <h3>{f.label}</h3>
              <strong className="public-fact-value">{f.value}</strong>
              <p>{f.source.excerpt}</p>
              <a
                href={`/api/documents/${f.source.documentId}#page=${f.source.page}`}
                target="_blank"
                rel="noreferrer"
              >
                {f.source.documentName}, p. {f.source.page}
                <ArrowUpRight size={14} />
              </a>
            </Panel>
          ))}
      </div>
      <div className="public-process">
        <div>
          <h2>A clear route from viewing to purchase.</h2>
          <p>
            Book a viewing, inspect the evidence and make an informal proposal.
            Your solicitor handles a formal offer and the missives process.
          </p>
        </div>
        <button className="button primary" onClick={beginViewing}>
          Find a viewing time
          <CalendarDays size={17} />
        </button>
      </div>
    </>
  );
}
function ActionModal({
  s,
  modal,
  close,
  error,
  run,
  busy,
}: {
  s: State;
  modal: NonNullable<Modal>;
  close: () => void;
  error: string;
  run: Run;
  busy: boolean;
}) {
  const field = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    return new FormData(e.currentTarget);
  };
  const submit = (type: string, payload: Record<string, unknown>) =>
    run(type, payload);
  const errorBox = error ? (
    <p className="form-error" role="alert">
      <AlertCircle size={16} />
      {error}
    </p>
  ) : null;
  const footer = (label: string) => (
    <div className="dialog-footer">
      <button type="button" className="button" onClick={close}>
        Cancel
      </button>
      <button className="button primary" disabled={busy}>
        {busy ? "Saving…" : label}
        <ArrowRight size={16} />
      </button>
    </div>
  );
  if (modal.type === "price")
    return (
      <Dialog title="Propose an asking price" onClose={close}>
        <form
          onSubmit={(e) => {
            const f = field(e);
            submit("propose_decision", {
              kind: "price",
              amount: Math.round(Number(f.get("amount")) * 100),
            });
          }}
        >
          <div className="dialog-body">
            <p>
              Current asking price: <strong>{currency(s.case.price)}</strong>.
              Both owners must approve a price change.
            </p>
            <label>
              New asking price (£)
              <input
                name="amount"
                type="number"
                min="1"
                step="1"
                required
                defaultValue={s.case.price / 100}
              />
            </label>
            <div className="form-note">
              <Users size={18} />
              <span>
                Your approval is recorded first. Your co-owner then reviews the
                exact amount.
              </span>
            </div>
            {errorBox}
          </div>
          {footer("Record my approval")}
        </form>
      </Dialog>
    );
  if (modal.type === "quote") {
    const q = s.quotes.find((q) => q.id === modal.id)!;
    return (
      <Dialog title={`Choose ${q.provider}`} onClose={close}>
        <form
          onSubmit={(e) => {
            field(e);
            submit("authorise_quote", { id: q.id });
          }}
        >
          <div className="dialog-body">
            <p>{q.details.scope}</p>
            <dl className="detail-list">
              <div>
                <dt>Total including VAT</dt>
                <dd>{currency(q.amount)}</dd>
              </div>
              <div>
                <dt>Delivery</dt>
                <dd>{q.details.delivery}</dd>
              </div>
              <div>
                <dt>Referral payment</dt>
                <dd>{currency(q.details.referral)}</dd>
              </div>
              <div>
                <dt>Cancellation</dt>
                <dd>{q.details.cancellation}</dd>
              </div>
            </dl>
            <label className="checkbox-label">
              <input type="checkbox" required />
              <span>
                I approve this sample cost and scope. An appointment still needs
                provider confirmation.
              </span>
            </label>
            <p className="muted small">
              No payment or external booking takes place in the sample
              workspace.
            </p>
            {errorBox}
          </div>
          {footer("Authorise provider")}
        </form>
      </Dialog>
    );
  }
  if (modal.type === "book" || modal.type === "reschedule") {
    const b = s.bookings.find((b) => b.id === modal.id);
    const slot = s.slots.find((slot) => slot.id === modal.id);
    return (
      <Dialog
        title={
          modal.type === "book"
            ? "Confirm your viewing"
            : "Reschedule your viewing"
        }
        onClose={close}
      >
        <form
          onSubmit={(e) => {
            const f = field(e);
            submit(
              modal.type === "book" ? "book_viewing" : "reschedule_viewing",
              {
                slotId:
                  modal.type === "book" ? slot!.id : String(f.get("slotId")),
                bookingId: b?.id,
              },
            );
          }}
        >
          <div className="dialog-body">
            <h3>{s.property.address}</h3>
            {slot ? (
              <p className="appointment-time">{dateTime(slot.start)}</p>
            ) : (
              <>
                <p>
                  Your original appointment stays confirmed if the new time is
                  unavailable.
                </p>
                <label>
                  Replacement appointment
                  <select name="slotId" required defaultValue="">
                    <option value="" disabled>
                      Choose an available time
                    </option>
                    {s.slots
                      .filter((s) => s.available)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {dateTime(s.start)}
                        </option>
                      ))}
                  </select>
                </label>
              </>
            )}
            <dl className="detail-list">
              <div>
                <dt>Host</dt>
                <dd>Seller hosted</dd>
              </div>
              <div>
                <dt>Duration</dt>
                <dd>30 minutes</dd>
              </div>
              <div>
                <dt>Visitor</dt>
                <dd>{s.actor?.name}</dd>
              </div>
            </dl>
            <p className="small muted">
              You can cancel or reschedule in the app. Contact details and
              reminders will be connected before real bookings are enabled.
            </p>
            {errorBox}
          </div>
          {footer(
            modal.type === "book" ? "Confirm viewing" : "Confirm new time",
          )}
        </form>
      </Dialog>
    );
  }
  if (modal.type === "cancel") {
    const b = s.bookings.find((b) => b.id === modal.id)!;
    return (
      <Dialog title="Cancel this viewing?" onClose={close}>
        <form
          onSubmit={(e) => {
            field(e);
            submit("cancel_viewing", { id: b.id });
          }}
        >
          <div className="dialog-body">
            <p>
              {dateTime(b.slot.start)} at {s.property.address}.
            </p>
            <p>
              The time becomes available to other buyers. The cancelled
              appointment stays in your history.
            </p>
            {errorBox}
          </div>
          {footer("Cancel viewing")}
        </form>
      </Dialog>
    );
  }
  if (modal.type === "slot")
    return (
      <Dialog title="Add viewing availability" onClose={close}>
        <form
          onSubmit={(e) => {
            const f = field(e);
            submit("add_slot", {
              localTime: String(f.get("localTime")),
              duration: Number(f.get("duration")),
            });
          }}
        >
          <div className="dialog-body">
            <label>
              Date and time in London
              <input
                name="localTime"
                type="datetime-local"
                required
                defaultValue={nextDate(2) + "T14:00"}
              />
            </label>
            <label>
              Viewing duration
              <select name="duration" defaultValue="30">
                <option value="15">15 minutes</option>
                <option value="30">30 minutes</option>
                <option value="45">45 minutes</option>
                <option value="60">60 minutes</option>
              </select>
            </label>
            <p className="small muted">
              Seller hosted, with a 15-minute buffer. Overlapping windows are
              rejected.
            </p>
            {errorBox}
          </div>
          {footer("Add viewing window")}
        </form>
      </Dialog>
    );
  if (modal.type === "proposal")
    return (
      <Dialog title="Make an informal proposal" onClose={close}>
        <form
          onSubmit={(e) => {
            const f = field(e);
            submit("submit_proposal", {
              amount: Math.round(Number(f.get("amount")) * 100),
              entryDate: String(f.get("entryDate")),
              conditions: String(f.get("conditions")),
            });
          }}
        >
          <div className="dialog-body">
            <p>
              This records a nonbinding proposal for the seller to consider.
              Your solicitor submits a formal offer.
            </p>
            <div className="form-grid">
              <label>
                Proposed amount (£)
                <input
                  type="number"
                  name="amount"
                  min="1"
                  step="1"
                  required
                  defaultValue={s.case.price / 100}
                />
              </label>
              <label>
                Proposed entry date
                <input
                  type="date"
                  name="entryDate"
                  required
                  min={nextDate(0)}
                  defaultValue={nextDate(60)}
                />
              </label>
            </div>
            <label>
              Conditions or questions
              <textarea
                name="conditions"
                maxLength={2000}
                rows={3}
                placeholder="For example, subject to sale of your current property"
              />
            </label>
            <div className="form-note">
              <LockKeyhole size={18} />
              <span>
                {s.profile?.shared
                  ? `Shared with this proposal: ${s.profile.chain}; ${s.profile.readiness}.`
                  : "Your readiness summary is not shared. Change this in your buyer profile."}{" "}
                Your maximum budget stays private.
              </span>
            </div>
            <label className="checkbox-label">
              <input type="checkbox" required />
              <span>I understand this is an informal proposal.</span>
            </label>
            {errorBox}
          </div>
          {footer("Submit informal proposal")}
        </form>
      </Dialog>
    );
  if (modal.type === "offer") {
    const o = s.offers.find((o) => o.id === modal.id)!;
    return (
      <Dialog
        title={
          s.actor?.role === "buyer" ? "Your proposal" : o.details.buyerName
        }
        onClose={close}
      >
        <div className="dialog-body">
          <div className="offer-modal-price">
            <strong>{currency(o.amount)}</strong>
            <Badge tone="blue">
              {o.kind === "formal"
                ? "Formal solicitor offer"
                : "Informal proposal"}
            </Badge>
          </div>
          <dl className="detail-list">
            <div>
              <dt>Received</dt>
              <dd>{dateTime(o.receivedAt)}</dd>
            </div>
            <div>
              <dt>Entry date</dt>
              <dd>{dateOnly(o.details.entryDate)}</dd>
            </div>
            <div>
              <dt>Chain</dt>
              <dd>{o.details.chain}</dd>
            </div>
            <div>
              <dt>Readiness</dt>
              <dd>{o.details.readiness}</dd>
            </div>
            <div>
              <dt>Solicitor</dt>
              <dd>{o.details.solicitor ?? "Not supplied"}</dd>
            </div>
            <div>
              <dt>Conditions</dt>
              <dd>{o.details.conditions || "None stated"}</dd>
            </div>
            <div>
              <dt>Source</dt>
              <dd>{o.details.source}</dd>
            </div>
          </dl>
          {s.actor?.role === "seller" && (
            <>
              <div className="form-note">
                <Info size={18} />
                <span>
                  Choosing a preferred buyer requires both owners’ approval. It
                  does not conclude missives.
                </span>
              </div>
              {o.kind === "formal" &&
                !s.case.transaction &&
                !["withdrawn", "declined", "superseded"].includes(o.status) && (
                  <button
                    className="button primary full"
                    disabled={busy}
                    onClick={() =>
                      submit("propose_decision", {
                        kind: "preferred",
                        offerId: o.id,
                      })
                    }
                  >
                    Propose as preferred offer
                    <ArrowRight size={16} />
                  </button>
                )}
              {s.mandate?.counters && !s.case.closing && (
                <form
                  className="counter-form"
                  onSubmit={(e) => {
                    const f = field(e);
                    submit("queue_counter", {
                      offerId: o.id,
                      amount: Math.round(Number(f.get("amount")) * 100),
                    });
                  }}
                >
                  <label>
                    Nonbinding commercial counter (£)
                    <input
                      name="amount"
                      type="number"
                      min={s.mandate.minCounter / 100}
                      defaultValue={
                        Math.max(o.amount, s.mandate.minCounter) / 100
                      }
                      required
                    />
                  </label>
                  <button className="button full" disabled={busy}>
                    Queue counter for authority check
                  </button>
                </form>
              )}
            </>
          )}
          {s.actor?.role === "buyer" &&
            o.kind === "informal" &&
            o.status !== "withdrawn" && (
              <button
                className="button full"
                disabled={busy}
                onClick={() =>
                  submit("withdraw_proposal", { id: o.id, version: o.version })
                }
              >
                Withdraw this proposal
              </button>
            )}
          {errorBox}
        </div>
      </Dialog>
    );
  }
  if (modal.type === "closing")
    return (
      <Dialog title="Propose a closing date" onClose={close}>
        <form
          onSubmit={(e) => {
            const f = field(e);
            submit("propose_decision", {
              kind: "closing",
              localTime: String(f.get("localTime")),
            });
          }}
        >
          <div className="dialog-body">
            <p>
              Both owners approve the deadline, followed by a solicitor process
              review. Routine automated counters pause when a closing date
              becomes active.
            </p>
            <label>
              Deadline in Europe/London
              <input
                type="datetime-local"
                name="localTime"
                required
                defaultValue={nextDate(10) + "T12:00"}
              />
            </label>
            <p className="small muted">
              External notices require a connected delivery service and trained
              cover. The sample app records the decision without sending
              notices.
            </p>
            {errorBox}
          </div>
          {footer("Record my approval")}
        </form>
      </Dialog>
    );
  if (modal.type === "approval") {
    const a = s.approvals.find((a) => a.id === modal.id)!;
    const name =
      a.details.kind === "price"
        ? "Asking price change"
        : a.details.kind === "closing"
          ? "Closing date"
          : "Preferred offer";
    return (
      <Dialog title={name} onClose={close}>
        <div className="dialog-body">
          {a.details.payload.amount && (
            <div className="decision-amount">
              {currency(a.details.payload.amount)}
            </div>
          )}
          {a.details.payload.at && <h3>{dateTime(a.details.payload.at)}</h3>}
          {a.details.payload.offerId && (
            <h3>
              {
                s.offers.find((o) => o.id === a.details.payload.offerId)
                  ?.details.buyerName
              }{" "}
              ·{" "}
              {currency(
                s.offers.find((o) => o.id === a.details.payload.offerId)
                  ?.amount ?? 0,
              )}
            </h3>
          )}
          <p>
            <Badge tone="amber">{human(a.status)}</Badge>
          </p>
          <div className="approval-votes">
            {s.owners.map((o) => (
              <div key={o.id}>
                <span>{o.name}</span>
                <Badge
                  tone={
                    a.details.votes[o.id] === "approved"
                      ? "green"
                      : a.details.votes[o.id] === "declined"
                        ? "red"
                        : "amber"
                  }
                >
                  {human(a.details.votes[o.id] ?? "awaiting_decision")}
                </Badge>
              </div>
            ))}
          </div>
          {a.status === "awaiting_owners" && s.actor?.role === "seller" && (
            <>
              <p>
                Confirm the exact decision above. A declined decision leaves the
                case unchanged.
              </p>
              <div className="button-row">
                <button
                  className="button primary"
                  disabled={busy || a.details.votes[s.actor.id] === "approved"}
                  onClick={() =>
                    submit("vote", { id: a.id, decision: "approved" })
                  }
                >
                  Approve decision
                  <Check size={16} />
                </button>
                <button
                  className="button"
                  disabled={busy}
                  onClick={() =>
                    submit("vote", { id: a.id, decision: "declined" })
                  }
                >
                  Decline
                </button>
              </div>
              {a.details.votes[s.actor.id] === "approved" && (
                <p className="small muted">
                  Your approval is recorded. Switch to the other sample owner to
                  complete the joint decision.
                </p>
              )}
            </>
          )}
          {a.status === "awaiting_professional" &&
            s.actor?.role === "solicitor" && (
              <form
                onSubmit={(e) => {
                  const f = field(e);
                  submit("confirm_closing", {
                    id: a.id,
                    evidence: String(f.get("evidence")),
                  });
                }}
              >
                <label>
                  Process review evidence
                  <textarea
                    name="evidence"
                    rows={3}
                    required
                    minLength={8}
                    placeholder="Record the reviewed process and responsible cover"
                  />
                </label>
                <button className="button primary full" disabled={busy}>
                  Confirm process review
                </button>
              </form>
            )}
          {errorBox}
        </div>
      </Dialog>
    );
  }
  if (modal.type === "milestone")
    return (
      <Dialog
        title={
          modal.id === "settled"
            ? "Confirm settlement"
            : "Record concluded missives"
        }
        onClose={close}
      >
        <form
          onSubmit={(e) => {
            const f = field(e);
            submit("confirm_milestone", {
              stage: modal.id,
              evidence: String(f.get("evidence")),
            });
          }}
        >
          <div className="dialog-body">
            <p>
              This action records a professional confirmation. It cannot be
              inferred from a preferred offer or a scheduled date.
            </p>
            <label>
              Solicitor confirmation and evidence reference
              <textarea
                name="evidence"
                rows={4}
                minLength={12}
                required
                placeholder="Record the confirmation, date and evidence reference"
              />
            </label>
            {errorBox}
          </div>
          {footer("Record confirmed milestone")}
        </form>
      </Dialog>
    );
  if (modal.type === "task") {
    const task = s.tasks.find((t) => t.id === modal.id)!;
    return (
      <Dialog title="Resolve case task" onClose={close}>
        <form
          onSubmit={(e) => {
            const f = field(e);
            submit("resolve_task", {
              id: task.id,
              note: String(f.get("note")),
            });
          }}
        >
          <div className="dialog-body">
            <h3>{task.title}</h3>
            <p>{task.detail}</p>
            <label>
              Resolution and evidence
              <textarea name="note" minLength={8} required rows={4} />
            </label>
            {errorBox}
          </div>
          {footer("Record resolution")}
        </form>
      </Dialog>
    );
  }
  return null;
}
type Answer = {
  answer: string;
  sources: Array<{
    id: string;
    label: string;
    documentId: string;
    documentName: string;
    page: number;
    excerpt: string;
  }>;
  taskId: string | null;
};
function PropertyChat({ s, close }: { s: State; close: () => void }) {
  const [question, setQuestion] = useState("");
  const [entries, setEntries] = useState<
    Array<{ question: string; result: Answer }>
  >([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ask = async (text: string) => {
    if (busy || !text.trim()) return;
    setBusy(true);
    setError("");
    try {
      const result = await request("/api/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: text }),
      });
      setEntries((old) => [...old, { question: text, result }]);
      setQuestion("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <aside className="chat-panel" aria-label="Property guide">
      <div className="chat-heading">
        <span className="task-icon blue">
          <MessageSquareText size={21} />
        </span>
        <div>
          <h2>Ask Direct</h2>
          <span>Property evidence guide</span>
        </div>
        <button
          className="icon-button"
          onClick={close}
          aria-label="Close property guide"
        >
          <X size={21} />
        </button>
      </div>
      <div className="chat-body" aria-live="polite">
        <div className="chat-intro">
          <h3>Start with the facts.</h3>
          <p>
            Ask about the Home Report, energy rating or shared responsibilities.
            Answers come from reviewed property evidence, with the original page
            attached.
          </p>
          <span className="small muted">
            Sourced passages · unanswered questions tracked to a reply
          </span>
        </div>
        {!entries.length && (
          <div className="suggested-questions">
            {[
              "What does the report say about the roof?",
              "What is the energy rating?",
              "How does valuation differ from insurance cost?",
            ].map((q) => (
              <button key={q} onClick={() => ask(q)}>
                {q}
                <ArrowUpRight size={15} />
              </button>
            ))}
          </div>
        )}
        {entries.map((entry, i) => (
          <div className="chat-exchange" key={i}>
            <p className="chat-question">{entry.question}</p>
            <p className="chat-answer">{entry.result.answer}</p>
            {entry.result.sources.map((source) => (
              <a
                key={source.id}
                className="chat-source"
                target="_blank"
                rel="noreferrer"
                href={`/api/documents/${source.documentId}#page=${source.page}`}
              >
                <FileText size={15} />
                {source.documentName}, p. {source.page}
                <ArrowUpRight size={13} />
              </a>
            ))}
            {entry.result.taskId && (
              <Badge tone="amber">Assigned to property evidence team</Badge>
            )}
          </div>
        ))}
        {busy && <p className="muted">Checking the property record…</p>}
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
      </div>
      <form
        className="chat-form"
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
      >
        <label className="sr-only" htmlFor="property-question">
          Your property question
        </label>
        <textarea
          id="property-question"
          placeholder="Ask about this property…"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={1000}
          rows={2}
        />
        <button
          className="icon-button send-button"
          disabled={busy || question.trim().length < 3}
          aria-label="Send question"
        >
          <ArrowRight size={20} />
        </button>
      </form>
    </aside>
  );
}
