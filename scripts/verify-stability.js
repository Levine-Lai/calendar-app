const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const provider = read("android/app/src/main/java/com/local/sportscalendar/MlbTodayWidgetProvider.java");
const worker = read("android/app/src/main/java/com/local/sportscalendar/WidgetRefreshWorker.java");
const manifest = read("android/app/src/main/AndroidManifest.xml");
const app = read("public/app.js");
const styles = read("public/styles.css");
const storage = read("public/calendar-storage.js");
const core = read("public/calendar-core.js");
const gradle = read("android/app/build.gradle");
const packageJson = require(path.join(root, "package.json"));
const versionManifest = JSON.parse(read("public/version.json"));
const updateConfig = read("public/update-config.js");
const androidBuild = read("scripts/build-android.js");
const newsWorker = read("android/app/src/main/java/com/local/sportscalendar/TeamNewsRefreshWorker.java");
const newsPushManager = read("android/app/src/main/java/com/local/sportscalendar/TeamNewsPushManager.java");
const newsMessagingService = read("android/app/src/main/java/com/local/sportscalendar/NewsMessagingService.java");
const newsUpdater = read("firebase/functions/update-static-news.js");
const mainActivity = read("android/app/src/main/java/com/local/sportscalendar/MainActivity.java");
const index = read("index.html");
const customScheduleCore = read("public/custom-schedule-core.js");
const customScheduleConfig = read("public/custom-schedule-agent-config.js");
const customScheduleWorker = read("workers/custom-schedule-agent/src/index.js");
const customScheduleWorkerConfig = read("workers/custom-schedule-agent/wrangler.toml");
const teamNewsConfig = read("public/team-news-config.js");
const arsenalNews = JSON.parse(read("public/news/arsenal.json"));
const launchScreen = read("android/app/src/main/res/drawable/launch_screen.xml");
const androidStyles = read("android/app/src/main/res/values/styles.xml");
const androidColors = read("android/app/src/main/res/values/colors.xml");
const webBuild = read("scripts/build-web.js");
const newsWidgetProvider = read("android/app/src/main/java/com/local/sportscalendar/MatchDetailWidgetProvider.java");
const newsWidgetWorker = read("android/app/src/main/java/com/local/sportscalendar/NewsWidgetRefreshWorker.java");
const newsWidgetData = read("android/app/src/main/java/com/local/sportscalendar/TeamNewsWidgetData.java");
const widgetNetworkClient = read("android/app/src/main/java/com/local/sportscalendar/WidgetNetworkClient.java");
const newsWidgetInfoLegacy = read("android/app/src/main/res/xml/match_detail_widget_info.xml");
const newsWidgetInfo = read("android/app/src/main/res/xml-v31/match_detail_widget_info.xml");
const newsWidgetLayout = read("android/app/src/main/res/layout/widget_match_detail.xml");
const newsWidgetItemLayout = read("android/app/src/main/res/layout/widget_news_item.xml");
const newsWidgetService = read("android/app/src/main/java/com/local/sportscalendar/NewsWidgetService.java");
const arsenalNewsUpdater = read("firebase/functions/update-arsenal-news.js");
const arsenalNewsCore = read("firebase/functions/arsenal-news-core.js");
const arsenalNewsWorkflow = read(".github/workflows/arsenal-news.yml");
const blueJaysNewsWorkflow = read(".github/workflows/blue-jays-news.yml");
const scoreCacheCore = read("public/score-cache-core.js");
const scoreCacheUpdater = read("firebase/functions/update-score-cache.js");
const scoreCacheWorkflow = read(".github/workflows/score-cache.yml");
const scoreCache = JSON.parse(read("public/scores/espn.json"));
const currentVersionCode = Number(updateConfig.match(/currentVersionCode:\s*(\d+)/)?.[1]);

