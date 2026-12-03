import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";

// Run against a local dev server; all dashboard API requests are mocked.
const examples = [
  ["DEMO-1", 36_000, 45_000],
  ["DEMO-2", 18_000, 18_000],
  ["DEMO-3", 14_400, 0],
  ["DEMO-4", null, 10_800],
  ["DEMO-5", 14_400, null],
  ["DEMO-6", 3_600, 3_601],
  ["DEMO-7", 0, 3_600],
  ["DEMO-8", 43_200, 14_400],
  ["DEMO-9", null, null],
  ["DEMO-99", 7_200, 3_600],
  ["DEMO-98", 7_200, 9_000],
  ["DEMO-10", null, 0],
  ["DEMO-11", 36_000, 57_600],
  ["DEMO-12", 36_000, 0],
  ["DEMO-13", 28_800, 0],
];
const statusTimes = {
  "DEMO-1": { developmentDays: 1.5, completedDays: 3.25 },
  "DEMO-3": { developmentDays: 0.5, completedDays: null },
  "DEMO-8": { developmentDays: 0, completedDays: 1 },
  "DEMO-11": { developmentDays: 2, completedDays: 4.5 },
  "DEMO-99": { developmentDays: 1, completedDays: 2 },
  "DEMO-98": { developmentDays: 1, completedDays: 2 },
};
const tickets = examples.map(([key, totalEstimateSeconds, totalLoggedSeconds]) => ({
  key,
  id: key,
  url: "",
  type: key === "DEMO-99" || key === "DEMO-98" ? "Sub-task" : "Story",
  subtask: key === "DEMO-99" || key === "DEMO-98",
  summary: "Example story",
  status: ["DEMO-9", "DEMO-98", "DEMO-11", "DEMO-12"].includes(key) ? "Done" : "To Do",
  statusCategory: ["DEMO-9", "DEMO-98", "DEMO-11", "DEMO-12"].includes(key) ? "done" : "new",
  assignee: null,
  points: 3,
  totalEstimateSeconds,
  totalLoggedSeconds,
  statusTimes: statusTimes[key] ?? { developmentDays: null, completedDays: null },
  parentKey: key === "DEMO-99" || key === "DEMO-98" ? "DEMO-1" : null,
  parentSummary: null,
  parentType: null,
  descriptionMd: "",
  acMd: "",
  links: [],
  attachments: [],
  labels: [],
  flagged: false,
  updated: "",
  created: "",
  unseenChange: false,
  hasSummary: false,
  review: null,
  reviewStale: null,
}));

let browser;
let page;
const requests = [];
before(async () => {
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_BROWSER_EXECUTABLE_PATH || undefined,
  });
  const context = await browser.newContext({ viewport: { width: 1365, height: 900 } });
  await context.addInitScript(() => localStorage.setItem("dd.sprint", "1"));
  await context.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    requests.push(url);
    const responses = {
      "/api/settings": {
        jira: { projectKey: "DEMO", email: "", boardId: "" },
        repos: [],
        ai: { provider: "claude" },
        features: { usage: false, logTime: false },
        secrets: { "jira.token": { set: false } },
      },
      "/api/ai/status": [],
      "/api/jira/sprints": [{ id: 1, name: "Demo sprint", state: "future", startDate: null, endDate: null, goal: "" }],
      "/api/jira/sprint/1": tickets,
      "/api/jira/search": tickets,
      "/api/jira/me": { accountId: "test-user" },
      "/api/estimate": [],
    };
    if (Object.hasOwn(responses, path)) await route.fulfill({ json: responses[path] });
    else await route.fulfill({ status: 404, json: { error: `Unexpected test request: ${path}` } });
  });
  page = await context.newPage();
  await page.goto(new URL("/sprint", process.env.TEST_APP_URL || "http://127.0.0.1:4310").href);
  await row("DEMO-1").waitFor();
  await page.keyboard.press("Escape");
});

after(async () => {
  await browser?.close();
});

