# Youlyx

**Youlyx** (*"You-licks"*) is a **local-first, open-source YouTube creator intelligence suite** and Manifest V3 Chrome Extension. It brings channel analytics, retention curves, competitor & outlier tracking, keyword opportunity scoring, comment question-mining, and BYO-LLM creative tools into one calm workspace—with **zero subscriptions, zero AI credit paywalls, and full data privacy**.

## Highlights

- **Local-First & Private:** Runs on `127.0.0.1` with Node's built-in `node:sqlite`, Google OAuth 2.0 + PKCE (`S256`), and AES-256-GCM encryption for OAuth tokens and stored API keys.
- **Bring Your Own Model (Local or Cloud):** Configure **Ollama**, **LM Studio**, **OpenAI**, **OpenRouter**, or **Gemini** directly in **Settings** (or via `.env`) for Daily Ideas, Titles, Scripts, AI Coach, and Vision Thumbnail Critique.
- **Multi-Channel & Any Niche:** Connect multiple YouTube channels with independent `longform` / `shorts` profiles, custom niche context, any ISO region, and any YouTube category.
- **Quota-Disciplined Live YouTube API:** 6-hour per-channel SQLite caching, shared 8,000-unit daily budget meter, and a 50/day `search.list` cap so you stay comfortably inside the free YouTube Data API tier.
- **Unified MV3 Chrome Extension (`chrome-extension/`):** Displays live Outlier, True VPH, and Keyword Opportunity overlays + 1-click **Track Channel** on YouTube watch/search pages, plus a **YouTube Studio Bridge** (`studio.youtube.com`) with live as-you-type Title SEO checks and opt-in local Impressions/CTR sync.
- **Built-In Free MCP Server (`youlyx-mcp`):** Connect Claude Desktop, Cursor, Windsurf, or Gemini CLI directly to your local Youlyx analytics, retention drop-off diagnostics, outliers, real transcripts, packaging history, and comment questions—at `$0/mo`.
- **Real Transcripts & Retention Drop-Off Diagnostics:** Fetches timestamped YouTube captions (cached in SQLite) and correlates them with YouTube Analytics `audienceWatchRatio` retention curves to pinpoint the exact spoken lines causing viewer exits.
- **Background VPH & Packaging History:** Batched snapshots (`1 quota unit / 50 videos`) compute true Views Per Hour (VPH) and automatically detect own & competitor title/thumbnail changes.
- **Multi-Turn Channel-Grounded AI Coach:** Persistent SQLite chat threads grounded in your real analytics, Studio Sync CTR, top outliers, and mined comment questions.
- **Local Thumbnail Packaging Lab & BYO Image Gen:** Offline 3-size YouTube feed preview (Desktop Home, Mobile Feed, 168×94 Sidebar) with Dark/Light YouTube surfaces, Grayscale Contrast, Squint Blur (4px), plus optional Imagen / OpenAI / local Flux image generation.
- **Opt-In Write Mode + 1-Click Rollback & Local FFmpeg Shorts Clipper:** Safe Read-Only default; opt in via Settings to push Video SEO updates live with automatic SQLite rollback snapshots, export/import shareable **Community Niche Packs (`.youlyx-pack.json`)**, and clip 9:16 vertical Shorts locally via FFmpeg.

## Quick Start (Local)

Requires **Node.js >= 22.5**.

```bash
git clone https://github.com/yogesh1533/youlyx.git
cd youlyx
npm install
cp .env.example .env
```

1. *(Optional)* Add your Google OAuth credentials (`YOULYX_GOOGLE_CLIENT_ID`, `YOULYX_GOOGLE_CLIENT_SECRET`) to `.env` with redirect URI `http://127.0.0.1:4173/auth/callback`.
2. Start the development servers (Vite web app on `:4173` + API server on `:4174`):
   ```bash
   npm run dev
   ```
   Or build and run the single production server on `http://127.0.0.1:4173`:
   ```bash
   npm start
   ```
3. Open **Settings** in the app to connect your YouTube channel, pick an LLM preset (e.g., Ollama or OpenAI), and copy your **Chrome Extension Pairing Token**.

## Quick Start (Docker)

```bash
cp .env.example .env
docker compose up -d --build
```

Then open `http://127.0.0.1:4173`. SQLite and encrypted tokens persist in the `youlyx_data` Docker volume (`/data`).

## MCP Server Setup (`youlyx-mcp`)

Open **Settings -> Local MCP Server** and click **Copy MCP Config JSON**, or add this to Claude Desktop / Cursor / Gemini CLI:

```json
{
  "mcpServers": {
    "youlyx": {
      "command": "node",
      "args": ["/absolute/path/to/youlyx/server/mcp.mjs"]
    }
  }
}
```

Available MCP tools: `list_channels`, `get_channel_analytics`, `get_niche_outliers`, `get_keyword_opportunities`, `get_video_transcript`, `diagnose_retention_dropoffs`, `get_packaging_history`, and `get_comment_questions`.

## Chrome Extension Setup

1. Open `chrome://extensions`, enable **Developer mode**, and click **Load unpacked**.
2. Select the `chrome-extension/` folder.
3. Click the Youlyx extension icon to open the **Side Panel**.
4. Paste the **Pairing Token** from Youlyx **Settings -> Chrome Extension Pairing** and click **Save & Test Connection**.

## Architecture

- `server/index.mjs` — HTTP API, OAuth PKCE flow, AES-256-GCM credential encryption, LLM/Vision proxy, `/api/ext` endpoint, and hardened `dist/` static server.
- `server/db.mjs` — Per-channel SQLite schema (`node:sqlite`), 6-hour API cache, quota counters, niche channels/outliers, snapshots, keywords, comments, ideas, titles, and critiques.
- `server/youtube-live.mjs` — YouTube Data API v3 & YouTube Analytics API v2 fetchers (including per-video `audienceWatchRatio` retention curves).
- `src/` — Vanilla JS + Vite frontend styled with the Cool Gray + Periwinkle calm design system (`Metric -> Verdict -> 1-Click Fix`, `⌘K` Command Palette).
- `chrome-extension/` — Unified Manifest V3 Chrome Extension (overlay bar + Side Panel).

## Testing & Contributing

```bash
npm test
npm run build
```

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md). Licensed under the [MIT License](LICENSE).
