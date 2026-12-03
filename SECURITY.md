# Security Policy

## Security Architecture

Youlyx is designed as a **local-first, self-hosted** application:

- **Strict Loopback Binding:** Defaults to `127.0.0.1` so the API server is not exposed on the local network unless explicitly overridden (e.g., `YOULYX_HOST=0.0.0.0` inside Docker).
- **Encrypted Credentials at Rest:** Google OAuth tokens (`server/.tokens.enc`, mode `0600`) and runtime LLM API keys (SQLite `server_config`) are encrypted with **AES-256-GCM**.
- **OAuth 2.0 PKCE (`S256`) + `state` Validation:** Prevents authorization code interception and CSRF on `/auth/callback`.
- **Static Serving Hardening:** Production mode serves only `dist/` with a strict Content Security Policy and blocks dotfiles, `/server`, `/src`, `/scripts`, `/tests`, and path traversal (`404`).
- **Extension Isolation:** `/api/ext` enforces `chrome-extension://` CORS checks and timing-safe validation of a per-install pairing token stored locally in `chrome.storage.local`.

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities. Instead, report privately via GitHub Security Advisories (or contact the repository maintainer directly) with:

- A clear description of the vulnerability and reproduction steps
- Potential impact (e.g., token leak, XSS, origin bypass, path traversal)
- Any suggested fix or patch

We aim to acknowledge reports within 72 hours and ship a fix promptly.
