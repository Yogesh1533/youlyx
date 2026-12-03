# Contributing to Youlyx

Thank you for helping build an open-source, local-first YouTube creator intelligence suite!

## Guiding Principles

1. **Local-First & Privacy-Preserving:** OAuth tokens, API keys, and channel analytics never leave the user's machine (unless sent to an LLM/YouTube API explicitly configured by the user).
2. **Calm 3–5 Second UX:** Every view follows `Metric -> Verdict -> 1-Click Action`. Keep 1 primary filled button per screen, avoid card walls, and use progressive disclosure.
3. **Zero Vendor Lock-In:** Support any OpenAI-compatible LLM (Ollama, LM Studio, OpenRouter, OpenAI, Gemini) and any YouTube niche, region, or category.
4. **Quota Discipline:** Respect the free 10,000-unit daily YouTube Data API limit via SQLite caching and explicit budget guards.

## Local Development

Requirements: **Node.js >= 22.5** (uses built-in `node:sqlite` and `node:test`).

```bash
npm install
cp .env.example .env
npm run dev
```

- Web UI (Vite): `http://127.0.0.1:4173`
- API Server: `http://127.0.0.1:4174` (proxied automatically via Vite)
- Production single-server build: `npm start` (serves `dist/` + `/api/*` on `127.0.0.1:4173`)

## Before Opening a Pull Request

1. Run the test suite and production build:
   ```bash
   npm test
   npm run build
   ```
2. Sanitize all dynamic HTML interpolations with `sanitizeText()` (`src/utils/sanitize.js`).
3. Never commit `.env`, `.tokens.enc`, `*.sqlite*`, API keys, personal channel IDs, or hardcoded extension tokens.
4. Keep PRs focused and include tests for new server routes, SQLite queries, or scoring heuristics.
