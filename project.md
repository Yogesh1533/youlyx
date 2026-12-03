# Youlyx — Multi-Session Project Handoff & Progress Tracker (`project.md`)

> **Instructions for New Antigravity Sessions:**
> 1. Read this file (`project.md`) FIRST to know the exact architecture, strict design rules, completed steps, and the next step to build.
> 2. Only build the **single step** requested by the user.
> 3. After building a step: run the app (`npm run dev` on `http://127.0.0.1:4173`), take desktop (`1440×900`) and mobile (`390×844`) screenshots via the browser subagent, verify the 3–5 second rule and visual calmness, **update the checklist in `project.md`**, and **stop and wait for user approval** before moving to the next step.

---

## 1. Product Identity & Scope
- **App Name:** **Youlyx** (pronounced *"You-licks"*).
- **Zero Legacy Branding:** Never include `vidIQ` or `REA` or internal process/rule text anywhere in the UI, page titles, package files, extension manifest, or headings.
- **Target Persona:** ONE creator growing their own YouTube channel (`@creatorlab`, AI & tech education content, long-form + Shorts).
- **Core Goal:** Everything vidIQ does, built so clean and calm that the ONE next action is obvious in **3–5 seconds** on every screen.

---

## 2. Non-Negotiable Design & UX Rules
1. **Calm, Simple, 3-Second Hierarchy:**
   - Avoid button fatigue or card walls. Highlight **1 primary filled button** (`.yx-btn-primary`) for the screen's main recommended action; use ghost buttons (`.yx-btn-ghost`), quiet links (`.yx-link-quiet`), `⋯` overflow menus, or clickable tiles for secondary actions.
   - Progressive disclosure: summary first, drawer or expandable details only when clicked. Never show giant forms, checklists, and tables all at once.
2. **Copy Discipline:**
   - Max 12 words per sentence, zero paragraphs. Numbers, badges, charts, and thumbnails come before sentences.
   - Buttons never wrap to 2 lines (`white-space: nowrap`, short `Verb + Noun` labels).
   - Never truncate alert banners with ellipsis.
3. **Typography & Theme Palette (`src/style.css`):**
   - Font: `'Plus Jakarta Sans'` (`400`, `500`, `600`, `700` weights), clean & light sizing.
   - Cool Gray Surfaces:
     - Dark mode: Canvas `#181a20`, Surface `#20232b`, Elevated `#2a2e39`, Border `#323744`, Text `#f3f4f6`, Muted `#9ca3af`.
     - Light mode: Canvas `#f3f4f6`, Surface `#ffffff`, Elevated `#e5e7eb`, Border `#d1d5db`, Text `#111827`, Muted `#6b7280`.
   - 1 Brand Accent (Soft Periwinkle / Pastel Indigo): Dark `#a5b4fc` (foreground `#0f172a`), Light `#6366f1` (foreground `#ffffff`).
   - Semantic Verdict Colors: Green (`--yx-good`: `#34d399` / `#059669`), Amber (`--yx-fix`: `#fbbf24` / `#d97706`), Red (`--yx-problem`: `#fb7185` / `#e11d48`).
   - Breathing Room: `32px` stage padding (`20px` on mobile), `24px` gaps, `1440px` max stage width (centered via `margin-inline: auto`), `16px` rounded cards, subtle micro-motion respecting `prefers-reduced-motion`.
4. **Left Sidebar Information Architecture (`src/main.js` -> `SIDEBAR_GROUPS`):**
   - Clean, uncongested layout: top-level links for single views (`Today`, `Settings & Providers`) and collapsible `<details class="yx-nav-dropdown">` groups for:
     - **Research:** `Keywords`, `Outliers`, `Trending`, `Competitors`, `Similar Channels`
     - **Create:** `Ideas`, `AI Coach`, `Titles`, `Thumbnails`, `Scripts`, `Studio`
     - **Optimize:** `Video SEO`, `A/B Tests`, `Chapters`, `Transcripts`
     - **Grow:** `Channel Analytics`, `Subscribers`, `Comments`, `Earnings`
     - **Social:** `TikTok + IG Outliers`, `Cross-post Scheduler`
     - **Library:** `Bookmarks`, `Change History`
   - Bottom sidebar footer holds the live velocity pill (`418 VPH` `+38%`).
   - Top bar holds view title, `Demo Mode Active` badge, `⌘K` Command Palette trigger, `Demo Mode` toggle, and Dark/Light theme switcher.

