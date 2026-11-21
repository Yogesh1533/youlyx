# Youlyx

**Youlyx** (pronounced *"You-licks"*) is a single-creator YouTube growth suite and Manifest V3 Chrome Extension built for AI and tech education channels (long-form + Shorts).

## Architecture

- **Design System & 5-Second Action Rule:** Every card displays `Metric -> Verdict Badge -> 1-Click Fix`. Secondary actions live in a `⋯` popover menu. Body text is `15px+` on an `8px` grid with high-contrast dark/light mode (`light-dark()`).
- **Local Server Proxy (`server/index.mjs`):** Binds strictly to `127.0.0.1:4174` with strict CORS, Google OAuth 2.0 + PKCE (`S256`) + `state` verification, and AES-256-GCM encrypted token storage.
- **Provider & Adapter Layer (`src/providers/index.js`):**
  - `YouTubeProvider`: Own analytics, comments, and video search via YouTube Data API v3 & YouTube Analytics API.
  - `LLMProvider`: Server-side LLM calls (`YOULYX_LLM_API_KEY`) for Titles, AI Coach, Scripts, and Comment Replies.
  - `ImageProvider`: Server-side image generation (`YOULYX_IMAGE_API_KEY`) for Thumbnail creation and iteration.
  - `KeywordVolumeAdapter`, `OutlierAndTrendingAdapter`, `TikTokAndInstagramAdapter`: Default to clearly labelled **Demo Mode** until a live endpoint is configured in `.env`.
- **Response Caching & Quota Meter:** All provider responses are cached with live daily quota tracking in **Settings**.

## Quick Start

1. Copy `.env.example` to `.env` and add any live keys (optional — Demo Mode works out of the box).
2. Run both the API server (`127.0.0.1:4174`) and web app (`127.0.0.1:4173`):
   ```bash
   npm run dev
   ```
3. Load the unpacked Chrome Extension from `chrome-extension/` at `chrome://extensions`.
