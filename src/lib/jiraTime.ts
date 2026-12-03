function secondsOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

export function jiraTimeTracking(fields: Record<string, unknown>) {
  const logged = fields.aggregatetimespent;
  return {
    totalEstimateSeconds: secondsOrNull(fields.aggregatetimeoriginalestimate),
    // Jira returns null when nothing is logged; an omitted field is unavailable.
    totalLoggedSeconds: logged === null ? 0 : secondsOrNull(logged),
  };
}

export function overtimeSeconds(estimate: number | null, logged: number | null): number | null {
  return estimate == null || logged == null ? null : Math.max(0, logged - estimate);
}

export interface JiraStatusHistory {
  created: string | number;
  items: { field: string; fieldId?: string; toString?: string | null }[];
}

export function statusDurations(histories: JiraStatusHistory[], now = Date.now()) {
  const changes = histories.flatMap((history) =>
    history.items
      .filter((item) => item.field?.toLowerCase() === "status" || item.fieldId === "status")
      .map((item) => {
        const time = typeof history.created === "number"
          ? history.created < 100_000_000_000 ? history.created * 1000 : history.created
          : Date.parse(history.created);
        if (!Number.isFinite(time)) throw new Error("Jira returned an invalid status transition date.");
        return { time, status: (item.toString ?? "").toLowerCase().replace(/[\s_-]+/g, "") };
      }),
  ).sort((a, b) => a.time - b.time);

  let started: number | undefined;
  let developed: number | undefined;
  let tested: number | undefined;
  let done: number | undefined;
  for (const change of changes) {
    if (change.status === "inprogress" || change.status === "indevelopment") {
      started = change.time;
      developed = undefined;
      tested = undefined;
      done = undefined;
    } else if (started !== undefined && change.status === "developed") developed ??= change.time;
    else if (started !== undefined && change.status === "tested") tested ??= change.time;
    else if (started !== undefined && change.status === "done") done ??= change.time;
  }
  const days = (end: number | undefined) => started !== undefined && end !== undefined ? (end - started) / 86_400_000 : null;
  return {
    developmentDays: days(developed ?? tested ?? done ?? now),
    completedDays: days(tested ?? done ?? now),
  };
}

export function formatTimeAmount(value: number): string {
  return value > 0 && value < 0.005 ? "<0.01" : String(Math.round(value * 100) / 100);
}

export function formatHours(seconds: number): string {
  return formatTimeAmount(seconds / 3600);
}