---

## 3. Data, Providers & Security Rules
- **Server Proxy (`server/index.mjs`, `server/youtube-live.mjs`):**
  - Single production server (`npm start` -> `vite build` + `node server/index.mjs`) bound strictly to `127.0.0.1:4173`, serving `dist/` static assets plus `/api/*` and `/auth/*` while blocking `/src`, `/server`, `/scripts`, `/node_modules`, `/package.json`, dotfiles, and traversal paths (`404`).
  - Reads `.env` (`YOULYX_*` prefix, template in `.env.example`). Never log or expose keys/tokens to the client.
  - Google OAuth 2.0 with **PKCE (`S256`) + `state` check** (`/auth/login`, `/auth/callback` -> `http://127.0.0.1:4173/auth/callback`). Rejects missing/mismatched/expired `state` with an `HTTP 400` plain HTML error page.
  - Read-only scopes only: `youtube.readonly`, `yt-analytics.readonly`, `yt-analytics-monetary.readonly`. Live vs Demo is decided server-side from a valid `HttpOnly` session cookie (`youlyx_session`); client `mode=` query params are ignored.
  - Stored tokens encrypted on disk (`server/.tokens.enc`) using **AES-256-GCM**.
- **Provider & Adapter Layer (`src/providers/index.js`, `src/providers/live-adapters.js`, `src/providers/step10-adapters.js`):**
  - `YouTubeProvider` + live page adapters (`Today`, `Channel Analytics`, `Subscribers`, `Earnings`, `Comments`, `Video SEO`, `Chapters`, `Transcripts`): read-only live fetch with 15-min cache, daily 10,000-unit quota meter (80% warning, zero `search.list` calls), and Demo fallback on error.
  - `LLMProvider` (`/api/llm/generate`) & `ImageProvider` (`/api/image/generate`): server-side proxies with Demo Mode fallback.
  - `KeywordVolumeAdapter`, `OutlierAndTrendingAdapter`, `TikTokAndInstagramAdapter`, and Step 10 adapters (`Scripts`, `Studio`, `A/B Tests`, `Social`, `Bookmarks`, `Change History`): Demo Mode defaults.
- **Sanitization (`src/utils/sanitize.js`):**
  - Always pass dynamic strings through `sanitizeText()` before HTML interpolation.

---

## 4. Key Files Map
- `/Users/yogesh/Developer/apps/youlyx/index.html` — App shell, sidebar container, top bar, `⌘K` `<dialog>`.
- `/Users/yogesh/Developer/apps/youlyx/src/style.css` — Cool Gray + Periwinkle design system, responsive grids, bottom-right `.yx-toast-region`, and styles for all 25 sidebar routes.
- `/Users/yogesh/Developer/apps/youlyx/src/main.js` — Router (`?route=` support), sidebar dropdowns, `⌘K` Command Palette, and view renderers/handlers for all 25 routes.
- `/Users/yogesh/Developer/apps/youlyx/src/components/ui.js` — Reusable primitives: `Card` (`variant: 'ghost'` support), `ScoreMeter`, `Sparkline`, `ActionItem`, `VerdictBadge`, `DataTable`, `ThumbPreview`, `Skeleton`.
- `/Users/yogesh/Developer/apps/youlyx/src/components/icons.js` — Tree-shaken local `lucide` SVG icon helper (`icon()`).
- `/Users/yogesh/Developer/apps/youlyx/src/providers/index.js`, `live-adapters.js`, `step10-adapters.js` — Provider & Adapter layer, 15-min client cache, quota telemetry, and live/demo page adapters.
- `/Users/yogesh/Developer/apps/youlyx/src/utils/sanitize.js` — `sanitizeText()` and `clampWords()`.
- `/Users/yogesh/Developer/apps/youlyx/server/index.mjs`, `/Users/yogesh/Developer/apps/youlyx/server/youtube-live.mjs` — `127.0.0.1:4173` production server, `dist/` static handler, OAuth PKCE + `state`, AES-256-GCM token store, quota meter, read-only YouTube endpoints, and LLM/Image proxies.
- `/Users/yogesh/Developer/apps/youlyx/chrome-extension/` — Manifest V3 Chrome Extension (`Youlyx for YouTube`).

