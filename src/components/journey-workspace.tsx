"use client";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  Bell,
  Check,
  Clock3,
  FileText,
  ArrowUpRight,
  Upload,
  MessageSquareText,
} from "lucide-react";
import type { Snapshot } from "@/lib/domain/service";
import type { getReport } from "@/lib/evidence/reports";
import { Badge, Panel, Empty } from "./ui";
import { serviceNextAction } from "./provider-workspace";
import { dateTime, human } from "@/lib/format";
export type JourneyProps = {
  s: Snapshot & { demo: boolean };
  run: (type: string, payload: Record<string, unknown>) => Promise<boolean>;
  busy: boolean;
};
type Report = Awaited<ReturnType<typeof getReport>>;
async function fetchJson(url: string, options?: RequestInit) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "Please try again.");
  return data;
}
export function ReportsWorkspace({
  s,
  run,
  busy,
  onChanged,
}: { onChanged: () => Promise<void> } & JourneyProps) {
  const [report, setReport] = useState<Report | null>(null);
  const [selected, setSelected] = useState("");
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const canReview = s.actor?.role === "operations";
  const canPublish = s.actor?.role === "seller";
  const load = async (id: string) => {
    setError("");
    try {
      setReport(await fetchJson(`/api/reports/${id}`));
      setSelected(id);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  useEffect(() => {
    if (s.reports.length && !selected) void load(s.reports.at(-1)!.id);
  }, [s.reports, selected]);
  if (!["seller", "operations", "solicitor"].includes(s.actor?.role ?? ""))
    return <Empty title="Owner or case-team access required" />;
  const upload = async (file: File, sourceDate: string) => {
    setUploading(true);
    setError("");
    try {
      const result = await fetchJson("/api/reports", {
        method: "POST",
        headers: {
          "Content-Type": "application/pdf",
          "X-Filename": encodeURIComponent(file.name),
          "X-Report-Date": sourceDate,
        },
        body: file,
      });
      await onChanged();
      setPage(1);
      await load(result.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploading(false);
    }
  };
  const example = async () => {
    const response = await fetch("/api/sample-report");
    if (!response.ok) {
      setError("Example PDF is unavailable.");
      return;
    }
    await upload(
      new File([await response.blob()], "Direct fictional Home Report.pdf", {
        type: "application/pdf",
      }),
      "2026-10-10",
    );
  };
  const action = async (type: string, payload: Record<string, unknown>) => {
    if (
      report &&
      (await run(type, {
        reportId: report.id,
        version: report.version,
        ...payload,
      }))
    )
      await load(report.id);
  };
  const sourcePage = report?.pages.find((p) => p.number === page);
  const visible = report?.findings.filter((f) => f.page === page) ?? [];
  const remaining =
    report?.findings.filter((f) => f.review === "pending").length ?? 0;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Turn a report into evidence.</h1>
          <p>
            Keep the original, review its findings and publish a record buyers
            can use.
          </p>
        </div>
      </div>
      {error && (
        <p className="error-banner" role="alert">
          {error}
        </p>
      )}
      {s.actor?.role !== "solicitor" && (
        <Panel
          title="Upload a Home Report"
          description={`For ${s.property.address}. PDFs remain private during review.`}
        >
          <form
            className="report-upload"
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              const file = data.get("file");
              if (file instanceof File)
                void upload(file, String(data.get("sourceDate")));
            }}
          >
            <label>
              Original PDF
              <input
                name="file"
                type="file"
                accept="application/pdf,.pdf"
                required
                disabled={uploading}
              />
            </label>
            <label>
              Report date
              <input
                name="sourceDate"
                type="date"
                required
                defaultValue={s.property.reportDate}
              />
            </label>
            <button className="button primary" disabled={uploading}>
              <Upload size={16} />
              {uploading ? "Reading PDF pages…" : "Upload and extract"}
            </button>
          </form>
          <div className="report-upload-foot">
            <span>
              Searchable PDF · up to 10 MB / 80 pages. Scans that need OCR are
              flagged.
            </span>
            {s.demo && (
              <button
                className="text-button"
                disabled={uploading}
                onClick={example}
              >
                Try the fictional test PDF
              </button>
            )}
          </div>
        </Panel>
      )}
      {s.reports.length > 0 && (
        <div className="report-picker">
          <label>
            Report version
            <select
              aria-label="Report version"
              value={selected}
              onChange={(e) => {
                setPage(1);
                void load(e.target.value);
              }}
            >
              {s.reports.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} —{" "}
                  {r.status === "needs_ocr"
                    ? "Page check needed"
                    : human(r.status)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {!report ? (
        <Empty title="The original PDF is the starting point">
          Upload a report to see page-linked findings, repairs and inspection
          limitations.
        </Empty>
      ) : (
        <>
          <div className="journey-summary">
            <div>
              <FileText size={23} />
              <div>
                <strong>{report.originalName}</strong>
                <span>
                  {report.pages.length} pages · {report.findings.length}{" "}
                  findings · {remaining} awaiting review
                </span>
              </div>
            </div>
            <Badge tone={report.status === "published" ? "green" : "amber"}>
              {report.status === "needs_ocr"
                ? "Page check needed"
                : human(report.status)}
            </Badge>
          </div>
          {report.warnings.map((w) => (
            <p className="report-warning" key={w}>
              {w}
            </p>
          ))}
          <div className="report-page-tabs" aria-label="Report pages">
            {report.pages.map((p) => (
              <button
                className={`button ${page === p.number ? "primary" : ""}`}
                key={p.number}
                onClick={() => setPage(p.number)}
              >
                Page {p.number}
                {p.reviewed && <Check size={14} />}
              </button>
            ))}
          </div>
          <div className="report-review-grid">
            <Panel
              title={`Original page ${page}`}
              action={
                <a
                  href={`/api/documents/${report.id}#page=${page}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-button"
                >
                  Download PDF
                  <ArrowUpRight size={14} />
                </a>
              }
            >
              <img
                className="pdf-preview"
                alt={`Original Home Report page ${page}. Extracted text is available below.`}
                key={`${report.id}:${page}`}
                src={`/api/reports/${report.id}/pages/${page}`}
              />
              <details className="extracted-text">
                <summary>Read extracted page text</summary>
                <pre>
                  {sourcePage?.text ||
                    "No readable text found. Inspect the original image; scanned text needs OCR."}
                </pre>
              </details>
              <div className="panel-padding">
                {sourcePage?.reviewed ? (
                  <Badge tone="green">
                    Original page checked by the case team
                  </Badge>
                ) : canReview && report.status !== "published" ? (
                  <form
                    className="finding-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void action("review_report_page", {
                        page,
                        confirmed: true,
                        visualNote: String(
                          new FormData(e.currentTarget).get("visualNote") ?? "",
                        ),
                      });
                    }}
                  >
                    {(sourcePage?.text.length ?? 0) < 45 && (
                      <label>
                        Why this page contains no material text
                        <textarea
                          name="visualNote"
                          required
                          minLength={12}
                          placeholder="For example, a cover illustration with no property findings. Scanned text requires an OCR copy."
                        />
                      </label>
                    )}
                    <button className="button full" disabled={busy}>
                      I checked this original page for omissions
                    </button>
                  </form>
                ) : (
                  <p className="muted">
                    The case team must check this page against the PDF.
                  </p>
                )}
              </div>
            </Panel>
            <div className="report-findings">
              {visible.map((f) => (
                <Panel
                  key={f.id}
                  title={f.label}
                  action={
                    <Badge
                      tone={
                        f.review === "approved"
                          ? "green"
                          : f.review === "rejected"
                            ? "neutral"
                            : "amber"
                      }
                    >
                      {human(f.review)}
                    </Badge>
                  }
                >
                  <div className="panel-padding">
                    <div className="button-row">
                      {f.adverse && (
                        <Badge tone="amber">Repair / adverse finding</Badge>
                      )}
                      {f.limitation && (
                        <Badge tone="amber">Inspection limitation</Badge>
                      )}
                    </div>
                    <blockquote className="source-quote">
                      {f.excerpt}
                    </blockquote>
                    {canReview && report.status !== "published" ? (
                      <form
                        key={`${f.id}:${f.version}`}
                        className="finding-form"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const data = new FormData(e.currentTarget);
                          const submitter = (e.nativeEvent as SubmitEvent)
                            .submitter as HTMLButtonElement;
                          void action("review_report_finding", {
                            findingId: f.id,
                            decision: submitter.value,
                            label: String(data.get("label")),
                            value: String(data.get("value")),
                            note: String(data.get("note")),
                          });
                        }}
                      >
                        <label>
                          Finding label
                          <input
                            name="label"
                            defaultValue={f.label}
                            required
                            maxLength={120}
                          />
                        </label>
                        <label>
                          Published finding
                          <textarea
                            name="value"
                            defaultValue={f.value}
                            rows={4}
                            required
                            maxLength={2000}
                          />
                        </label>
                        <label>
                          Review note (required when excluding)
                          <textarea
                            name="note"
                            defaultValue={f.reviewNote}
                            rows={2}
                            maxLength={1000}
                          />
                        </label>
                        <div className="button-row">
                          <button
                            className="button primary"
                            name="decision"
                            value="approved"
                            disabled={busy}
                          >
                            Approve finding
                          </button>
                          <button
                            className="button"
                            name="decision"
                            value="rejected"
                            disabled={busy}
                          >
                            Exclude with reason
                          </button>
                        </div>
                      </form>
                    ) : (
                      <>
                        {f.value !== f.excerpt.replace(/\s+/g, " ") && (
                          <p>{f.value}</p>
                        )}
                        {f.reviewNote && (
                          <p className="small muted">
                            Review note: {f.reviewNote}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                </Panel>
              ))}
              {canReview && report.status !== "published" && (
                <details className="panel panel-padding">
                  <summary>Add a missed finding from this page</summary>
                  <form
                    className="finding-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const data = new FormData(e.currentTarget);
                      void action("add_report_finding", {
                        page,
                        label: String(data.get("label")),
                        excerpt: String(data.get("excerpt")),
                        value: String(data.get("value")),
                      });
                    }}
                  >
                    <label>
                      Label
                      <input name="label" required minLength={3} />
                    </label>
                    <label>
                      Exact passage copied from this page
                      <textarea name="excerpt" required minLength={20} />
                    </label>
                    <label>
                      Finding to review
                      <textarea name="value" required minLength={10} />
                    </label>
                    <button className="button" disabled={busy}>
                      Add for review
                    </button>
                  </form>
                </details>
              )}
            </div>
          </div>
          <Panel
            title={
              report.status === "published"
                ? "Evidence published"
                : "Publish the reviewed evidence"
            }
          >
            <div className="panel-padding">
              {report.status === "published" ? (
                <p>
                  Buyers can read these findings and open the original PDF.
                  Waiting questions are checked against the new evidence and
                  sourced replies are delivered to their inboxes.
                </p>
              ) : (
                <>
                  <p>
                    {report.pages.filter((p) => p.reviewed).length} of{" "}
                    {report.pages.length} pages checked. {remaining} findings
                    still need a decision.
                  </p>
                  {canPublish ? (
                    <form
                      className="finding-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void action("publish_report", {
                          confirmProperty: true,
                          confirmPublic: true,
                        });
                      }}
                    >
                      <label className="checkbox-label">
                        <input type="checkbox" required />
                        <span>
                          I confirm this report is for {s.property.address}.
                        </span>
                      </label>
                      <label className="checkbox-label">
                        <input type="checkbox" required />
                        <span>
                          I approve publishing this PDF and the reviewed
                          findings, including adverse findings and limitations.
                          The PDF is suitable for public access.
                        </span>
                      </label>
                      <button
                        className="button primary"
                        disabled={
                          busy ||
                          remaining > 0 ||
                          report.pages.some((p) => !p.reviewed) ||
                          report.status === "needs_ocr"
                        }
                      >
                        Publish evidence
                      </button>
                    </form>
                  ) : (
                    <p className="muted">
                      An owner approves public access after the case team
                      finishes its review.
                    </p>
                  )}
                </>
              )}
            </div>
          </Panel>
        </>
      )}
    </>
  );
}
export function Inbox({ s, run, busy }: JourneyProps) {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Your Direct inbox.</h1>
          <p>
            Confirmations, answers and next steps delivered to your account.
          </p>
        </div>
      </div>
      {s.notifications.length ? (
        <div className="inbox-list">
          {s.notifications.map((n) => (
            <Panel key={n.id}>
              <article className={`inbox-message ${n.readAt ? "" : "unread"}`}>
                <span className="task-icon blue">
                  <Bell size={19} />
                </span>
                <div>
                  <div className="message-meta">
                    <Badge tone={n.readAt ? "neutral" : "blue"}>
                      {n.readAt ? "Read" : "Delivered · unread"}
                    </Badge>
                    <span>{dateTime(n.createdAt)}</span>
                  </div>
                  <h2>{n.title}</h2>
                  <p className="preserve-lines">{n.body}</p>
                  <div className="button-row">
                    <Link className="button compact" href={n.href}>
                      Open related work
                    </Link>
                    {!n.readAt && (
                      <button
                        className="text-button"
                        disabled={busy}
                        onClick={() => run("read_notification", { id: n.id })}
                      >
                        Mark as read
                      </button>
                    )}
                  </div>
                </div>
              </article>
            </Panel>
          ))}
        </div>
      ) : (
        <Empty title="Your next update will appear here">
          Book a viewing or ask a property question to start a conversation with
          Direct.
        </Empty>
      )}
    </>
  );
}
export function WorkDesk({ s, run, busy }: JourneyProps) {
  const staff = s.actor?.role === "operations";
  const seller = s.actor?.role === "seller" || staff;
  const waiting = s.questions.filter((q) => q.status === "open");
  const attended = s.bookings.filter((b) => b.status === "attended");
  const awaiting = attended.filter(
    (b) => !s.feedback.some((f) => f.bookingId === b.id),
  );
  const confirmedCount = s.bookings.filter(
    (b) => b.status === "confirmed",
  ).length;
  const publishedReport = s.reports.find((r) => r.status === "published");
  return (
    <>
      <div className="page-head">
        <div>
          <h1>
            {seller
              ? "Direct is moving your sale forward."
              : "Your questions and next steps."}
          </h1>
          <p>
            See what has been completed, who we are waiting for and what happens
            next.
          </p>
        </div>
        <Link className="button" href="/workspace/inbox">
          <Bell size={16} />
          Open inbox
        </Link>
      </div>
      <div className="work-summary">
        <div>
          <strong>{s.notifications.length}</strong>
          <span>Updates delivered to you</span>
        </div>
        <div>
          <strong>{waiting.length}</strong>
          <span>Questions awaiting evidence</span>
        </div>
        <div>
          <strong>{awaiting.length}</strong>
          <span>Viewing feedback requested</span>
        </div>
      </div>
      {seller && s.serviceWork.length > 0 && (
        <Panel title="Your providers at work">
          <ol className="work-timeline">
            {s.serviceWork.map((job) => (
              <li key={job.orderId}>
                <span className="task-icon blue">
                  <FileText size={19} />
                </span>
                <div>
                  <strong>
                    {job.providerName} · {job.service}
                  </strong>
                  <p>{serviceNextAction(job, s.actor!.role)}</p>
                </div>
                <Link className="text-button" href="/workspace/suppliers">
                  Open job
                </Link>
              </li>
            ))}
          </ol>
        </Panel>
      )}
      {seller && (
        <Panel title="The evidence-to-viewing journey">
          <ol className="work-timeline">
            <li>
              <span className="task-icon blue">
                <FileText size={19} />
              </span>
              <div>
                <strong>
                  {s.reports.some((r) => r.status === "published")
                    ? "Reviewed report published"
                    : s.reports.length
                      ? "Report received; review in progress"
                      : "Waiting for the Home Report"}
                </strong>
                <p>
                  {publishedReport
                    ? `${publishedReport.name}: buyers can read sourced findings and download the PDF.`
                    : "Next owner: case team reviews the original pages; seller approves publication."}
                </p>
              </div>
              <Link href="/workspace/reports" className="text-button">
                Open report
              </Link>
            </li>
            <li>
              <span className="task-icon green">
                <Check size={19} />
              </span>
              <div>
                <strong>
                  {confirmedCount}{" "}
                  {confirmedCount === 1 ? "appointment" : "appointments"}{" "}
                  confirmed in the app
                </strong>
                <p>
                  Direct delivers the buyer confirmation and tells the owners.
                  Attendance is recorded after the visit.
                </p>
              </div>
              <Link href="/workspace/viewings" className="text-button">
                View appointments
              </Link>
            </li>
            <li>
              <span className="task-icon violet">
                <MessageSquareText size={19} />
              </span>
              <div>
                <strong>
                  {s.feedback.length} feedback{" "}
                  {s.feedback.length === 1 ? "response" : "responses"} shared;{" "}
                  {awaiting.length} waiting on buyers
                </strong>
                <p>
                  {s.feedback.some((f) => f.status === "shared")
                    ? "Your decision: review buyer feedback and respond to any follow-up."
                    : "Direct requests feedback when a viewing is recorded as attended."}
                </p>
              </div>
              <Link href="/workspace/viewings" className="text-button">
                Review feedback
              </Link>
            </li>
          </ol>
        </Panel>
      )}
      <Panel title="Property questions">
        {s.questions.length ? (
          <div className="question-work-list">
            {s.questions.map((q) => (
              <article key={q.id}>
                <div className="message-meta">
                  <Badge tone={q.status === "answered" ? "green" : "amber"}>
                    {q.status === "answered"
                      ? "Answered and delivered"
                      : Date.parse(q.dueAt) < Date.now()
                        ? "Overdue · case team"
                        : "Waiting on evidence team"}
                  </Badge>
                  <span>
                    {q.status === "open"
                      ? `Due ${dateTime(q.dueAt)}`
                      : `Answered ${dateTime(q.answeredAt!)}`}
                  </span>
                </div>
                <h3>{q.question}</h3>
                {q.answer ? (
                  <>
                    <p className="preserve-lines">{q.answer}</p>
                    <div className="source-links">
                      {q.sources.map((source) => (
                        <a
                          key={source.id}
                          href={`/api/documents/${source.documentId}#page=${source.page}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {source.documentName}, page {source.page}
                          <ArrowUpRight size={13} />
                        </a>
                      ))}
                    </div>
                  </>
                ) : (
                  <>
                    <p>
                      Direct will recheck this question when new reviewed
                      evidence is published.
                    </p>
                    {staff && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void run("answer_property_question", {
                            id: q.id,
                            factIds: [
                              String(
                                new FormData(e.currentTarget).get("factId"),
                              ),
                            ],
                          });
                        }}
                        className="inline-form"
                      >
                        <label>
                          Reviewed evidence that answers this question
                          <select name="factId" required defaultValue="">
                            <option value="" disabled>
                              Choose a published finding
                            </option>
                            {s.facts
                              .filter((f) => f.review === "approved")
                              .map((f) => (
                                <option key={f.id} value={f.id}>
                                  {f.label} — page {f.source.page}
                                </option>
                              ))}
                          </select>
                        </label>
                        <button className="button" disabled={busy}>
                          Deliver sourced answer
                        </button>
                      </form>
                    )}
                  </>
                )}
              </article>
            ))}
          </div>
        ) : (
          <Empty title="No questions waiting">
            Questions the record cannot answer will have an owner, a due time
            and a delivered response.
          </Empty>
        )}
      </Panel>
    </>
  );
}
export function ViewingJourney({ s, run, busy }: JourneyProps) {
  const buyer = s.actor?.role === "buyer";
  const visits = s.bookings.filter((b) =>
    ["confirmed", "attended"].includes(b.status),
  );
  if (!visits.length) return null;
  return (
    <Panel title="From confirmation to follow-up">
      <div className="viewing-journey-list">
        {visits.map((b) => {
          const feedback = s.feedback.find((f) => f.bookingId === b.id);
          return (
            <article key={b.id}>
              <div className="section-title">
                <div>
                  <h3>{buyer ? "Your viewing" : b.buyerName}</h3>
                  <p>{dateTime(b.slot.start)}</p>
                </div>
                <Badge
                  tone={feedback?.status === "responded" ? "green" : "blue"}
                >
                  {feedback?.status === "responded"
                    ? "Follow-up complete"
                    : feedback
                      ? "Feedback with seller"
                      : b.status === "attended"
                        ? "Feedback requested"
                        : "Appointment confirmed"}
                </Badge>
              </div>
              <div className="journey-steps">
                <span className="done">Confirmed in app</span>
                <span className={b.status === "attended" ? "done" : ""}>
                  Attended
                </span>
                <span className={feedback ? "done" : ""}>Feedback shared</span>
                <span
                  className={feedback?.status === "responded" ? "done" : ""}
                >
                  Seller replied
                </span>
              </div>
              {!buyer && b.status === "confirmed" && (
                <form
                  className="inline-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run("complete_viewing", {
                      id: b.id,
                      note: String(new FormData(e.currentTarget).get("note")),
                      sample: s.demo,
                    });
                  }}
                >
                  <label>
                    Attendance confirmation
                    <input
                      name="note"
                      required
                      minLength={8}
                      placeholder="Confirm who attended and when"
                    />
                  </label>
                  <button className="button" disabled={busy}>
                    {s.demo ? "Record sample attendance" : "Record attendance"}
                  </button>
                </form>
              )}
              {buyer && b.status === "attended" && !feedback && (
                <form
                  className="feedback-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const data = new FormData(e.currentTarget);
                    void run("submit_feedback", {
                      bookingId: b.id,
                      interest: String(data.get("interest")),
                      positives: String(data.get("positives")),
                      concerns: String(data.get("concerns")),
                      followUp: data.has("followUp"),
                      shareWithSeller: true,
                    });
                  }}
                >
                  <h3>What did you think?</h3>
                  <label>
                    Your interest
                    <select name="interest">
                      <option value="interested">I am interested</option>
                      <option value="considering">
                        I am still considering
                      </option>
                      <option value="not_for_me">It is not for me</option>
                    </select>
                  </label>
                  <div className="form-grid">
                    <label>
                      What worked for you?
                      <textarea name="positives" maxLength={2000} rows={3} />
                    </label>
                    <label>
                      Questions or concerns
                      <textarea name="concerns" maxLength={2000} rows={3} />
                    </label>
                  </div>
                  <label className="checkbox-label">
                    <input name="followUp" type="checkbox" />
                    <span>I would like a follow-up from the seller.</span>
                  </label>
                  <label className="checkbox-label">
                    <input type="checkbox" required />
                    <span>Share this feedback with the sellers.</span>
                  </label>
                  <button className="button primary" disabled={busy}>
                    Share feedback and update seller
                  </button>
                </form>
              )}
              {feedback && (
                <>
                  <div className="feedback-result">
                    <strong>{human(feedback.interest)}</strong>
                    <p>{feedback.positives}</p>
                    <p>{feedback.concerns}</p>
                    {feedback.followUp && (
                      <Badge tone="amber">Follow-up requested</Badge>
                    )}
                  </div>
                  {feedback.sellerResponse ? (
                    <div className="seller-response">
                      <strong>Seller response · delivered</strong>
                      <p>{feedback.sellerResponse}</p>
                    </div>
                  ) : !buyer ? (
                    <form
                      className="inline-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void run("respond_feedback", {
                          bookingId: b.id,
                          response: String(
                            new FormData(e.currentTarget).get("response"),
                          ),
                        });
                      }}
                    >
                      <label>
                        Respond to the buyer
                        <textarea
                          name="response"
                          required
                          minLength={8}
                          maxLength={2000}
                        />
                      </label>
                      <button className="button primary" disabled={busy}>
                        Deliver response
                      </button>
                    </form>
                  ) : (
                    <p className="muted">
                      Direct has delivered your feedback to the owners. Their
                      response will appear here and in your inbox.
                    </p>
                  )}
                </>
              )}
            </article>
          );
        })}
      </div>
    </Panel>
  );
}
export function PurchaseActions({ s, run, busy }: JourneyProps) {
  return (
    <Panel title="Your outstanding purchase actions">
      {s.purchaseActions.length ? (
        <div className="question-work-list">
          {s.purchaseActions.map((a) => (
            <article key={a.id}>
              <h3>{a.title}</h3>
              <p>{a.description}</p>
              {a.completedAt ? (
                <Badge tone="green">
                  Buyer confirmed {dateTime(a.completedAt)}
                </Badge>
              ) : s.actor?.role === "buyer" ? (
                <button
                  className="button"
                  disabled={busy}
                  onClick={() =>
                    run("complete_purchase_action", {
                      id: a.id,
                      confirmed: true,
                    })
                  }
                >
                  I have done this
                </button>
              ) : (
                <Badge tone="amber">Waiting on buyer</Badge>
              )}
            </article>
          ))}
        </div>
      ) : (
        <Empty title="Actions appear when your offer is selected">
          Your purchase timeline will show only your transaction and what you
          need to do next.
        </Empty>
      )}
    </Panel>
  );
}
export function ClosingNotice({
  closing,
}: {
  closing: Snapshot["case"]["closing"];
}) {
  if (!closing) return null;
  const passed = Date.parse(closing.at) <= Date.now();
  const deadline = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(closing.at));
  return (
    <aside className={`closing-notice ${passed ? "passed" : ""}`}>
      <Clock3 size={23} />
      <div>
        <strong>
          {passed ? "Closing deadline has passed" : "Closing date set"}
        </strong>
        <p className="closing-deadline">{deadline}</p>
        <p>
          {passed
            ? "Late interest can still be recorded for the seller to review. It is labelled as late; consideration is not guaranteed."
            : "Ask your solicitor to prepare a formal offer before this deadline. An informal proposal or viewing does not count as a formal offer."}
        </p>
        <p className="small">
          Formal offers are not accepted through this prototype. Obtain
          submission instructions from the selling agent before the deadline.
        </p>
      </div>
    </aside>
  );
}
