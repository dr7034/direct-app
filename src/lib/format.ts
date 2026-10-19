export const currency = (pence: number) =>
  new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
    maximumFractionDigits: pence % 100 ? 2 : 0,
  }).format(pence / 100);
export const dateTime = (value: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(value));
export const dateOnly = (value: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
export const human = (value: string) =>
  value.replaceAll("_", " ").replace(/^./, (x) => x.toUpperCase());
export const propertyStatus = (stage: string) =>
  stage === "Settled"
    ? "Sold"
    : ["Solicitor work", "Missives concluded"].includes(stage)
      ? "Under offer"
      : stage === "Marketing"
        ? "On the market"
        : stage;
export const nextDate = (days = 7) =>
  new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
