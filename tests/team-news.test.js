const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const TeamNews = require("../public/team-news-core");

test("team news accepts only HTTPS MLB article links", () => {
  assert.equal(TeamNews.normalizeMlbUrl("http://www.mlb.com/bluejays/news/test"), "");
  assert.equal(TeamNews.normalizeMlbUrl("https://example.com/news/test"), "");
  assert.equal(
    TeamNews.normalizeMlbUrl("https://www.mlb.com/bluejays/news/test"),
    "https://www.mlb.com/bluejays/news/test"
  );
});

test("team news hides galleries, replay cards and live viewing guides", () => {
  assert.equal(TeamNews.isArticleLikeNews({ titleEn: "Gallery: 38 shots", url: "https://www.arsenal.com/news/gallery" }), false);
  assert.equal(TeamNews.isArticleLikeNews({ titleEn: "Watch a full match replay from Villa Park", url: "https://www.arsenal.com/news/replay" }), false);
  assert.equal(TeamNews.isArticleLikeNews({ titleEn: "How to watch Arsenal v Villa live on TV", url: "https://www.arsenal.com/news/watch" }), false);
  assert.equal(TeamNews.isArticleLikeNews({ titleEn: "Arteta proud of squad after win", url: "https://www.arsenal.com/news/report" }), true);
});

test("team news accepts only official MLB article images", () => {
  assert.equal(TeamNews.normalizeMlbImageUrl("https://example.com/image.jpg"), "");
  assert.equal(
    TeamNews.normalizeMlbImageUrl("https://img.mlbstatic.com/mlb-images/image/upload/mlb/story.jpg"),
    "https://img.mlbstatic.com/mlb-images/image/upload/mlb/story.jpg"
  );
  assert.match(
    TeamNews.normalizeMlbImageUrl("https://img.mlbstatic.com/mlb-images/image/upload/t_16x9/t_w1536/mlb/story"),
    /\/t_w640\//
  );
});

test("cached Arsenal feed drops media teasers and keeps a brief factual update", () => {
  const item = {
    teamId: "arsenal",
    publishedAt: "2026-12-09",
    summaryEn: "A short club update.",
    bodyEn: ["The goalkeeper's loan has been extended until the end of the season."]
  };
  function withTitle(id, titleEn, bodyEn = item.bodyEn) {
    return { ...item, id, titleEn, bodyEn, url: "https://www.arsenal.com/news/" + id };
  }
  const payload = TeamNews.normalizeNewsPayload({
    teamId: "arsenal",
    items: [
      withTitle("behind", "Behind the scenes as Declan Rice signs new deal"),
      withTitle("training", "The best training images ahead of Real Madrid showdown"),
      withTitle("media", "Arsenal prepare for Madrid", ["Swipe through the gallery below for our training photos."]),
      withTitle("excerpt", "Arsenal club statement", [item.summaryEn]),
      withTitle("loan", "Khari Ranson extends loan")
    ]
  });
  assert.deepEqual(payload.items.map((article) => article.id), ["loan"]);
});

test("Arsenal news accepts only approved free-source domains", () => {
  assert.equal(
    TeamNews.normalizeNewsUrl("https://www.arsenal.com/news/example", "arsenal"),
    "https://www.arsenal.com/news/example"
  );
  assert.equal(
    TeamNews.normalizeNewsUrl("https://www.theguardian.com/football/arsenal/example", "arsenal"),
    "https://www.theguardian.com/football/arsenal/example"
  );
  assert.equal(TeamNews.normalizeNewsUrl("https://theathletic.com/paywalled", "arsenal"), "");
  assert.equal(
    TeamNews.normalizeNewsImageUrl("https://assets.arsenal.com/prod/images/story.webp", "arsenal"),
    "https://assets.arsenal.com/prod/images/story.webp"
  );
});

test("bundled Arsenal framework contains readable official stories", () => {
  const raw = fs.readFileSync(path.join(__dirname, "../public/news/arsenal.json"), "utf8");
  const payload = TeamNews.normalizeNewsPayload(JSON.parse(raw), { teamId: "arsenal" });
  assert.equal(payload.teamId, "arsenal");
  assert.ok(payload.items.length >= 3);
  assert.ok(payload.items.some((item) => item.source === "Arsenal.com"));
  assert.ok(payload.items.every((item) => ["Arsenal.com", "The Guardian"].includes(item.source)));
  assert.ok(payload.items.every((item) => item.bodyEn.length));
  assert.ok(payload.items.every((item) => TeamNews.localizeNewsItem(item, "zh").body.length));
  assert.ok(payload.items.some((item) => item.source === "Arsenal.com" && item.bodyEn.length >= 8));
  assert.ok(payload.items
    .filter((item) => item.source === "Arsenal.com")
    .filter((item) => item.bodyZh.length)
    .every((item) => item.bodyEn.length === item.bodyZh.length));
});