---

## 5. Step-by-Step Build Progress & Roadmap

- [x] **Step 1: Layout/Design System, Security Proxy, Providers & Settings** *(Completed & Verified)*
  - Rebranded to Youlyx, collapsible dropdown sidebar, Cool Gray + Periwinkle theme, `Plus Jakarta Sans` font, OAuth PKCE server, AES-256-GCM encryption, Quota meter, `⌘K` palette.
- [x] **Step 2: `Today` (Home Dashboard — Calm 3-Second Revision)** *(Completed & Verified)*
  - Single dismissible alert banner, greeting row, full-width Hero card with glowing score ring (`86`) + single primary button (`Fix Title`) + quiet drawers (`2 more actions`, `Why this score?`), 4-tile clickable KPI strip, slim This Week progress card.
- [x] **Step 3: `Keywords` (Research Explorer)** *(Completed & Verified)*
  - Implemented `KeywordVolumeAdapter` + `YouTubeProvider.searchVideos(query)` (`src/providers/index.js`), `renderKeywordsView()` + state/action wiring (`src/main.js`), and Keywords layout styles (`src/style.css`).
  - Search any term or quick-pick preset → 0–100 Score ring + top keyword-in-title hero card + `Use in Video` CTA + expandable title suggestions drawer, 3-tile KPI strip (monthly volume + 7d sparkline, competition gauge, top video velocity), sortable/filterable explorer table (`Related Keywords`, `Questions People Ask`, `Saved List` tabs + `Save` / `Use in Video`), and 3-column Top Ranking Videos row.
- [x] **Step 4: `Outliers` + `Trending`** *(Completed & Verified)*
  - Added `OutlierAndTrendingAdapter` (`src/providers/index.js`), `renderOutliersView()` + `renderTrendingView()` + `renderBlueprintDrawer()` and filter/country/sort/save/model handlers (`src/main.js`), and Step 4 layout styles (`src/style.css`).
  - Outliers: niche/format/min-multiplier/saved filters, multiplier/VPH sorting, #1 hero spotlight + 2-column feed with large 16:9 thumbnails, multiplier badges, views vs channel baseline, 1-line "Why it worked", `Model It` + expandable blueprint drawer (`Research in Keywords →`).
  - Trending: category filters, country selector (`US`, `UK`, `CA`, `AU`, `IN`) recalculating VPH/rank, saved filter, VPH/views sorting, #1 hero spotlight + 2-column feed.
- [x] **Step 5: `Video SEO`** *(Completed & Verified)*
  - Added `POST /api/youtube/video/update` (`server/index.mjs`) with OAuth write-scope (`youtube.force-ssl`) guard and Demo Mode fallback.
  - Added `MY_CHANNEL_VIDEOS`, `YouTubeProvider.getMyVideos()` / `updateVideoMetadata()`, and `VideoSeoEngine` 15-point scorer + deterministic auto-fixes + auto chapters + scored tag suggestions (`src/providers/index.js`).
  - Added `renderVideoSeoView()`, live DOM score sync (`syncVideoSeoLiveUI()`), 3 collapsible `<details>` checklist groups (`Title`, `Description`, `Tags / Packaging`), My Videos / Paste Draft modes, copy actions, and native `<dialog>` push confirmation (`src/main.js`, `src/style.css`).
- [x] **Step 6: `Ideas`, `AI Coach`, `Competitors` + `Similar Channels`** *(Completed & Verified)*
  - Extended `src/components/icons.js` (`plus`, `send`, `x`), added `Card()` `variant: 'ghost'` support (`src/components/ui.js`), upgraded `POST /api/llm/generate` (`server/index.mjs`) with Fast/Deep modes and `@creatorlab` channel context grounding, and added `IdeasAdapter` + `CompetitorsAdapter` (`src/providers/index.js`).
  - Added `renderIdeasView()`, `renderAiCoachView()` (plain wording, `15px+` typography, Metric → Verdict → Action quick cards, `16px` Clear right padding, full-width reply bubbles, high-contrast placeholder), `renderCompetitorsView()`, `renderSimilarChannelsView()`, Settings `1` filled / `5` ghost buttons (`src/main.js`), and responsive styles (`src/style.css`).
  - Verified `npm run build` and live browser checks across Step 6 views plus Settings & Providers (`1` primary / `5` ghost buttons) and AI Coach (`0` console errors).
