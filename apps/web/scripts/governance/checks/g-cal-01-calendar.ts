// G-CAL-01 (weekly run): dated and recurring duties in governance/calendar.yaml are flagged before they fall due.
// An item due within its warnDays is a warning; one past its date is an error. A recurring item counts from
// `lastDone` (month, quarter or year); one never done, or a date still TODO(owner), is a warning.
import { TODO_OWNER } from "../registers";
import { addMonths, daysBetween } from "../text";
import { escapeRegExp, finding, lineOf, type Check, type Finding } from "../types";

const REGISTER = "governance/calendar.yaml";
const MONTHS = { month: 1, quarter: 3, year: 12 } as const;

const check: Check = {
  id: "G-CAL-01",
  area: "ops",
  title: "Calendar duties are flagged before they fall due",
  severity: "warn",
  modes: ["scheduled"],
  baseline: false,
  run(ctx) {
    const items = ctx.registers.calendar;
    if (!items) return [];
    const text = ctx.read(REGISTER);
    const findings: Finding[] = [];
    for (const item of items) {
      const line = lineOf(text, new RegExp(`id:\\s*["']?${escapeRegExp(item.id)}["']?\\s*(,|}|$)`));
      const add = (key: string, message: string, fix: string, severity: "warn" | "error" = "warn") =>
        findings.push(finding(check, { key: `${item.id}/${key}`, file: REGISTER, line, message, fix, severity }));

      let due: string;
      if (item.due === TODO_OWNER) {
        add("no-date", `${item.id}: "${item.what}" has no due date yet`, `Owner: set due in ${REGISTER}`);
        continue;
      } else if (item.due) {
        due = item.due;
      } else if (item.every && item.lastDone) {
        due = addMonths(item.lastDone, MONTHS[item.every]);
      } else {
        add(
          "never-done",
          `${item.id}: "${item.what}" (every ${item.every}) has never been done`,
          `Do it, then set lastDone in ${REGISTER}`
        );
        continue;
      }
      const left = daysBetween(ctx.today, due);
      if (left < 0) {
        add(
          "overdue",
          `${item.id}: "${item.what}" was due on ${due}`,
          `Do it now, then update ${REGISTER} (lastDone, or a new due date)`,
          "error"
        );
      } else if (left <= item.warnDays) {
        add("due", `${item.id}: "${item.what}" is due on ${due}, in ${left} days`, `Plan it; then update ${REGISTER}`);
      }
    }
    return findings;
  },
};

export default check;