test("team news payload is sorted and deduplicated", () => {
  const payload = TeamNews.normalizeNewsPayload({
    updatedAt: "2026-07-16T08:00:00Z",
    items: [
      {
        id: "older",
        titleEn: "Older story",
        publishedAt: "2026-07-15T08:00:00Z",
        url: "https://www.mlb.com/bluejays/news/older"
      },
      {
        id: "newer",
        titleEn: "Latest story",
        summaryEn: "An English summary.",
        publishedAt: "2026-07-16T07:00:00Z",
        url: "https://www.mlb.com/bluejays/news/newer"
      },
      {
        id: "newer",
        titleEn: "Duplicate story",
        publishedAt: "2026-07-16T07:00:00Z",
        url: "https://www.mlb.com/bluejays/news/newer"
      }
    ]
  });

  assert.deepEqual(payload.items.map((item) => item.id), ["newer", "older"]);
  assert.equal(payload.items[0].teamName, "多伦多蓝鸟");
});

test("team news keeps bounded preloaded article paragraphs", () => {
  const item = TeamNews.normalizeNewsItem({
    id: "body-test",
    titleEn: "Blue Jays story",
    publishedAt: "2026-07-17T00:00:00Z",
    url: "https://www.mlb.com/bluejays/news/body-test",
    bodyEn: [" First paragraph. ", "This browser does not support the video element.", "Second paragraph."],
    titleZh: "蓝鸟新闻",
    summaryZh: "中文摘要",
    bodyZh: [" 第一段。 ", "第二段。"]
  });
  assert.deepEqual(item.bodyEn, ["First paragraph.", "Second paragraph."]);
  assert.equal(item.titleZh, "蓝鸟新闻");
  assert.deepEqual(item.bodyZh, ["第一段。", "第二段。"]);
});

test("team news language pages select matching titles, summaries and bodies", () => {
  const item = {
    titleEn: "Blue Jays update",
    summaryEn: "English summary.",
    bodyEn: ["English body."],
    titleZh: "蓝鸟动态",
    summaryZh: "中文摘要。",
    bodyZh: ["中文正文。"]
  };
  assert.deepEqual(TeamNews.localizeNewsItem(item, "zh"), {
    language: "zh",
    title: "蓝鸟动态",
    summary: "中文摘要。",
    body: ["中文正文。"]
  });
  assert.deepEqual(TeamNews.localizeNewsItem(item, "en"), {
    language: "en",
    title: "Blue Jays update",
    summary: "English summary.",
    body: ["English body."]
  });
});

test("Chinese news page falls back to English for untranslated articles", () => {
  const localized = TeamNews.localizeNewsItem({
    titleEn: "Untranslated story",
    summaryEn: "English only.",
    bodyEn: ["Original paragraph."]
  }, "zh");
  assert.equal(localized.title, "Untranslated story");
  assert.equal(localized.summary, "English only.");
  assert.deepEqual(localized.body, ["Original paragraph."]);
});

test("team news API request uses a bounded Toronto query", async () => {
  let requestedUrl = "";
  const fetchImpl = async (url) => {
    requestedUrl = url;
    return {
      ok: true,
      headers: { get: () => null },
      text: async () => JSON.stringify({
        updatedAt: "2026-07-16T08:00:00Z",
        items: [{
          id: "article-1",
          titleEn: "Blue Jays news",
          publishedAt: "2026-07-16T07:00:00Z",
          url: "https://www.mlb.com/bluejays/news/article-1"
        }]
      })
    };
  };

  const payload = await TeamNews.fetchNews("https://example.cloudfunctions.net/blueJaysNewsApi", { fetchImpl });
  const url = new URL(requestedUrl);
  assert.equal(url.searchParams.get("team"), "toronto-blue-jays");
  assert.equal(url.searchParams.get("limit"), "30");
  assert.equal(payload.items.length, 1);
});