- [x] **Step 7: `Thumbnails`** *(Completed & Verified)*
  - Upgraded `POST /api/image/generate` (`server/index.mjs`) with live Gemini Imagen support + Demo Mode 16:9 SVG studio generator, 4-dimension scoring (`contrast`, `face`, `textSize`, `clutter`), and 3 targeted fixes.
  - Added `ThumbnailsAdapter` and upgraded `ImageProvider` (`src/providers/index.js`) with `generateThumbnail()`, `refineThumbnail()`, offscreen `<canvas>` pixel scoring (`scoreUploadedImage()`), `<canvas>` refinement (`refineUploadedCanvas()`), sample draft upload, and `findSimilarWinners()`.
  - Added `renderThumbnailsView()`, `thumbnailsState`, upload dropzone/picker, quick-refine controls, 4-size YouTube previews (Desktop Home, Mobile Feed, 168×94 Sidebar, 9:16 Shorts + Dark/Light toggle), side-by-side Compare (up to 3), Similar Winners tab, and `Use in Video SEO →` handoff (`src/main.js`, `src/style.css`).
  - Verified `node --check server/index.mjs`, `npm run build`, and `1440×900` desktop screenshot (`0` console errors, all `<img>` rendered, iterations & workspace tabs verified).
- [x] **Step 8: `Titles`** *(Completed & Verified)*
  - Extended `POST /api/llm/generate` (`server/index.mjs`) with `task === 'titles'` (live Gemini JSON + curated/seeded Demo Mode 10-title generation across `How-To`, `Curiosity`, `Benchmark`, and `Contrarian` angles).
  - Added `LLMProvider.generateTitles()` and `TitlesAdapter` (`src/providers/index.js`) with 4-part deterministic `scoreTitle()` (`length`, `power`, `keyword`, `curiosity`), `applyQuickFix()`, `enrichTitles()`, and `buildAbComparison()`.
  - Added `titlesState`, live DOM sync (`syncTitleGraderLiveUI()`, `syncTitleAbLiveUI()`), `renderTitlesView()`, angle/sort filters, Live Title Grader + YouTube truncation preview, A/B Variants comparator, and handoffs to `Video SEO` & `Thumbnails` (`src/main.js`, `src/style.css`).
  - Verified `node --check server/index.mjs`, `npm run build`, and `1440×900` desktop screenshot (`0` console errors, 10 scored titles, live grader updates, A/B Variants tab, 1 primary button).
- [x] **Step 9: `Channel Analytics` (`Subscribers`, `Earnings`)** *(Completed & Verified)*
  - Added `GET /api/youtube/analytics?range=7d|28d|90d|365d` and `buildChannelAnalyticsPayload()` (`server/index.mjs`) with response caching, quota tracking, `7d` parity with Today KPIs, traffic sources, retention benchmarks, 7×6 post-time heatmap, 6 `@creatorlab` video breakdowns, and subscriber demographics/timing.
  - Added `YouTubeProvider.getChannelAnalytics()` and exported `AnalyticsAdapter` (`src/providers/index.js`) with `RANGES`, `RPM_PRESETS`, `calculateEarnings()`, compact formatters, and offline fallback.
  - Built `renderAnalyticsView()`, `renderSubscribersView()`, `renderEarningsView()`, `syncEarningsCalculatorLiveUI()`, SVG trend & retention curves, clickable 7×6 heatmap, inline per-video drilldown + handoffs to `Video SEO`/`Titles`/`Thumbnails`, and `?route=` shell init (`src/main.js`, `src/style.css`).
  - Verified `node --check server/index.mjs`, `npm run build`, live `GET /api/youtube/analytics?range=28d`, and `1440×900` desktop screenshot (`step9-analytics-desktop.png`, 1 primary button, single-row 5-tile KPI strip).
