export const PHASE_NAMES = { caya: "Caya", caya2: "Caya II" } as const;
export const REPORT_CATEGORIES = ["Space was blocked", "Guest overstayed", "Wrong space used", "Couldn't get in", "Something else"] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number];
export const spacesLabel = (n: number) => `${n} space${n === 1 ? "" : "s"}`;
