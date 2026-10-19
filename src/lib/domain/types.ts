export type Role = "seller" | "buyer" | "operations" | "solicitor" | "provider";
export type Actor = { id: string; name: string; role: Role; initials: string };
export type AccountRole = "seller" | "buyer" | "provider";
export type RegistrationDetails = {
  address?: string;
  postcode?: string;
  propertyType?: string;
  relationship?: string;
  sellingWhen?: string;
  notes?: string;
  locations?: string;
  bedrooms?: number;
  movingWhen?: string;
};
export const CASE_ID = "learmonth";
export const DEMO_ACTORS: Actor[] = [
  { id: "seller", name: "Alex Morgan", role: "seller", initials: "AM" },
  { id: "coowner", name: "Jamie Morgan", role: "seller", initials: "JM" },
  { id: "buyer", name: "Sam Taylor", role: "buyer", initials: "ST" },
  { id: "buyer2", name: "Robin Fraser", role: "buyer", initials: "RF" },
  { id: "household-evans", name: "Chris Evans", role: "buyer", initials: "CE" },
  { id: "operations", name: "Case team", role: "operations", initials: "CT" },
  {
    id: "provider-northlight",
    name: "Northlight Studio",
    role: "provider",
    initials: "NS",
  },
  {
    id: "provider-frame",
    name: "Frame & Field",
    role: "provider",
    initials: "FF",
  },
  {
    id: "provider-media",
    name: "Edinburgh Property Media",
    role: "provider",
    initials: "EP",
  },
  {
    id: "provider-new",
    name: "New provider",
    role: "provider",
    initials: "NP",
  },
  {
    id: "solicitor",
    name: "Demo solicitor",
    role: "solicitor",
    initials: "DS",
  },
];
export type Mandate = {
  version: number;
  enabled: boolean;
  counters: boolean;
  minCounter: number;
  spendCap: number;
  expiresAt: string;
};
export type CaseDetails = {
  publishedReportId?: string;
  owners: string[];
  stage: string;
  priceType: string;
  listing: string;
  portal: string;
  mandate: Mandate;
  closing: null | {
    at: string;
    timezone: "Europe/London";
    localTime: string;
    approvedAt: string;
  };
  transaction: null | {
    offerId: string;
    buyerName: string;
    stage: "preferred" | "missives_concluded" | "settled";
    at: string;
    evidence?: string;
  };
};
export type PropertyDetails = {
  address: string;
  area: string;
  postcode: string;
  type: string;
  beds: number;
  baths: number;
  areaSqm: number;
  description: string;
  tenure: string;
  sample: boolean;
  features: string[];
  inspectionDate: string;
  reportDate: string;
};
export type FactSource = {
  documentId: string;
  documentName: string;
  version: number;
  page: number;
  date: string;
  kind: "Professional finding" | "Seller declaration";
  excerpt: string;
  originalPdf?: boolean;
};
export type ReportPage = {
  number: number;
  text: string;
  reviewed: boolean;
  reviewedBy?: string;
  visualNote?: string;
};
export type OfferDetails = {
  buyerName: string;
  entryDate: string;
  chain: string;
  readiness: string;
  conditions: string;
  solicitor: string | null;
  late: boolean;
  source: string;
};
export type QuoteDetails = {
  initials: string;
  referral: number;
  scope: string;
  delivery: string;
  availability: string;
  credentials: string;
  cancellation: string;
  recommended: boolean;
};
export type ApprovalPayload = {
  amount?: number;
  offerId?: string;
  offerVersion?: number;
  at?: string;
  localTime?: string;
};
export type ApprovalDetails = {
  kind: "price" | "preferred" | "closing";
  payload: ApprovalPayload;
  votes: Record<string, "approved" | "declined">;
  reason?: string;
};
export type DomainCommand = {
  type: string;
  expectedVersion?: number;
  idempotencyKey: string;
  payload: Record<string, unknown>;
};
export type ProviderDetails = {
  description: string;
  coverage: string;
  contactEmail: string;
  credentialReference: string;
  insuranceExpiry: string;
};
export type ServiceAppointment = {
  start: string;
  duration: number;
  dueAt: string;
  note: string;
};
export type ServiceDelivery = {
  revision: number;
  summary: string;
  licence: string;
  link: string;
  fileIds: string[];
  at: string;
};
export type ServiceJobDetails = {
  terms: QuoteDetails;
  proposal?: ServiceAppointment;
  appointment?: ServiceAppointment;
  change?: { amount: number; scope: string; reason: string };
  cancellation?: { reason: string; requestedBy: string };
  deliveries: ServiceDelivery[];
  revisionNote?: string;
  completedAt?: string;
  invoice?: {
    reference: string;
    amount: number;
    status: "submitted" | "approved" | "disputed";
    at: string;
    note?: string;
  };
};