- [x] **Step 10: `Comments`** *(Completed & Verified)*
  - Added `GET /api/youtube/comments`, `POST /api/youtube/comments/reply` (OAuth `youtube.force-ssl` guard + Demo Mode persistence in `demoPostedReplies`), `buildCommentsInboxPayload()`, `buildDemoCommentReply()`, and `task === 'comment_reply'` in `POST /api/llm/generate` (`server/index.mjs`).
  - Added `YouTubeProvider.getComments()`, `YouTubeProvider.postCommentReply()`, `LLMProvider.generateCommentReply()`, and `CommentsAdapter` (`VOICES`, `computeInsights()`, `filterComments()`, fallback replies) (`src/providers/index.js`).
  - Built `renderCommentsView()`, `commentsState`, 4-tile KPI strip (`Unanswered`, `Sentiment`, `Top Topic`, `Reply Velocity`), collapsible Sentiment & Topic Insights drawer (`Research in Keywords →` handoff), status/video/sentiment/search filters, 1-click `Quick Send`, sticky AI Reply Studio (`Direct & Practical`, `Friendly Builder`, `Short & Crisp` voices, `Regenerate`, `Copy`, single primary `Approve & Send`, follow-up composer) (`src/main.js`, `src/style.css`).
  - Verified `node --check server/index.mjs`, `npm run build`, and desktop browser check on `http://127.0.0.1:4173/?route=comments` (`0` console errors, `1` `.yx-btn-primary`, voice switch, insights drawer, and reply send flow).
- [x] **Step 10 (Part 2) & UI Polish: Remaining Sidebar Pages** *(Completed & Verified — commits `0ac70cd` through `fd56e43`)*
  - Fixed `Comments` sticky/mobile sheet reply panel, 15px+ typography, 2-badge limit, single active KPI filter, bottom toast/44px tap targets, and removed invented dates (`0ac70cd`).
  - Built & verified all 9 remaining routes: `Scripts` (`d7e377e`), `Studio` (`1f99921`), `A/B Tests` (`90368d8`), `Chapters` (`f760c78`), `Transcripts` (`4e20671`), `TikTok + IG Outliers` (`448b1c0`), `Cross-post Scheduler` (`9df3338`), `Bookmarks` (`e24b0fb`), and `Change History` (`11f3799`).
  - Polished Settings (`Accessibility` card, 1-line card titles), 3-col -> 1-col KPI grids (no 2+1 orphans), 15px+ badges/meta, Copy toasts, mobile chip wrapping, `⌘K` `Enter` navigation, and 1 primary button per screen (`fd56e43`).
- [x] **Step 11: Read-Only Live Mode & Production Hardening** *(Completed & Verified — commits `bccb8ad`, `fdf580a`)*
  - Added read-only Google OAuth PKCE + `state` (`/auth/login`, `/auth/callback`), `HttpOnly` session cookie, AES-256-GCM token storage, 15-min cache, 10k daily quota meter (80% warning, zero `search.list`), and Live/Demo adapters for `Today`, `Channel Analytics`, `Subscribers`, `Earnings`, `Comments`, `Video SEO`, `Chapters`, and `Transcripts` (`bccb8ad`).
  - Hardened production serving (`vite build` -> `dist/` served by `server/index.mjs` on `127.0.0.1:4173`, blocking `/src`, `/package.json`, dotfiles, and traversal), server-authoritative Live vs Demo mode (ignoring client `mode=` query params), bottom-right `.yx-toast-region`, and plain `HTTP 400` OAuth callback error pages for invalid/missing `state` (`fdf580a`).
- [x] **Phase 1: Open-Source Foundation & Hygiene** *(Completed & Verified)*
  - Removed all personal channel/niche hardcodes (`server/db.mjs`, `server/index.mjs`, `server/youtube-live.mjs`); generalized Trending & Channel Profiles to support any ISO region code and all standard YouTube categories.
  - Replaced hardcoded extension token with per-install pairing token (`GET /api/settings/config`, `POST /api/settings/ext-token/regenerate`) and unified `extension/` + `chrome-extension/` into a single MV3 Chrome Extension with Side Panel pairing.
  - Added runtime BYO LLM & Vision Provider configuration UI in Settings (`POST /api/settings/llm`) with 1-click presets (`Ollama`, `LM Studio`, `OpenAI`, `OpenRouter`, `Gemini`), AES-256-GCM encrypted key storage in SQLite, and local-endpoint support without API keys.
  - Removed 9 unused duplicate view files in `src/views/`, fixed `scripts/dev.mjs` API port alignment (`4174`), and added `server/*.sqlite*` to `.gitignore`.
  - Added `LICENSE` (MIT), `CONTRIBUTING.md`, `SECURITY.md`, `Dockerfile`, `docker-compose.yml`, `.github/workflows/ci.yml`, updated `README.md`, and added `npm test` (`node --test`) automated test suite.