test("team news API can request the Arsenal feed", async () => {
  let requestedUrl = "";
  const fetchImpl = async (url) => {
    requestedUrl = url;
    return {
      ok: true,
      headers: { get: () => null },
      text: async () => JSON.stringify({
        teamId: "arsenal",
        updatedAt: "2026-08-08T08:00:00Z",
        items: [{
          id: "arsenal-article",
          teamId: "arsenal",
          titleEn: "Arsenal update",
          publishedAt: "2026-08-08T07:00:00Z",
          url: "https://www.arsenal.com/news/arsenal-article"
        }]
      })
    };
  };

  const payload = await TeamNews.fetchNews("https://example.com/arsenal.json", { fetchImpl, teamId: "arsenal" });
  assert.equal(new URL(requestedUrl).searchParams.get("team"), "arsenal");
  assert.equal(payload.teamId, "arsenal");
});

test("freshest news payload wins even when a stale CDN responds first", () => {
  const stale = {
    updatedAt: "2026-07-17T01:00:00Z",
    items: [{
      id: "old",
      titleEn: "Old story",
      publishedAt: "2026-07-16T19:00:00Z",
      url: "https://www.mlb.com/bluejays/news/old"
    }]
  };
  const fresh = {
    updatedAt: "2026-07-17T14:00:00Z",
    items: [{
      id: "fresh",
      titleEn: "Fresh story",
      publishedAt: "2026-07-17T13:00:00Z",
      url: "https://www.mlb.com/bluejays/news/fresh"
    }]
  };
  assert.equal(TeamNews.selectFreshestNewsPayload([stale, fresh]).items[0].id, "fresh");
});

test("news refresh returns quickly after a bundled cache succeeds", async () => {
  const startedAt = Date.now();
  const results = await TeamNews.collectFastNewsResults([
    new Promise((resolve) => setTimeout(() => resolve("slow-network"), 120)),
    Promise.resolve("bundled-cache")
  ], 15);
  assert.deepEqual(results, [{ index: 1, value: "bundled-cache" }]);
  assert.ok(Date.now() - startedAt < 100);
});

test("news refresh still waits for a later success when the first endpoint fails", async () => {
  const results = await TeamNews.collectFastNewsResults([
    Promise.reject(new Error("raw GitHub unavailable")),
    new Promise((resolve) => setTimeout(() => resolve("cdn-cache"), 10))
  ], 10);
  assert.deepEqual(results, [{ index: 1, value: "cdn-cache" }]);
});

test("live MLB feed keeps static bilingual content when payloads are merged", () => {
  const live = {
    updatedAt: "2026-07-17T14:00:00Z",
    items: [{
      id: "article",
      titleEn: "Live title",
      publishedAt: "2026-07-17T13:00:00Z",
      url: "https://www.mlb.com/bluejays/news/article"
    }]
  };
  const staticPayload = {
    updatedAt: "2026-07-17T13:30:00Z",
    items: [{
      id: "article",
      titleEn: "Live title",
      bodyEn: ["Full article paragraph."],
      titleZh: "蓝鸟最新消息",
      summaryZh: "中文摘要",
      bodyZh: ["完整文章段落。"],
      imageUrl: "https://img.mlbstatic.com/mlb-images/image/upload/mlb/story.jpg",
      publishedAt: "2026-07-17T13:00:00Z",
      url: "https://www.mlb.com/bluejays/news/article"
    }]
  };
  const merged = TeamNews.mergeNewsPayloads(live, [staticPayload]).items[0];
  assert.deepEqual(merged.bodyEn, ["Full article paragraph."]);
  assert.equal(merged.titleZh, "蓝鸟最新消息");
  assert.deepEqual(merged.bodyZh, ["完整文章段落。"]);
  assert.match(merged.imageUrl, /^https:\/\/img\.mlbstatic\.com\//);
});
test("older Guardian news removes promotion and its corresponding translation", () => {
  const core = require("../public/team-news-core");
  const item = core.normalizeNewsItem({
    id: "guardian-promotions",
    teamId: "arsenal",
    titleEn: "Arsenal news",
    publishedAt: "2026-12-09",
    url: "https://www.theguardian.com/football/2026/dec/09/arsenal-news",
    bodyEn: ["First paragraph.", "Sign up to Football Daily", "Kick off your evenings with the Guardian's take on the world of football", "after newsletter promotion", "Football Daily covered the game."],
    bodyZh: ["第一段", "订阅", "宣传语", "推广之后", "《每日足球》报道了比赛"]
  });
  assert.deepEqual(item.bodyEn, ["First paragraph.", "Football Daily covered the game."]);
  assert.deepEqual(item.bodyZh, ["第一段", "《每日足球》报道了比赛"]);
});
