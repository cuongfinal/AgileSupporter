import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test, { afterEach } from "node:test";

const jiraUrl = new URL("../src/server/jira.ts", import.meta.url).href;
const stub = (source) => `data:text/javascript,${encodeURIComponent(source)}`;
const stubs = {
  "@/lib/adf": "export const adfToMarkdown = () => '';",
  "./api": "export class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }",
  "./secrets": "export const getSecret = async () => 'fake-token';",
  "./settings": "export const getSettings = () => ({ jira: { baseUrl: 'https://jira.invalid', email: 'test@example.invalid' }, features: { jiraWrite: false } }); export const updateSettings = () => ({});",
};
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL === jiraUrl && Object.hasOwn(stubs, specifier)) {
      return { url: stub(stubs[specifier]), shortCircuit: true };
    }
    if (specifier === "@/lib/jiraTime") {
      return nextResolve(new URL("../src/lib/jiraTime.ts", import.meta.url).href, context);
    }
    return nextResolve(specifier, context);
  },
});
const { withStatusTimes } = await import(jiraUrl);
const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

const change = (created, toString) => ({ created, items: [{ field: "status", toString }] });

test("collects paginated status histories, excluding subtasks even when Jira writes are disabled", async () => {
  const requests = [];
  globalThis.fetch = async (url, options) => {
    assert.equal(url.pathname, "/rest/api/3/changelog/bulkfetch");
    assert.equal(options.method, "POST");
    const body = JSON.parse(options.body);
    requests.push(body);
    return Response.json(requests.length === 1 ? {
      issueChangeLogs: [{ issueId: "1", changeHistories: [
        change("2026-01-01T00:00:00Z", "IN DEVELOPMENT"),
        change("2026-01-02T00:00:00Z", "DEVELOPED"),
      ] }],
      nextPageToken: "page-2",
    } : {
      issueChangeLogs: [{ issueId: "1", changeHistories: [change("2026-01-03T12:00:00Z", "TESTED")] }],
    });
  };
  const result = await withStatusTimes([{ id: "1", subtask: false }, { id: "2", subtask: true }]);
  assert.deepEqual(requests[0], { issueIdsOrKeys: ["1"], fieldIds: ["status"], maxResults: 100 });
  assert.equal(requests[1].nextPageToken, "page-2");
  assert.deepEqual(result[0].statusTimes, { developmentDays: 1, completedDays: 2.5 });
  assert.deepEqual(result[1].statusTimes, { developmentDays: null, completedDays: null });
});

test("splits large requests into Jira's 1000-issue limit and skips empty batches", async () => {
  const batches = [];
  globalThis.fetch = async (_url, options) => {
    batches.push(JSON.parse(options.body).issueIdsOrKeys.length);
    return Response.json({ issueChangeLogs: [] });
  };
  await withStatusTimes([{ id: "subtask", subtask: true }]);
  assert.deepEqual(batches, []);
  await withStatusTimes(Array.from({ length: 1001 }, (_, id) => ({ id: String(id), subtask: false })));
  assert.deepEqual(batches, [1000, 1]);
});

test("surfaces Jira failures and repeated pagination tokens instead of returning partial durations", async () => {
  globalThis.fetch = async () => Response.json({ errorMessages: ["not allowed"] }, { status: 403 });
  await assert.rejects(withStatusTimes([{ id: "1", subtask: false }]), /Jira: Forbidden.*not allowed/);
  globalThis.fetch = async () => Response.json({ issueChangeLogs: [], nextPageToken: "same" });
  await assert.rejects(withStatusTimes([{ id: "1", subtask: false }]), /repeated changelog page/);
});
