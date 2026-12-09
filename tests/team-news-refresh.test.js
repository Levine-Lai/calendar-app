const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const TeamNews = require("../public/team-news-core");

const app = fs.readFileSync("public/app.js", "utf8");
const refreshFunctions = app.slice(app.indexOf("async function fetchTeamNewsPayload("), app.indexOf("function renderTeamNews()"));

test("cached Arsenal headlines do not close the refresh or overwrite a newer response", { timeout: 3000 }, async () => {
  const payload = (day) => ({
    teamId: "arsenal", updatedAt: day,
    items: [{ id: day, titleEn: day, url: "https://www.arsenal.com/news/test-article", publishedAt: day, bodyEn: ["The club announced a change to the match schedule."] }]
  });
  const old = payload("2026-10-01");
  const latest = payload("2026-12-01");
  const feed = { items: [], updatedAt: "", loading: false };
  const rendered = [];
  let finishRaw;
  let finishMirror;
  let showCache;
  const cacheShown = new Promise((resolve) => { showCache = resolve; });
  const raw = new Promise((resolve) => { finishRaw = resolve; });
  const mirror = new Promise((resolve) => { finishMirror = resolve; });
  const context = vm.createContext({
    window: {},
    TeamNews: { ...TeamNews, fetchNews: (url) => url === "raw" ? raw : mirror },
    TeamNewsConfig: {},
    getTeamNewsConfig: () => ({ bundledUrl: "/bundled.json" }),
    getTeamNewsApiUrls: () => ["raw", "mirror"],
    getTeamNewsFeedState: () => feed,
    teamNewsState: { activeTeamId: "arsenal" },
    elements: { refreshTeamNewsBtn: { setAttribute() {}, removeAttribute() {} } },
    fetch: async () => ({ ok: true, text: async () => JSON.stringify(old) }),
    localStorage: { setItem() {} },
    teamNewsCacheKeyPrefix: "test:",
    renderTeamNews() { rendered.push(feed.items[0].titleEn); showCache(); },
    setTeamNewsStatus() {},
    scrollToPendingTeamNews() {}
  });
  const pending = vm.runInContext(refreshFunctions + ';refreshTeamNews({teamId: "arsenal"});', context);
  await cacheShown;
  assert.equal(feed.loading, true);
  finishRaw(latest);
  await new Promise(setImmediate);
  assert.equal(feed.items[0].titleEn, "2026-12-01");
  finishMirror(old);
  await pending;
  assert.deepEqual(rendered, ["2026-10-01", "2026-12-01"]);
  assert.equal(feed.loading, false);
});