const tracked = (folder) => execFileSync("git", ["ls-files", folder], { cwd: root, encoding: "utf8" }).trim();
const checks = [
  ["01 WorkManager即时刷新", provider.includes("enqueueImmediateRefresh") && !provider.includes("EXECUTOR.execute")],
  [
    "02 Worker失败后保持周期刷新",
    worker.includes("Result.retry()")
      && !worker.includes("Result.failure()")
      && worker.includes("scheduleLiveFollowUpIfNeeded")
  ],
  ["03 中冠赛中状态", provider.includes("applyCfaStatus") && provider.includes("TimeUnit.HOURS.toMillis(4)")],
  ["04 数据备份恢复", fs.existsSync(path.join(root, "public/calendar-storage.js")) && !app.includes("localStorage.removeItem(storageKey")],
  ["05 动态赛季", app.includes("getWorldCupYear") && app.includes("`${year}0410`")],
  ["06 延迟启动任务", app.includes("requestIdleCallback") && app.includes(".slice(0, 24)")],
  ["07 并行更新限流", app.includes("mapLimit(leagueEntries, 3") && app.includes("mapLimit(leagueTeams, 4")],
  ["08 五态状态模型", core.includes("postponed") && core.includes("canceled") && core.includes("classifyEventStatus")],
  ["09 刷新时间与错误", provider.includes("widget_refresh_status") && app.includes("lastSuccessAt")],
  ["10 网络与图片上限", read("android/app/src/main/java/com/local/sportscalendar/WidgetNetworkClient.java").includes("MAX_IMAGE_PIXELS")],
  ["11 分离与原子存储", fs.existsSync(path.join(root, "android/app/src/main/java/com/local/sportscalendar/WidgetEventStore.java"))],
  ["12 每组件独立日期", provider.includes("selectedDayOffsetKey(appWidgetId)")],
  ["13 移除过宽FileProvider", !manifest.includes("FileProvider") && manifest.includes('android:allowBackup="false"')],
  ["14 禁止混合内容", read("android/app/src/main/java/com/local/sportscalendar/MainActivity.java").includes("MIXED_CONTENT_NEVER_ALLOW")],
  ["15 内部组件Receiver", manifest.includes('android:name=".WidgetActionReceiver"') && manifest.includes('android:exported="false"')],
  ["16 导入安全限制", app.includes("maxImportBytes") && app.includes("maxImportEvents") && core.includes("sanitizeColor")],
  ["17 正式签名流程", gradle.includes("signingConfigs") && gradle.includes("shrinkResources true")],
  ["18 职责模块拆分", ["calendar-storage.js", "calendar-image-cache.js"].every((file) => fs.existsSync(path.join(root, "public", file)))],
  ["19 仓库生成物清理", fs.existsSync(path.join(root, ".gitignore")) && !tracked("node_modules") && !tracked("www")],
  [
    "20 版本配置一致",
    gradle.includes(`versionName "${packageJson.version}"`)
      && updateConfig.includes(`currentVersionName: "${packageJson.version}"`)
      && Number.isInteger(currentVersionCode)
      && gradle.includes(`versionCode ${currentVersionCode}`)
      && Number(versionManifest.versionCode) > 0
  ],
  [
    "21 新闻后台任务持续运行",
    newsWorker.includes("Result.retry()")
      && !newsWorker.includes("Result.failure()")
      && newsPushManager.includes("wasNotificationRemembered")
  ],
  [
    "22 FCM失败通知持久重试",
    newsUpdater.includes("pendingNotificationIds")
      && newsUpdater.includes("collectPendingNotificationItems")
      && newsUpdater.includes("failedIds")
      && arsenalNewsUpdater.includes("collectPendingNotificationItems")
      && arsenalNewsWorkflow.includes('NEWS_NOTIFY_ONLY: "true"')
      && newsMessagingService.includes("setLargeIcon")
  ],
  [
    "23 新闻三级阅读与官方图片",
    app.includes("renderHomeTeamNews")
      && app.includes("openTeamNewsArticle")
      && app.includes("normalizeNewsImageUrl")
      && styles.includes(".team-news-article-page")
      && newsUpdater.includes("extractMlbArticleImage")
  ],
  [
    "24 手机新闻排版与返回",
    styles.includes(".home-news-list .team-news-card-media")
      && styles.includes("aspect-ratio: 4 / 3")
      && styles.includes("grid-auto-rows: max-content")
      && app.includes("bindTeamNewsBackGestures")
      && app.includes("SportsCalendarHandleBack")
      && !app.includes("已自动同步")
      && mainActivity.includes("window.SportsCalendarHandleBack")
  ],
  [
    "25 多日期组件图标与首页精简",
    provider.includes("root.put(dayKey, snapshot)")
      && !provider.includes("cacheDetailWidgetGames(context);\n        MatchDetailWidgetProvider.refreshAllViews")
      && !read("index.html").includes("我的偏好")
      && !read("index.html").includes("文件导入")
      && !read("index.html").includes('id="teamNewsPanelStatus"')
  ],
  [
    "26 固定签名身份守卫",
    androidBuild.includes("expectedSignerSha256")
      && androidBuild.includes("7ef83e3ec40b7bf1e9aaf551589ee73c378fc26f29202255f0466bcab759bed0")
      && androidBuild.includes("签名证书不匹配，已停止打包")
      && androidBuild.includes("fs.rmSync(outputApk)")
      && gradle.includes("debug {")
      && gradle.includes("signingConfig signingConfigs.release")
  ],
  [
    "27 runner menu entry without full-screen launch animation",
    !index.includes('id="launchAnimation"')
      && !index.includes("public/launch-animation.js")
      && index.includes('class="menu-runner"')
      && index.includes("public/assets/branding/launch-runner.gif")
      && styles.includes(".menu-runner")
      && androidColors.includes("#FBF4EA")
      && !launchScreen.includes("@mipmap/ic_launcher")
      && androidStyles.includes("@drawable/splash_transparent_icon")
      && mainActivity.includes("handleNewsIntent")
      && !mainActivity.includes("SportsCalendarLaunch")
      && !mainActivity.includes("playLaunchOnResume")
      && !fs.existsSync(path.join(root, "public/launch-animation.js"))
      && fs.existsSync(path.join(root, "public/assets/branding/launch-runner.gif"))
      && webBuild.includes("prototypeBrandingPattern")
  ],
  [
    "28 组件2新闻大图与独立刷新",
    newsWidgetInfo.includes('android:targetCellWidth="4"')
      && newsWidgetInfo.includes('android:targetCellHeight="3"')
      && newsWidgetInfo.includes('android:minHeight="188dp"')
      && newsWidgetInfoLegacy.includes('android:minHeight="188dp"')
      && newsWidgetLayout.includes('android:id="@+id/news_widget_image"')
      && newsWidgetLayout.includes('android:scaleType="fitCenter"')
      && newsWidgetLayout.includes('android:layout_height="0dp"')
      && newsWidgetLayout.includes('android:layout_weight="5"')
      && newsWidgetLayout.includes('android:layout_weight="2"')
      && newsWidgetLayout.includes('android:textSize="19sp"')
      && newsWidgetProvider.includes("NewsWidgetRefreshWorker.class")
      && newsWidgetProvider.includes("setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)")
      && newsWidgetProvider.includes("TeamNewsWidgetData.loadImage")
      && newsWidgetProvider.includes("openArticlePendingIntent")
      && !newsWidgetProvider.includes("setRemoteAdapter")
      && newsWidgetProvider.includes("15,")
      && newsWidgetWorker.includes("TeamNewsWidgetData.fetchRecent()")
      && newsWidgetData.includes("MAX_ITEMS = 1")
      && newsWidgetData.includes("widget_refresh=")
      && newsWidgetWorker.includes("TeamNewsWidgetData.sameContent")
      && newsWidgetData.includes("Executors.newFixedThreadPool")
      && newsWidgetData.includes("getMlbNewsFeedXml")
      && newsWidgetData.includes("executor.invokeAll(tasks, 26, TimeUnit.SECONDS)")
      && newsWidgetData.includes("img.mlbstatic.com")
      && newsWidgetData.includes('open("public/public/news/blue-jays.json")')
      && widgetNetworkClient.includes("float scale = Math.min(")
      && !widgetNetworkClient.includes("Bitmap.createBitmap(scaled")
      && manifest.includes('android:name=".NewsWidgetService"')
      && !manifest.includes("SportsDetailWidgetService")
      && !fs.existsSync(path.join(
        root,
        "android/app/src/main/java/com/local/sportscalendar/SportsDetailWidgetService.java"
      ))
  ],
  [
    "29 无阴影与比赛 API 韧性",
    styles.includes("box-shadow: none !important")
      && styles.includes("text-shadow: none !important")
      && core.includes("getEspnDatePartitions")
      && app.includes("fetchEspnSchedulePartitions")
      && app.includes("mapLimit(partitions, 4")
      && app.includes("deriveTeamsFromEvents")
      && app.includes("fetchJsonpOnce")
      && packageJson.scripts?.["check:apis"] === "node scripts/check-sports-apis.js"
      && fs.existsSync(path.join(root, "scripts/check-sports-apis.js"))
  ],
  [
    "30 首页隐藏今日比赛、周一日历、组件今日默认与中超队徽兜底",
    !index.includes('id="todayGamesList"')
      && !index.includes('id="todayGamesCount"')
      && app.includes("function renderTodayGames()")
      && app.includes("function renderHomeTodayGame(event)")
      && app.includes('const weekLabels = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]')
      && core.includes("((start.getDay() + 6) % 7)")
      && provider.includes("DEFAULT_SELECTED_DAY_OFFSET = 0")
      && provider.includes("migrateDefaultDaySelection")
      && provider.includes("ExistingWorkPolicy.REPLACE")
      && provider.includes("ExistingPeriodicWorkPolicy.UPDATE")
      && provider.includes("OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST")
      && provider.includes("findEspnEvent(game, liveEvents)")
      && widgetNetworkClient.includes("JSON_ATTEMPTS = 3")
      && provider.includes("defaultSelectedDayOffset()")
      && app.includes("fetchCslOfficialLogoLookup")
      && app.includes('cflCompetitionCode: "CSL"')
      && app.includes("cslKnownLogoFallbacksById")
      && read("scripts/check-sports-apis.js").includes('["中超队徽兜底", "CSL"]')
  ],
  [
    "31 新闻文章独立滚动位置记忆",
    app.includes("articleScrollPositions: new Map()")
      && app.includes("function rememberActiveTeamNewsScrollPosition()")
      && app.includes("function restoreActiveTeamNewsScrollPosition()")
      && app.includes("teamNewsState.activeTeamId")
      && app.includes("restoreActiveTeamNewsScrollPosition()")
  ],
  [
    "32 智能自定义赛程与安全语音入口",
    index.includes('class="panel manage-panel">')
      && index.includes('class="panel custom-schedule-panel" aria-labelledby="customScheduleHeading" hidden')
      && index.includes('id="customScheduleInput"')
      && app.includes("function previewCustomSchedule()")
      && app.includes("function confirmCustomSchedule()")
      && app.includes("startSpeechRecognition")
      && customScheduleCore.includes("function parseScheduleDescription")
      && customScheduleConfig.includes('endpoint: "https://sports-calendar-schedule-agent.nbafantasy.workers.dev/v1/parse"')
      && manifest.includes("android.permission.RECORD_AUDIO")
      && read("android/app/src/main/java/com/local/sportscalendar/SportsWidgetPlugin.java").includes("SpeechRecognizer")
  ],
  [
    "33 Cloudflare DeepSeek 智能赛程代理",
    customScheduleWorker.includes("https://api.deepseek.com/chat/completions")
      && customScheduleWorker.includes("CUSTOM_SCHEDULE_AI_API_KEY")
      && customScheduleWorker.includes("CUSTOM_SCHEDULE_LIMITER.limit")
      && customScheduleWorkerConfig.includes('required = ["CUSTOM_SCHEDULE_AI_API_KEY"]')
  ],
  [
    "34 新闻推送全时段可用",
    !newsUpdater.includes("isBeijingQuietHours")
      && !newsUpdater.includes("Beijing quiet hours are active")
      && !newsPushManager.includes("isBeijingQuietHours")
      && !newsMessagingService.includes("isBeijingQuietHours")
  ],
  [
    "35 日历双击删除与系统下载浏览器",
    index.includes('id="deleteEventModal"')
      && index.includes('id="deleteEventConfirm"')
      && app.includes("function handleDayEventDeleteTap(event)")
      && app.includes("function confirmDayEventDelete()")
      && app.includes("dismissedEventIds")
      && storage.includes("dismissedEventIds")
      && !app.includes("day-modal-event-delete")
      && styles.includes(".day-cell.is-today .day-number")
      && styles.includes("background: #e9aac5")
      && app.includes("AppUpdate?.toDownloadUrl(appUpdateDownloadUrl)")
      && app.includes("plugin?.downloadUpdate")
      && read("public/app-update.js").includes("apkDirectUrl")
      && read("android/app/src/main/java/com/local/sportscalendar/SportsWidgetPlugin.java").includes("Intent.CATEGORY_APP_BROWSER")
      && read("android/app/src/main/java/com/local/sportscalendar/SportsWidgetPlugin.java").includes("base.setComponent")
      && read("android/app/src/main/java/com/local/sportscalendar/SportsWidgetPlugin.java").includes("new ComponentName(")
      && read("android/app/src/main/java/com/local/sportscalendar/SportsWidgetPlugin.java").includes("explicitBrowserIntent(uri)")
      && read("android/app/src/main/java/com/local/sportscalendar/SportsWidgetPlugin.java").includes("getActivity().startActivity(browserIntent)")
  ],
  [
    "36 阿森纳双语新闻框架与无点击高亮切换",
    index.includes('id="homeArsenalNewsList"')
      && index.includes('id="openArsenalNewsBtn"')
      && teamNewsConfig.includes('teamId: "arsenal"')
      && teamNewsConfig.includes('bundledUrl: "public/news/arsenal.json"')
      && arsenalNews.teamId === "arsenal"
      && arsenalNews.items.length >= 3
      && app.includes('renderHomeTeamNews("arsenal"')
      && app.includes("function openExternalNewsUrl")
      && styles.includes("-webkit-tap-highlight-color: transparent")
      && styles.includes(".team-news-language-tab:hover")
      && styles.includes("transform: none")
      && styles.includes(".team-news-original-link")
  ],
  [
    "37 阿森纳双源自动更新、本地队徽与快速缓存",
    teamNewsConfig.includes('logoUrl: "public/assets/teams/arsenal.png"')
      && fs.existsSync(path.join(root, "public/assets/teams/arsenal.png"))
      && arsenalNewsUpdater.includes("Promise.allSettled")
      && arsenalNewsUpdater.includes('teamId: "arsenal"')
      && arsenalNewsCore.includes("https://www.arsenal.com/sitemaps/articles/1/sitemap.xml")
      && arsenalNewsCore.includes("https://www.theguardian.com/football/arsenal/rss")
      && arsenalNewsCore.includes("extractOfficialArticleParagraphs")
      && arsenalNewsCore.includes("parseGuardianArticle")
      && arsenalNews.items.some((item) => item.source === "Arsenal.com" && item.bodyEn.length >= 5)
      && arsenalNewsWorkflow.includes("schedule:")
      && arsenalNewsWorkflow.includes("npm run update:arsenal --prefix firebase/functions")
      && arsenalNewsWorkflow.includes("team-news-updates")
      && app.includes("Promise.allSettled(remoteAttempts)")
      && app.includes("schedulePendingTeamNewsRetry")
      && blueJaysNewsWorkflow.includes('DEFER_NEWS_NOTIFICATIONS: "true"')
      && blueJaysNewsWorkflow.includes('NEWS_NOTIFY_ONLY: "true"')
      && blueJaysNewsWorkflow.includes("wait:published-news")
  ],
  [
    "38 桌面组件多联赛实时比分",
    provider.includes("hydratePremierLeagueScores")
      && provider.includes("applyPremierLeagueEvent")
      && provider.includes("Executors.newFixedThreadPool(Math.min(4")
      && provider.includes("executor.invokeAll(requests, 10, TimeUnit.SECONDS)")
      && widgetNetworkClient.includes("Mozilla/5.0 (Linux; Android 15)")
      && !widgetNetworkClient.includes('"GuansaiRiji/2.3.5"')
  ],
  [
    "39 NBA赛程与比分三级刷新兜底",
    app.includes('id: "nba"')
      && app.includes("fetchEspnTeamSchedule")
      && app.includes("fetchPublishedScoreFallback")
      && app.includes("https://cdn.espn.com/core/")
      && provider.includes("fetchEspnEventsById")
      && provider.includes("applyPublishedScoreFallback")
      && provider.includes("cdn.jsdelivr.net/gh/Levine-Lai/calendar-app@main/public/scores/espn.json")
      && scoreCacheCore.includes('{ id: "nba", sport: "basketball", league: "nba" }')
      && scoreCacheUpdater.includes("CACHE_HEARTBEAT_MS")
      && scoreCacheWorkflow.includes('cron: "3,13,23,33,43,53 * * * *"')
      && scoreCache.items.some((item) => item.league === "nba")
  ]
];

const failures = checks.filter(([, passed]) => !passed);
checks.forEach(([name, passed]) => process.stdout.write(`${passed ? "PASS" : "FAIL"} ${name}\n`));
if (failures.length) process.exit(1);