- [x] **Phase 2: Open-Source Differentiators** *(Completed & Verified)*
  - Built-in free local MCP server (`server/mcp.mjs`, `npm run mcp`, `youlyx-mcp` bin) with 8 tools + 2 resources and 1-click Copy MCP Config JSON in Settings.
  - Real YouTube caption fetcher + Retention-to-Transcript Drop-Off Diagnostics (`server/transcripts.mjs`), wired into `GET /api/youtube/transcripts`, `GET /api/youtube/video-inspect`, Analytics Depth UI (`src/views/analytics.js`), and MCP.
  - Background VPH & Packaging History snapshot tracker (`video_vph_snapshots`, `packaging_changes`, `GET /api/packaging-history`, `POST /api/snapshots/run`, batched 1-unit/50-videos scheduler).
  - Local YouTube Studio Extension Bridge (`studio.youtube.com` live title SEO + opt-in local Impressions/CTR sync via `POST /api/ext/studio-sync`, merged into Today/Analytics/Inspect/MCP + 1-click Track Channel on `youtube.com/watch` via `POST /api/ext/track-competitor`).
- [x] **Phase 3: Full Creator OS & Community Ecosystem** *(Completed & Verified)*
  - Opt-in Write Mode (`POST /api/settings/write-mode`, safe Read-Only default) with live `videos.update`, `comments.insert`, persistent `metadata_change_log`, and **1-Click Rollback** (`POST /api/youtube/video/rollback`, `GET /api/change-history`).
  - Multi-turn, channel-grounded **AI Coach** (`src/views/coach.js`, `coach_messages` SQLite table, `/api/coach/history|chat|clear`).
  - Offline **Thumbnail Packaging Preview Lab** (Desktop/Mobile/Sidebar + Dark/Light + Grayscale + Squint Blur) + BYO Image Gen proxy (`POST /api/image/generate`).
  - Shareable **Community Niche Packs** (`GET /api/niche-pack/export`, `POST /api/niche-pack/import`), **Local FFmpeg 9:16 Shorts Clipper** (`server/media.mjs`, `/api/media/capabilities|clip`), and 1-command CLI launcher (`bin/youlyx.mjs` -> `npx youlyx` / `npx youlyx mcp`).
- [x] **Real Analytics 4-Step Upgrade** *(Completed & Verified)*
  - **Step 1 (Deep Growth Analytics & Zero-OAuth Studio CSV):** 4-Quadrant CTR × Retention Diagnosis (`server/analytics-insights.mjs`), 1-of-10 Launch Ranking, Shorts vs Long-Form split (`creatorContentType`), Best Time to Post heatmap, Zero-OAuth YouTube Studio CSV Import/Export (`/api/analytics/import-csv`, `/api/analytics/export`), and `get_growth_diagnosis` MCP tool.
  - **Step 2 (Byte-Hash Thumbnail Swaps, 0-Quota RSS Sync & Hidden Outliers):** SHA-256 thumbnail byte archiving (`server/discovery.mjs`, `/api/thumb-archive/:file`) with side-by-side Before/After swap history, 0-quota YouTube Atom RSS competitor sync (`/api/competitors/sync-rss`), and Hidden Small-Channel Outlier Discovery (`/api/outliers/discover`).
  - **Step 3 (0-Quota Long-Tail Keywords, Seasonality & Search Rank Tracker):** Recursive YouTube Autocomplete expansion + intent clusters (`server/keywords-intel.mjs`, `/api/keywords/expand`), 12-month YouTube Search seasonality sparkline, and Channel Search Rank Tracker `#1–#25` (`/api/keywords/ranks`, `/api/keywords/rank-check`).
  - **Step 4 (Vision-Grade Chrome Extension & Real SQLite A/B Packaging Tracker):** Batched 0-quota In-Feed Outlier Badges (`/api/ext/feed-scores`), Watch Page Engagement Rate + Copyable Tags drawer, Bulk YouTube Studio Table CTR Sync + Live Upload Checklist, and SQLite-backed A/B Packaging Experiments (`ab_experiments`, `/api/ab-tests*`, `renderAbTestsView()`).