function row(key) {
  return page.getByRole("row").filter({ has: page.getByText(key, { exact: true }) });
}

test("shows aggregated estimates, logged hours, and overtime only when determinable", async () => {
  assert.equal(await row("DEMO-1").getByRole("cell").nth(6).innerText(), "10 h");
  assert.equal(await row("DEMO-1").getByRole("cell").nth(7).innerText(), "Yes (+2.5 h)\nLogged: 12.5 h");
  assert.equal(await page.getByRole("columnheader", { name: "Development completed (until DEVELOPED)" }).innerText(), "Development completed\n(until DEVELOPED)");
  assert.equal(await page.getByRole("columnheader", { name: "Completed after (until TESTED)" }).innerText(), "Completed after\n(until TESTED)");
  assert.equal(await row("DEMO-2").getByRole("cell").nth(7).innerText(), "No\nLogged: 5 h");
  assert.equal(await row("DEMO-3").getByRole("cell").nth(7).innerText(), "No\nLogged: 0 h");
  assert.equal(await row("DEMO-4").getByRole("cell").nth(6).innerText(), "—");
  assert.equal(await row("DEMO-4").getByRole("cell").nth(7).innerText(), "—\nLogged: 3 h");
  assert.equal(await row("DEMO-5").getByRole("cell").nth(7).innerText(), "—\nLogged: —");
  assert.equal(await row("DEMO-6").getByRole("cell").nth(7).innerText(), "Yes (+<0.01 h)\nLogged: 1 h");
  assert.equal(await row("DEMO-7").getByRole("cell").nth(7).innerText(), "Yes (+1 h)\nLogged: 1 h");
  assert.equal(await row("DEMO-1").getByRole("cell").nth(8).innerText(), "1.5 d");
  assert.equal(await row("DEMO-1").getByRole("cell").nth(9).innerText(), "3.25 d");
  assert.equal(await row("DEMO-2").getByRole("cell").nth(8).innerText(), "—");
  assert.equal(await row("DEMO-2").getByRole("cell").nth(9).innerText(), "—");
  assert.equal(await row("DEMO-3").getByRole("cell").nth(8).innerText(), "0.5 d");
  assert.equal(await row("DEMO-3").getByRole("cell").nth(9).innerText(), "—");
  assert.equal(await row("DEMO-4").getByRole("cell").nth(8).innerText(), "—");
  assert.equal(await row("DEMO-8").getByRole("cell").nth(8).innerText(), "0 d");
  assert.equal(await row("DEMO-8").getByRole("cell").nth(9).innerText(), "1 d");
  assert.equal(await row("DEMO-9").getByRole("cell").nth(8).innerText(), "—");
  assert.equal(await row("DEMO-11").getByRole("cell").nth(8).innerText(), "2 d");
  assert.equal(await row("DEMO-11").getByRole("cell").nth(9).innerText(), "4.5 d");
  assert.equal(await row("DEMO-12").getByRole("cell").nth(8).innerText(), "—");
  assert.ok(requests.some((url) => url.pathname === "/api/jira/sprint/1" && url.searchParams.get("statusTimes") === "1"));
});

test("shows subtask time without calculating completion days, including for Done subtasks", async () => {
  assert.equal(await row("DEMO-99").count(), 0);
  await row("DEMO-1").getByRole("button", { name: "Expand" }).click();
  assert.equal(await row("DEMO-99").getByRole("cell").nth(6).innerText(), "2 h");
  assert.equal(await row("DEMO-99").getByRole("cell").nth(7).innerText(), "No\nLogged: 1 h");
  assert.equal(await row("DEMO-99").getByRole("cell").nth(8).innerText(), "—");
  assert.equal(await row("DEMO-99").getByRole("cell").nth(9).innerText(), "—");
  assert.equal(await row("DEMO-99").getByRole("cell").nth(8).getAttribute("title"), "Not calculated for subtasks.");
  assert.equal(await row("DEMO-98").getByRole("cell").nth(7).innerText(), "Yes (+0.5 h)\nLogged: 2.5 h");
  assert.equal(await row("DEMO-98").getByRole("cell").nth(8).innerText(), "—");
  assert.equal(await row("DEMO-98").getByRole("cell").nth(9).innerText(), "—");
});

