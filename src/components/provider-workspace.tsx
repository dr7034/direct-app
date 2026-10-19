"use client";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import {
  BriefcaseBusiness,
  Building2,
  FileText,
  Bell,
  Menu,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  MessageSquareText,
  LockKeyhole,
} from "lucide-react";
import type { ProviderSnapshot, ServiceWork } from "@/lib/domain/providers";
import type { Snapshot } from "@/lib/domain/service";
import type { Actor, Role } from "@/lib/domain/types";
import { currency, dateTime, dateOnly, human, nextDate } from "@/lib/format";
import { Badge, Panel, Empty } from "./ui";
type Run = (type: string, payload: Record<string, unknown>) => Promise<boolean>;
type Job = ServiceWork[number];
async function request(url: string, options?: RequestInit) {
  const r = await fetch(url, options),
    data = await r.json();
  if (!r.ok) throw new Error(data.error ?? "Please try again.");
  return data;
}
function values(e: FormEvent<HTMLFormElement>) {
  e.preventDefault();
  return new FormData(e.currentTarget);
}
function Copy({
  label,
  name,
  value = "",
  required = true,
}: {
  label: string;
  name: string;
  value?: string;
  required?: boolean;
}) {
  return (
    <label>
      {label}
      <textarea
        name={name}
        defaultValue={value}
        required={required}
        minLength={required ? 8 : undefined}
        maxLength={3000}
        rows={3}
      />
    </label>
  );
}
function Submit({ children, busy }: { children: ReactNode; busy: boolean }) {
  return (
    <button className="button primary" disabled={busy}>
      {children}
    </button>
  );
}
function Reason({
  label,
  button,
  onSubmit,
  busy,
}: {
  label: string;
  button: string;
  onSubmit: (reason: string) => Promise<boolean>;
  busy: boolean;
}) {
  return (
    <form
      onSubmit={async (e) => {
        const form = e.currentTarget,
          f = values(e);
        if (await onSubmit(String(f.get("reason")))) form.reset();
      }}
    >
      <Copy label={label} name="reason" />
      <Submit busy={busy}>{button}</Submit>
    </form>
  );
}
export function serviceNextAction(j: Job, role: Role) {
  if (j.details.cancellation) return "Case team reviewing cancellation";
  if (j.details.change)
    return role === "seller"
      ? "Approve or decline the extra work"
      : "Awaiting seller decision on extra work";
  if (j.details.proposal)
    return role === "seller"
      ? "Confirm the proposed appointment"
      : "Awaiting appointment confirmation";
  if (j.status === "authorised")
    return role === "provider"
      ? "Review and accept the request"
      : "Awaiting provider acceptance";
  if (j.status === "accepted")
    return role === "provider"
      ? "Propose an appointment"
      : "Provider to propose an appointment";
  if (j.status === "scheduled")
    return role === "provider"
      ? "Complete the appointment and deliver work"
      : "Appointment confirmed · delivery to follow";
  if (j.status === "revision_requested")
    return role === "provider"
      ? "Respond to the requested revisions"
      : "Awaiting revised delivery";
  if (j.status === "delivered")
    return role === "seller" ? "Review the delivery" : "Awaiting seller review";
  if (j.status === "cancelled") return "Closed · no payment taken";
  if (!j.details.invoice)
    return role === "provider"
      ? "Submit your invoice"
      : "Work accepted · awaiting invoice";
  if (j.details.invoice.status === "approved")
    return "Invoice approved · payment pending";
  if (j.details.invoice.status === "disputed")
    return "Invoice queried · provider to respond";
  return role === "seller"
    ? "Review the submitted invoice"
    : "Awaiting invoice approval";
}
export function ServiceJobBoard({
  jobs,
  role,
  run,
  busy,
  demo,
  onFilesChanged,
}: {
  jobs: ServiceWork;
  role: Role;
  run: Run;
  busy: boolean;
  demo: boolean;
  onFilesChanged?: () => Promise<void>;
}) {
  const [selected, setSelected] = useState("");
  const j = jobs.find((j) => j.orderId === selected) ?? jobs[0];
  if (!j)
    return (
      <Panel title="Work in progress">
        <Empty title="No assigned jobs yet">
          {role === "provider"
            ? "Complete your business profile for approval, then quote for available briefs. Authorised work requests will appear here."
            : "Choose a provider to send an authorised work request. Acceptance, appointments and delivery will appear here."}
        </Empty>
      </Panel>
    );
  return (
    <section className="service-board" aria-label="Service jobs">
      <div className="service-job-list">
        <h2>
          {role === "provider" ? "Your jobs" : "Work in progress"}{" "}
          <span className="muted">{jobs.length}</span>
        </h2>
        {jobs.map((job) => (
          <button
            key={job.orderId}
            className={`service-job-tab ${j.orderId === job.orderId ? "selected" : ""}`}
            aria-pressed={j.orderId === job.orderId}
            onClick={() => setSelected(job.orderId)}
          >
            <span className="service-job-label">{job.service}</span>
            <strong>
              {role === "provider" ? job.address : job.providerName}
            </strong>
            <span>
              {role === "provider"
                ? `${job.area} · ${job.postcode}`
                : job.address}
            </span>
            <div>
              <Badge tone={job.status === "completed" ? "green" : "blue"}>
                {human(job.status)}
              </Badge>
              <b>{currency(job.amount)}</b>
            </div>
          </button>
        ))}
      </div>
      <JobDetail
        key={j.orderId}
        job={j}
        role={role}
        run={run}
        busy={busy}
        demo={demo}
        onFilesChanged={onFilesChanged}
      />
    </section>
  );
}
function JobDetail({
  job: j,
  role,
  run,
  busy,
  demo,
  onFilesChanged,
}: {
  job: Job;
  role: Role;
  run: Run;
  busy: boolean;
  demo: boolean;
  onFilesChanged?: () => Promise<void>;
}) {
  const [uploading, setUploading] = useState(false),
    [error, setError] = useState("");
  const d = j.details,
    provider = role === "provider",
    seller = role === "seller",
    blocked = !!(d.cancellation || d.change),
    pending = busy || uploading;
  const action = (type: string, payload: Record<string, unknown> = {}) =>
    run(type, { id: j.orderId, version: j.version, ...payload });
  const canDeliver =
    provider &&
    ["scheduled", "revision_requested"].includes(j.status) &&
    !blocked &&
    !d.proposal;
  const early =
    !!d.appointment &&
    Date.now() <
      Date.parse(d.appointment.start) + d.appointment.duration * 60000;
  const upload = async (file: File) => {
    setUploading(true);
    setError("");
    try {
      if (file.size > 15 * 1024 * 1024)
        throw new Error("Choose a file up to 15 MB.");
      await request("/api/provider-files", {
        method: "POST",
        headers: {
          "Content-Type": file.type,
          "X-Filename": encodeURIComponent(file.name),
          "X-Job-Id": j.orderId,
        },
        body: file,
      });
      await onFilesChanged?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploading(false);
    }
  };
  return (
    <div className="service-job-detail">
      <Panel className="service-brief">
        <div className="service-title">
          <div>
            <span className="eyebrow">{j.service}</span>
            <h2>{j.address}</h2>
            <p>
              {j.area} · {j.postcode}
            </p>
          </div>
          <span className="service-price">
            {currency(j.amount)}
            <small>Agreed total · incl. VAT</small>
          </span>
        </div>
        <p>{d.terms.scope}</p>
        <div className="service-terms">
          <span>
            <strong>Delivery</strong>
            {d.terms.delivery}
          </span>
          <span>
            <strong>Cancellation</strong>
            {d.terms.cancellation}
          </span>
          <span>
            <strong>Referral to Direct</strong>
            {currency(d.terms.referral)}
          </span>
        </div>
        <div className="service-next">
          <CheckCircle2 size={19} />
          <strong>{serviceNextAction(j, role)}</strong>
        </div>
      </Panel>
      {d.appointment && (
        <Panel title="Confirmed appointment">
          <div className="service-pad service-appointment">
            <CalendarDays size={23} />
            <div>
              <strong>
                {dateTime(d.appointment.start)} · {d.appointment.duration}{" "}
                minutes
              </strong>
              <p>Deliver by {dateTime(d.appointment.dueAt)}</p>
              <p className="muted">{d.appointment.note}</p>
              {["scheduled", "revision_requested"].includes(j.status) &&
                Date.parse(d.appointment.dueAt) < Date.now() && (
                  <Badge tone="amber">Delivery overdue</Badge>
                )}
            </div>
          </div>
        </Panel>
      )}
      {d.cancellation && (
        <Panel title="Work paused · cancellation requested">
          <div className="service-pad">
            <p>{d.cancellation.reason}</p>
            <p className="muted">
              The case team must agree any charges with both parties before
              closing the job.
            </p>
            {role === "operations" && (
              <form
                onSubmit={(e) => {
                  const f = values(e);
                  void action("job_resolve_cancellation", {
                    decision: f.get("decision"),
                    reason: f.get("reason"),
                    noFees: f.get("noFees") === "on",
                  });
                }}
              >
                <label>
                  Resolution
                  <select name="decision">
                    <option value="resume">Resume the agreed job</option>
                    <option value="cancel">Cancel with no fees due</option>
                  </select>
                </label>
                <Copy label="Agreement with both parties" name="reason" />
                <label className="checkbox-label">
                  <input type="checkbox" name="noFees" />
                  Both parties confirmed that no fees are due (required to
                  cancel).
                </label>
                <Submit busy={pending}>Record resolution</Submit>
              </form>
            )}
          </div>
        </Panel>
      )}
      {provider && j.status === "authorised" && (
        <Panel title="Your decision">
          <div className="service-pad">
            <p>
              Accept the scope, total and terms above, then propose a time for
              the seller to confirm.
            </p>
            <button
              className="button primary"
              disabled={pending}
              onClick={() => action("job_accept")}
            >
              Accept job
            </button>
            <details className="service-disclosure">
              <summary>Unable to take this job?</summary>
              <Reason
                label="Reason for declining"
                button="Decline request"
                busy={pending}
                onSubmit={(reason) => action("job_decline", { reason })}
              />
            </details>
          </div>
        </Panel>
      )}
      {d.proposal && (
        <Panel
          title={
            d.appointment ? "Proposed new appointment" : "Proposed appointment"
          }
        >
          <div className="service-pad">
            <strong>
              {dateTime(d.proposal.start)} · {d.proposal.duration} minutes
            </strong>
            <p>Delivery by {dateTime(d.proposal.dueAt)}</p>
            <p>{d.proposal.note}</p>
            {d.appointment && (
              <p className="muted">
                The existing appointment remains confirmed until this proposal
                is accepted.
              </p>
            )}
            {seller && !blocked && (
              <>
                <button
                  className="button primary"
                  disabled={pending}
                  onClick={() => action("job_confirm_appointment")}
                >
                  Confirm appointment
                </button>
                <details className="service-disclosure">
                  <summary>Request a different time</summary>
                  <Reason
                    label="What time works better?"
                    button="Decline proposed time"
                    busy={pending}
                    onSubmit={(reason) =>
                      action("job_reject_appointment", { reason })
                    }
                  />
                </details>
              </>
            )}
          </div>
        </Panel>
      )}
      {provider &&
        ["accepted", "appointment_proposed", "scheduled"].includes(j.status) &&
        !blocked && (
          <Panel
            title={
              d.appointment
                ? "Reschedule appointment"
                : "Arrange the appointment"
            }
          >
            <div className="service-pad">
              <details className="service-disclosure" open={!d.appointment}>
                <summary>
                  {d.proposal ? "Replace your proposal" : "Propose a time"}
                </summary>
                <form
                  onSubmit={(e) => {
                    const f = values(e);
                    void action("job_propose_appointment", {
                      localTime: f.get("localTime"),
                      duration: Number(f.get("duration")),
                      dueLocal: f.get("dueLocal"),
                      note: f.get("note"),
                    });
                  }}
                >
                  <div className="form-grid">
                    <label>
                      Appointment · London time
                      <input
                        name="localTime"
                        type="datetime-local"
                        defaultValue={`${nextDate(2)}T10:00`}
                        required
                      />
                    </label>
                    <label>
                      Duration · minutes
                      <input
                        name="duration"
                        type="number"
                        min={15}
                        max={480}
                        step={15}
                        defaultValue={60}
                        required
                      />
                    </label>
                  </div>
                  <label>
                    Delivery deadline · London time
                    <input
                      name="dueLocal"
                      type="datetime-local"
                      defaultValue={`${nextDate(4)}T17:00`}
                      required
                    />
                  </label>
                  <Copy
                    label="Access and preparation notes"
                    name="note"
                    value="Please have each room ready for photography and confirm access at this time."
                  />
                  <Submit busy={pending}>Send appointment proposal</Submit>
                </form>
              </details>
            </div>
          </Panel>
        )}
      {d.change && (
        <Panel title="Extra work needs approval">
          <div className="service-pad">
            <strong>Proposed new total: {currency(d.change.amount)}</strong>
            <p>{d.change.scope}</p>
            <p>{d.change.reason}</p>
            <p className="muted">
              The current price is still {currency(j.amount)}.
            </p>
            {seller && !d.cancellation && (
              <>
                <button
                  className="button primary"
                  disabled={pending}
                  onClick={() =>
                    action("job_review_change", { decision: "approve" })
                  }
                >
                  Approve new total
                </button>
                <details className="service-disclosure">
                  <summary>Decline extra work</summary>
                  <Reason
                    label="Reason for declining extra work"
                    button="Keep original scope"
                    busy={pending}
                    onSubmit={(reason) =>
                      action("job_review_change", {
                        decision: "decline",
                        reason,
                      })
                    }
                  />
                </details>
              </>
            )}
          </div>
        </Panel>
      )}
      {d.revisionNote && (
        <div className="notice">
          <MessageSquareText size={20} />
          <div>
            <strong>Revisions requested</strong>
            <p>{d.revisionNote}</p>
          </div>
        </div>
      )}
      {d.deliveries.length > 0 && (
        <Panel
          title="Delivered work"
          description="Each submission keeps its own files and licence."
        >
          <div className="service-pad">
            {[...d.deliveries].reverse().map((delivery, i) => (
              <details
                className="service-delivery"
                key={delivery.revision}
                open={i === 0}
              >
                <summary>
                  Delivery {delivery.revision}{" "}
                  <span>{dateTime(delivery.at)}</span>
                </summary>
                <p>{delivery.summary}</p>
                <p>
                  <strong>Media licence</strong>
                  <br />
                  {delivery.licence}
                </p>
                <div className="service-file-list">
                  {delivery.fileIds.map((id) => {
                    const file = j.files.find((f) => f.id === id);
                    return (
                      <a
                        key={id}
                        href={`/api/provider-files/${id}`}
                        className="button compact"
                      >
                        <FileText size={15} />
                        {file?.name ?? "Download deliverable"}
                      </a>
                    );
                  })}
                  {delivery.link && (
                    <a
                      className="button compact"
                      href={delivery.link}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open delivery link <ArrowUpRight size={15} />
                    </a>
                  )}
                </div>
              </details>
            ))}
            {seller && j.status === "delivered" && !blocked && (
              <div className="service-review">
                <button
                  className="button primary"
                  disabled={pending}
                  onClick={() =>
                    action("job_review_delivery", { decision: "accept" })
                  }
                >
                  Accept delivered work
                </button>
                <details className="service-disclosure">
                  <summary>Request revisions</summary>
                  <Reason
                    label="Changes needed before acceptance"
                    button="Send revision request"
                    busy={pending}
                    onSubmit={(reason) =>
                      action("job_review_delivery", {
                        decision: "revision",
                        reason,
                      })
                    }
                  />
                </details>
              </div>
            )}
          </div>
        </Panel>
      )}
      {canDeliver && (
        <Panel
          title={
            j.status === "revision_requested"
              ? "Send a revised delivery"
              : "Deliver your work"
          }
        >
          <div className="service-pad">
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <label>
              Attach deliverables · PDF, JPEG or PNG · 15 MB each
              <input
                type="file"
                accept="application/pdf,image/jpeg,image/png"
                disabled={pending}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void upload(file);
                  e.target.value = "";
                }}
              />
            </label>
            {uploading && <p role="status">Uploading private file…</p>}
            <form
              key={`delivery-${d.deliveries.length}`}
              onSubmit={(e) => {
                const f = values(e);
                void action("job_deliver", {
                  summary: f.get("summary"),
                  licence: f.get("licence"),
                  link: f.get("link"),
                  fileIds: f.getAll("files"),
                  sample: f.get("sample") === "on",
                });
              }}
            >
              {j.files.length > 0 && (
                <fieldset className="service-files">
                  <legend>Include files in this delivery</legend>
                  {j.files.map((f) => (
                    <label className="checkbox-label" key={f.id}>
                      <input
                        type="checkbox"
                        name="files"
                        value={f.id}
                        defaultChecked={
                          !d.deliveries.some((x) => x.fileIds.includes(f.id))
                        }
                      />
                      {f.name} · {Math.ceil(f.size / 1024)} KB
                    </label>
                  ))}
                </fieldset>
              )}
              <label>
                Or an HTTPS delivery link
                <input name="link" type="url" placeholder="https://" />
              </label>
              <Copy label="Delivery summary" name="summary" />
              <Copy label="Media licence and export rights" name="licence" />
              {early && demo && (
                <label className="checkbox-label">
                  <input type="checkbox" name="sample" required />
                  This is a fictional sample delivery. Skip the appointment
                  timing check for this local demonstration.
                </label>
              )}
              {early && !demo && (
                <p className="muted">
                  Delivery becomes available after the appointment ends.
                </p>
              )}
              <Submit busy={pending || (early && !demo)}>
                Send delivery for review
              </Submit>
            </form>
            <p className="service-privacy">
              <LockKeyhole size={14} />
              Shared with the seller and case team on submission. Files are not
              published on the listing.
            </p>
          </div>
        </Panel>
      )}
      {j.status === "completed" && (
        <Panel title="Invoice & payment">
          <div className="service-pad">
            {d.invoice && (
              <>
                <div className="service-invoice">
                  <div>
                    <strong>{d.invoice.reference}</strong>
                    <p>
                      {currency(d.invoice.amount)} · {human(d.invoice.status)}
                    </p>
                  </div>
                  <Badge tone="amber">Payment pending</Badge>
                </div>
                {d.invoice.note && <p>Seller’s query: {d.invoice.note}</p>}
              </>
            )}
            {provider && (!d.invoice || d.invoice.status === "disputed") && (
              <form
                onSubmit={(e) => {
                  const f = values(e);
                  void action("job_submit_invoice", {
                    reference: f.get("reference"),
                    amount: j.amount,
                  });
                }}
              >
                <label>
                  Invoice reference
                  <input
                    name="reference"
                    minLength={3}
                    maxLength={100}
                    required
                  />
                </label>
                <p>
                  Invoice total: <strong>{currency(j.amount)}</strong>
                </p>
                <Submit busy={pending}>Submit invoice</Submit>
              </form>
            )}
            {seller && d.invoice?.status === "submitted" && (
              <>
                <button
                  className="button primary"
                  disabled={pending}
                  onClick={() =>
                    action("job_review_invoice", { decision: "approve" })
                  }
                >
                  Approve invoice
                </button>
                <details className="service-disclosure">
                  <summary>Query this invoice</summary>
                  <Reason
                    label="What needs resolving?"
                    button="Send invoice query"
                    busy={pending}
                    onSubmit={(reason) =>
                      action("job_review_invoice", {
                        decision: "dispute",
                        reason,
                      })
                    }
                  />
                </details>
              </>
            )}
            <p className="service-privacy">
              Payment is not connected. Approval records the agreed invoice; no
              money is collected or paid out.
            </p>
          </div>
        </Panel>
      )}
      {provider &&
        ["accepted", "scheduled", "revision_requested"].includes(j.status) &&
        !blocked && (
          <details className="panel service-pad service-disclosure">
            <summary>Request a change to the scope and price</summary>
            <form
              onSubmit={(e) => {
                const f = values(e);
                void action("job_request_change", {
                  amount: Math.round(Number(f.get("amount")) * 100),
                  scope: f.get("scope"),
                  reason: f.get("reason"),
                });
              }}
            >
              <label>
                New total including VAT · £
                <input
                  name="amount"
                  type="number"
                  min={(j.amount + 1) / 100}
                  step="0.01"
                  required
                />
              </label>
              <Copy
                label="Full revised scope"
                name="scope"
                value={d.terms.scope}
              />
              <Copy label="Why is the extra work needed?" name="reason" />
              <Submit busy={pending}>Request seller approval</Submit>
            </form>
          </details>
        )}
      <Panel
        title="Job conversation"
        description="Visible to the assigned provider, seller and case team."
      >
        <div className="service-pad">
          <form
            onSubmit={async (e) => {
              const form = e.currentTarget,
                f = values(e);
              if (await action("job_message", { message: f.get("message") }))
                form.reset();
            }}
          >
            <Copy label="Message about this job" name="message" />
            <Submit busy={pending}>Send job message</Submit>
          </form>
          <ol className="service-history">
            {j.updates.map((u) => (
              <li key={u.id}>
                <div>
                  <strong>{u.actorName}</strong>
                  <time>{dateTime(u.createdAt)}</time>
                </div>
                <p>{u.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </Panel>
      {(provider || seller) &&
        [
          "authorised",
          "accepted",
          "appointment_proposed",
          "scheduled",
          "revision_requested",
        ].includes(j.status) &&
        !d.cancellation && (
          <details className="service-disclosure service-cancel">
            <summary>Cancel this job</summary>
            <Reason
              label="Reason for cancellation"
              button={
                j.status === "authorised"
                  ? "Cancel unaccepted request"
                  : "Ask case team to cancel"
              }
              busy={pending}
              onSubmit={(reason) => action("job_cancel", { reason })}
            />
          </details>
        )}
    </div>
  );
}
export function ProviderApplications({
  profiles,
  run,
  busy,
}: {
  profiles: Snapshot["providerApplications"];
  run: Run;
  busy: boolean;
}) {
  const [all, setAll] = useState(false);
  const visible = profiles.filter((p) => all || p.status === "submitted");
  return (
    <Panel
      title="Provider applications"
      description="Review business details and evidence before allowing new work."
      action={
        <button className="text-button" onClick={() => setAll(!all)}>
          {all ? "Show awaiting review" : "Show all providers"}
        </button>
      }
    >
      <div className="service-pad">
        {!visible.length && <Empty title="No applications awaiting review" />}
        {visible.map((p) => (
          <details
            className="provider-application"
            key={p.id}
            open={p.status === "submitted"}
          >
            <summary>
              <strong>{p.name}</strong>
              <Badge tone={p.status === "approved" ? "green" : "amber"}>
                {human(p.status)}
              </Badge>
            </summary>
            <p>{p.details.description}</p>
            <dl className="service-profile-details">
              <dt>Coverage</dt>
              <dd>{p.details.coverage}</dd>
              <dt>Contact</dt>
              <dd>{p.details.contactEmail}</dd>
              <dt>Evidence reference</dt>
              <dd>{p.details.credentialReference}</dd>
              <dt>Insurance expires</dt>
              <dd>
                {p.details.insuranceExpiry
                  ? dateOnly(p.details.insuranceExpiry)
                  : "Not supplied"}
              </dd>
            </dl>
            {p.reviewNote && <p>Previous review: {p.reviewNote}</p>}
            {["submitted", "approved"].includes(p.status) && (
              <form
                onSubmit={(e) => {
                  const f = values(e);
                  void run("provider_review", {
                    id: p.id,
                    version: p.version,
                    decision: f.get("decision"),
                    note: f.get("note"),
                  });
                }}
              >
                <label>
                  Decision
                  <select name="decision">
                    {p.status === "submitted" && (
                      <>
                        <option value="approved">Approve application</option>
                        <option value="changes_required">
                          Request changes
                        </option>
                      </>
                    )}
                    <option value="suspended">Suspend new work</option>
                  </select>
                </label>
                <Copy label={`Review notes for ${p.name}`} name="note" />
                <label className="checkbox-label">
                  <input type="checkbox" required />I have checked the evidence
                  and recorded the basis for this decision.
                </label>
                <Submit busy={busy}>Send review decision</Submit>
              </form>
            )}
          </details>
        ))}
      </div>
    </Panel>
  );
}
const sections = [
  { id: "jobs", label: "Your jobs", icon: BriefcaseBusiness },
  { id: "quotes", label: "Briefs & quotes", icon: FileText },
  { id: "profile", label: "Business profile", icon: Building2 },
  { id: "inbox", label: "Your inbox", icon: Bell },
] as const;
export function ProviderWorkspace() {
  const [s, setState] = useState<(ProviderSnapshot & { demo: boolean }) | null>(
      null,
    ),
    [personas, setPersonas] = useState<Actor[]>([]),
    [session, setSession] = useState<{
      actor: Actor | null;
      demo: boolean;
    } | null>(null);
  const [section, setSection] = useState("jobs"),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [toast, setToast] = useState(""),
    [nav, setNav] = useState(false);
  const reload = async () => setState(await request("/api/provider"));
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const v = await request("/api/session");
        if (!active) return;
        setSession(v);
        setPersonas(v.personas);
        if (v.actor?.role === "provider") {
          const data = await request("/api/provider");
          if (active) setState(data);
        }
      } catch (e) {
        if (active) setError((e as Error).message);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);
  const change = async (id: string) => {
    setBusy(true);
    setError("");
    try {
      const v = await request("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actorId: id }),
      });
      if (v.actor?.role === "provider") {
        await reload();
        setSession({ actor: v.actor, demo: true });
        setToast("");
      } else
        window.location.assign(
          v.actor?.role === "operations"
            ? "/workspace/operations"
            : "/workspace/suppliers",
        );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const run: Run = async (type, payload) => {
    if (busy) return false;
    setBusy(true);
    setError("");
    setToast("");
    try {
      const result = await request("/api/commands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          payload,
          expectedVersion: s?.caseVersion,
          idempotencyKey: crypto.randomUUID(),
        }),
      });
      await reload();
      setToast(result.message);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const roleSelect = session?.demo && (
    <label className="persona-label">
      <span className="sr-only">Sample role</span>
      <select
        aria-label="Sample role"
        value={s?.actor.id ?? session.actor?.id ?? ""}
        disabled={busy}
        onChange={(e) => change(e.target.value)}
      >
        {s?.actor && !personas.some((p) => p.id === s.actor.id) && (
          <option value={s.actor.id}>{s.actor.name} · Provider</option>
        )}
        {!session.actor && <option value="">Choose a sample role</option>}
        {personas.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name} · {human(p.role)}
          </option>
        ))}
      </select>
    </label>
  );
  if (loading)
    return (
      <main className="provider-entry" role="status">
        Loading your provider workspace…
      </main>
    );
  if (!s)
    return (
      <main className="provider-entry">
        <Link className="brand dark" href="/workspace/overview">
          direct.
        </Link>
        <h1>Work with Direct.</h1>
        <p>
          Receive a clear brief, agree the appointment and deliver work in one
          place.
        </p>
        {error && <p role="alert">{error}</p>}
        {session?.demo ? (
          <>
            <p>Choose a provider to explore their sample workspace.</p>
            {roleSelect}
          </>
        ) : (
          <Link className="button primary" href="/auth/sign-in">
            Sign in
          </Link>
        )}
        <Link className="text-button" href="/workspace/overview">
          Return to your workspace
        </Link>
        <Link className="button primary" href="/profile?add=provider">
          Register as a provider
        </Link>
      </main>
    );
  const unread = s.notifications.filter((n) => !n.readAt).length;
  return (
    <div className="app-shell provider-shell">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <aside className={`sidebar ${nav ? "is-open" : ""}`}>
        <Link href="/provider" className="brand">
          <span className="brand-symbol">d</span>direct
          <span className="brand-dot">.</span>
        </Link>
        <div className="workspace-label">Your provider workspace</div>
        <div className="provider-business">
          <span className="provider-logo">{s.actor.initials}</span>
          <strong>{s.provider.name}</strong>
          <Badge tone={s.provider.status === "approved" ? "green" : "amber"}>
            {human(s.provider.status)}
          </Badge>
        </div>
        <nav aria-label="Provider navigation">
          {sections.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={`nav-item ${section === id ? "active" : ""}`}
              onClick={() => {
                setSection(id);
                setNav(false);
              }}
              aria-current={section === id ? "page" : undefined}
            >
              <Icon size={18} />
              {label}
              {id === "inbox" && unread > 0 && (
                <span className="nav-count">{unread}</span>
              )}
            </button>
          ))}
          <Link className="nav-item" href="/profile">
            <Building2 size={18} />
            Profile & roles
          </Link>
        </nav>
        <div className="sidebar-bottom">
          <p className="provider-sidebar-note">
            A clear brief.
            <br />
            An agreed price.
            <br />
            Work seen through.
          </p>
          <div className="sidebar-person">
            <span className="avatar">{s.actor.initials}</span>
            <div>
              <strong>{s.provider.name}</strong>
              <span>Service provider</span>
            </div>
          </div>
        </div>
      </aside>
      {nav && (
        <button
          className="nav-scrim"
          aria-label="Close navigation"
          onClick={() => setNav(false)}
        />
      )}
      <div className="app-content">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-menu"
              aria-label="Open navigation"
              onClick={() => setNav(!nav)}
            >
              <Menu size={22} />
            </button>
            <span>Provider</span>
            <strong>{sections.find((x) => x.id === section)?.label}</strong>
          </div>
          <div className="topbar-actions">{roleSelect}</div>
        </header>
        {s.demo && (
          <div className="demo-banner">
            Local sample workspace. Provider checks and jobs are fictional.
            Notifications are delivered in-app; payments are not connected.
          </div>
        )}
        <main id="main-content" className="main-content">
          {error && (
            <div className="error-banner" role="alert">
              {error}
              <button
                className="text-button"
                onClick={() =>
                  reload()
                    .then(() => setError(""))
                    .catch((e) => setError(e.message))
                }
              >
                Refresh
              </button>
            </div>
          )}
          {toast && (
            <div className="service-feedback" role="status">
              <CheckCircle2 size={18} />
              {toast}
              <button className="text-button" onClick={() => setToast("")}>
                Dismiss
              </button>
            </div>
          )}
          <div className="provider-page-head">
            <div>
              <span className="eyebrow">{s.provider.name}</span>
              <h1>
                {section === "jobs"
                  ? "Good work. Seen through."
                  : section === "quotes"
                    ? "A clear brief. Your best quote."
                    : section === "profile"
                      ? "Your business, on Direct."
                      : "Every handoff, in one place."}
              </h1>
              <p>
                {section === "jobs"
                  ? "From the first request to the final delivery, keep every agreement together."
                  : section === "quotes"
                    ? "Set the full price and scope before the seller makes their choice."
                    : section === "profile"
                      ? "Keep your coverage and evidence current. The case team reviews changes before new work."
                      : "Appointments, decisions and delivery updates for your jobs."}
              </p>
            </div>
            {section === "jobs" && (
              <Badge tone="blue">
                {
                  s.jobs.filter(
                    (j) => !["completed", "cancelled"].includes(j.status),
                  ).length
                }{" "}
                active jobs
              </Badge>
            )}
          </div>
          {s.provider.status !== "approved" && section !== "profile" && (
            <div className="notice">
              <LockKeyhole size={20} />
              <div>
                <strong>
                  {human(s.provider.status)} · approval required for new work
                </strong>
                <p>
                  {s.provider.reviewNote ||
                    "Complete your profile for the case team to review."}
                </p>
                <button
                  className="text-button"
                  onClick={() => setSection("profile")}
                >
                  Open business profile
                </button>
              </div>
            </div>
          )}
          {section === "jobs" && (
            <ServiceJobBoard
              jobs={s.jobs}
              role="provider"
              run={run}
              busy={busy}
              demo={s.demo}
              onFilesChanged={reload}
            />
          )}
          {section === "profile" && (
            <ProviderProfile
              key={s.provider.id + ":" + s.provider.version}
              s={s}
              run={run}
              busy={busy}
            />
          )}
          {section === "quotes" && (
            <ProviderQuote key={s.provider.id} s={s} run={run} busy={busy} />
          )}
          {section === "inbox" && (
            <Panel title="Your notifications">
              {s.notifications.length ? (
                s.notifications.map((n) => (
                  <article className="provider-notification" key={n.id}>
                    <div>
                      <strong>{n.title}</strong>
                      {!n.readAt && <Badge tone="blue">Unread</Badge>}
                      <p>{n.body}</p>
                      <time>{dateTime(n.createdAt)}</time>
                    </div>
                    <button
                      className="button compact"
                      disabled={busy}
                      onClick={async () => {
                        if (
                          n.readAt ||
                          (await run("read_notification", { id: n.id }))
                        )
                          setSection(
                            n.title.includes("application")
                              ? "profile"
                              : "jobs",
                          );
                      }}
                    >
                      View update
                    </button>
                  </article>
                ))
              ) : (
                <Empty title="You’re up to date">
                  New job requests and decisions will arrive here.
                </Empty>
              )}
            </Panel>
          )}
        </main>
      </div>
    </div>
  );
}
function ProviderProfile({
  s,
  run,
  busy,
}: {
  s: ProviderSnapshot;
  run: Run;
  busy: boolean;
}) {
  const p = s.provider,
    d = p.details;
  return (
    <Panel
      title="Business details"
      action={
        <Badge tone={p.status === "approved" ? "green" : "amber"}>
          {human(p.status)}
        </Badge>
      }
    >
      <div className="service-pad provider-profile">
        {p.reviewNote && (
          <div className="notice">
            <div>
              <strong>Case team review</strong>
              <p>{p.reviewNote}</p>
            </div>
          </div>
        )}
        <form
          onSubmit={(e) => {
            const f = values(e);
            void run("provider_submit_profile", {
              version: p.version,
              name: f.get("name"),
              description: f.get("description"),
              coverage: f.get("coverage"),
              contactEmail: f.get("email"),
              credentialReference: f.get("credential"),
              insuranceExpiry: f.get("expiry"),
              confirmed: f.get("confirmed") === "on",
            });
          }}
        >
          <label>
            Trading name
            <input
              name="name"
              defaultValue={p.name}
              minLength={3}
              maxLength={120}
              required
            />
          </label>
          <Copy
            label="Services and experience"
            name="description"
            value={d.description}
          />
          <div className="form-grid">
            <label>
              Coverage area
              <input
                name="coverage"
                defaultValue={d.coverage}
                minLength={3}
                maxLength={200}
                required
              />
            </label>
            <label>
              Business email
              <input
                name="email"
                type="email"
                defaultValue={d.contactEmail}
                maxLength={200}
                required
              />
            </label>
          </div>
          <Copy
            label="Insurance and professional evidence reference"
            name="credential"
            value={d.credentialReference}
          />
          <p className="muted">
            Give the case team a reference for the evidence they can check.
            Approval is recorded by the case team.
          </p>
          <label>
            Insurance expiry
            <input
              name="expiry"
              type="date"
              min={nextDate(1)}
              defaultValue={d.insuranceExpiry}
              required
            />
          </label>
          <label className="checkbox-label">
            <input name="confirmed" type="checkbox" required />I confirm these
            details are accurate and can provide the evidence for review.
          </label>
          <Submit busy={busy}>Submit for review</Submit>
          <p className="service-privacy">
            Submitting changes returns the profile to review and pauses
            acceptance of new work.
          </p>
        </form>
      </div>
    </Panel>
  );
}
function ProviderQuote({
  s,
  run,
  busy,
}: {
  s: ProviderSnapshot;
  run: Run;
  busy: boolean;
}) {
  const q = s.quotes[0],
    instructed = s.jobs.length > 0;
  return (
    <div className="provider-quote-layout">
      <Panel title={s.brief.service}>
        <div className="service-pad">
          <Badge tone="blue">{s.brief.area}</Badge>
          <p>{s.brief.scope}</p>
          <p className="muted">{s.brief.requirements}</p>
          <p className="service-privacy">
            <LockKeyhole size={15} />
            The property address is shared after the seller assigns the job.
          </p>
        </div>
      </Panel>
      <Panel title={q ? "Your quote" : "Submit a quote"}>
        <div className="service-pad">
          {instructed ? (
            <>
              <strong>{currency(q?.amount ?? 0)} · quote instructed</strong>
              <p>{q?.details.scope}</p>
              <p className="muted">
                Manage the agreed scope and any extra work from Your jobs.
              </p>
            </>
          ) : (
            <form
              onSubmit={(e) => {
                const f = values(e);
                void run("provider_save_quote", {
                  amount: Math.round(Number(f.get("amount")) * 100),
                  scope: f.get("scope"),
                  delivery: f.get("delivery"),
                  cancellation: f.get("cancellation"),
                });
              }}
            >
              <label>
                Total including VAT and travel · £
                <input
                  name="amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  max="100000"
                  defaultValue={q ? q.amount / 100 : undefined}
                  required
                />
              </label>
              <Copy
                label="Included work"
                name="scope"
                value={q?.details.scope ?? ""}
              />
              <Copy
                label="Delivery commitment"
                name="delivery"
                value={q?.details.delivery ?? ""}
              />
              <Copy
                label="Cancellation terms"
                name="cancellation"
                value={q?.details.cancellation ?? ""}
              />
              <Submit busy={busy || s.provider.status !== "approved"}>
                Send quote to seller
              </Submit>
            </form>
          )}
        </div>
      </Panel>
    </div>
  );
}
