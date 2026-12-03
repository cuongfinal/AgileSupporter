import assert from "node:assert/strict";
import test from "node:test";
import { formatHours, formatTimeAmount, jiraTimeTracking, overtimeSeconds, statusDurations } from "../src/lib/jiraTime";

test("reads Jira's aggregated seconds and distinguishes no worklogs from unavailable data", () => {
  assert.deepEqual(
    jiraTimeTracking({
      aggregatetimeoriginalestimate: 36_000,
      aggregatetimespent: 45_000,
      timeoriginalestimate: 3_600,
      timespent: 7_200,
    }),
    { totalEstimateSeconds: 36_000, totalLoggedSeconds: 45_000 },
  );
  assert.deepEqual(jiraTimeTracking({ aggregatetimeoriginalestimate: 0, aggregatetimespent: null }), {
    totalEstimateSeconds: 0,
    totalLoggedSeconds: 0,
  });
  assert.deepEqual(jiraTimeTracking({ aggregatetimeoriginalestimate: null }), {
    totalEstimateSeconds: null,
    totalLoggedSeconds: null,
  });
});

test("overtime only counts time above a known estimate", () => {
  assert.equal(overtimeSeconds(36_000, 45_000), 9_000);
  assert.equal(overtimeSeconds(36_000, 36_000), 0);
  assert.equal(overtimeSeconds(36_000, 18_000), 0);
  assert.equal(overtimeSeconds(0, 3_600), 3_600);
  assert.equal(overtimeSeconds(null, 3_600), null);
  assert.equal(overtimeSeconds(3_600, null), null);
});

test("formats time in hours without rounding a small positive overtime to zero", () => {
  assert.equal(formatHours(0), "0");
  assert.equal(formatHours(5_400), "1.5");
  assert.equal(formatHours(60), "0.02");
  assert.equal(formatHours(1), "<0.01");
  assert.equal(formatHours(18), "0.01");
});

test("calculates elapsed calendar days from the latest start to each subsequent milestone", () => {
  const change = (created: string, toString: string) => ({ created, items: [{ field: "status", toString }] });
  assert.deepEqual(statusDurations([
    change("2026-01-05T12:00:00+0000", "TESTED"),
    change("2026-01-03T00:00:00+0000", "In Development"),
    change("2026-01-04T00:00:00+0000", "DEVELOPED"),
    change("2026-01-04T12:00:00+0000", "IN DEVELOPMENT"),
    change("2026-01-05T00:00:00+0000", "DEVELOPED"),
    change("2026-01-02T00:00:00+0000", "TESTED"),
  ], Date.parse("2026-01-06T00:00:00Z")), { developmentDays: 0.5, completedDays: 1 });
});

test("ignores an abandoned early start when development begins again", () => {
  const change = (created: string, toString: string) => ({ created, items: [{ field: "status", toString }] });
  const durations = statusDurations([
    change("2025-01-01T10:00:00Z", "IN DEVELOPMENT"),
    change("2025-01-01T10:00:04Z", "TO DO"),
    change("2025-01-15T00:00:00Z", "IN DEVELOPMENT"),
    change("2025-01-18T02:24:00Z", "DEVELOPED"),
    change("2025-01-24T06:00:00Z", "TESTED"),
  ], Date.parse("2025-01-25T00:00:00Z"));
  assert.ok(durations.developmentDays !== null);
  assert.ok(durations.completedDays !== null);
  assert.equal(formatTimeAmount(durations.developmentDays), "3.1");
  assert.equal(formatTimeAmount(durations.completedDays), "9.25");
});

test("a reopened ticket starts a new cycle instead of using old completion dates", () => {
  const change = (created: string, toString: string) => ({ created, items: [{ field: "status", toString }] });
  assert.deepEqual(statusDurations([
    change("2026-01-01T00:00:00Z", "IN PROGRESS"),
    change("2026-01-02T00:00:00Z", "DEVELOPED"),
    change("2026-01-03T00:00:00Z", "TESTED"),
    change("2026-01-04T00:00:00Z", "IN PROGRESS"),
  ], Date.parse("2026-01-06T00:00:00Z")), { developmentDays: 2, completedDays: 2 });
});

test("counts active work through today and uses Done when later milestones are missing", () => {
  const change = (created: string, toString: string) => ({ created, items: [{ field: "status", toString }] });
  const today = Date.parse("2026-01-04T00:00:00Z");
  assert.deepEqual(statusDurations([
    change("2026-01-01T00:00:00Z", "IN DEVELOPMENT"),
  ], today), { developmentDays: 3, completedDays: 3 });
  assert.deepEqual(statusDurations([
    change("2026-01-01T00:00:00Z", "IN DEVELOPMENT"),
    change("2026-01-02T00:00:00Z", "DEVELOPED"),
  ], today), { developmentDays: 1, completedDays: 3 });
  assert.deepEqual(statusDurations([
    change("2026-01-01T00:00:00Z", "IN PROGRESS"),
    change("2026-01-03T00:00:00Z", "Done"),
  ], today), { developmentDays: 2, completedDays: 2 });
  assert.deepEqual(statusDurations([
    change("2026-01-01T00:00:00Z", "IN PROGRESS"),
    change("2026-01-02T00:00:00Z", "TESTED"),
    change("2026-01-03T00:00:00Z", "Done"),
  ], today), { developmentDays: 1, completedDays: 1 });
});

test("requires transitions to the requested statuses, and supports Jira timestamp formats", () => {
  const change = (created: string | number, toString: string) => ({ created, items: [{ field: "status", toString }] });
  assert.deepEqual(statusDurations([], Date.parse("2026-01-04T00:00:00Z")), { developmentDays: null, completedDays: null });
  assert.deepEqual(statusDurations([change("2026-01-02T00:00:00Z", "DEVELOPED")], Date.parse("2026-01-04T00:00:00Z")), { developmentDays: null, completedDays: null });
  assert.deepEqual(statusDurations([
    change(1_767_225_600, "INPROGRESS"),
    change(1_767_268_800_000, "TESTED"),
  ], 1_767_312_000_000), { developmentDays: 0.5, completedDays: 0.5 });
  assert.deepEqual(statusDurations([
    change("2026-01-01T12:00:00+0700", "In Progress"),
    change("2026-01-01T05:00:00Z", "Developed"),
  ], Date.parse("2026-01-04T00:00:00Z")), { developmentDays: 0, completedDays: 67 / 24 });
  assert.throws(() => statusDurations([change("invalid", "IN PROGRESS")], Date.parse("2026-01-04T00:00:00Z")), /invalid status transition date/);
});