test("shows time columns in JQL results", async () => {
  await page.goto(new URL("/sprint?src=jql&jql=project%20%3D%20DEMO", process.env.TEST_APP_URL || "http://127.0.0.1:4310").href);
  await row("DEMO-1").waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await row("DEMO-1").getByRole("cell").nth(6).innerText(), "10 h");
  assert.equal(await row("DEMO-1").getByRole("cell").nth(8).innerText(), "1.5 d");
  assert.equal(await row("DEMO-1").getByRole("cell").nth(9).innerText(), "3.25 d");
  assert.ok(requests.some((url) => url.pathname === "/api/jira/search" && url.searchParams.get("statusTimes") === "1"));
});

test("keeps the table scrollable on narrow screens and selection working", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  const table = page.getByRole("table");
  const width = await table.evaluate((element) => ({ visible: element.clientWidth, content: element.scrollWidth }));
  assert.ok(width.content > width.visible);
  for (const [name, index] of [["Development completed (until DEVELOPED)", 8], ["Completed after (until TESTED)", 9]]) {
    const header = await table.getByRole("columnheader", { name }).boundingBox();
    const cell = await row("DEMO-1").getByRole("cell").nth(index).boundingBox();
    assert.ok(header && cell && Math.abs(header.x - cell.x) < 1 && Math.abs(header.width - cell.width) < 1);
  }
  await page.getByRole("checkbox", { name: "DEMO-1", exact: true }).check();
  assert.equal(await page.getByRole("button", { name: "Summarize selected" }).isEnabled(), true);
});

test("localizes the new columns and overtime details", async () => {
  await page.getByRole("radio", { name: "VI" }).click();
  assert.equal(await page.getByRole("columnheader", { name: "Tổng ước lượng (giờ)" }).count(), 1);
  assert.equal(await page.getByRole("columnheader", { name: "Vượt giờ" }).count(), 1);
  assert.equal(await page.getByRole("columnheader", { name: "Hoàn thành phát triển (đến DEVELOPED)" }).count(), 1);
  assert.equal(await page.getByRole("columnheader", { name: "Hoàn thành sau (đến TESTED)" }).count(), 1);
  assert.equal(await page.getByRole("columnheader", { name: "Hoàn thành phát triển (đến DEVELOPED)" }).innerText(), "Hoàn thành phát triển\n(đến DEVELOPED)");
  assert.equal(await page.getByRole("columnheader", { name: "Hoàn thành sau (đến TESTED)" }).innerText(), "Hoàn thành sau\n(đến TESTED)");
  assert.equal(await row("DEMO-1").getByRole("cell").nth(7).innerText(), "Có (+2.5 giờ)\nĐã log: 12.5 giờ");
  assert.equal(await row("DEMO-8").getByRole("cell").nth(8).innerText(), "0 ngày");
  assert.equal(await row("DEMO-8").getByRole("cell").nth(9).innerText(), "1 ngày");
});

test("the estimation page no longer shows the moved time columns", async () => {
  await page.goto(new URL("/estimate", process.env.TEST_APP_URL || "http://127.0.0.1:4310").href);
  await page.getByText("DEMO-1", { exact: true }).waitFor();
  assert.equal(await page.getByText("Tổng ước lượng (giờ)", { exact: true }).count(), 0);
  assert.equal(await page.getByText("Vượt giờ", { exact: true }).count(), 0);
  assert.equal(await page.getByText("Hoàn thành phát triển (đến DEVELOPED)", { exact: true }).count(), 0);
  assert.equal(await page.getByText("Hoàn thành sau (đến TESTED)", { exact: true }).count(), 0);
});
