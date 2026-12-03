// Multi-Turn Channel-Grounded AI Coach View (persistent SQLite threads per channel)

import { EmptyState, VerdictBadge } from '../components/ui.js';
import { ProviderState } from '../providers/index.js';
import { sanitizeText } from '../utils/sanitize.js';

export const CoachViewState = {
  messages: [],
  loaded: false,
  loading: false,
  sending: false,
  error: ''
};

const QUICK_PROMPTS = [
  'Audit my latest upload and suggest one high-leverage packaging fix.',
  'Use my top niche outlier to propose a title, thumbnail concept, and 15-second hook.',
  'Turn my top unanswered viewer comments into 3 high-retention video ideas.',
  'Review my channel median views, CTR, and retention to plan my next 2 uploads.'
];

export function renderAiCoachView() {
  const ch = ProviderState.selectedChannel;
  const llm = ProviderState.providers?.llm || {};

  if (!llm.configured) {
    return `
      <div class="yx-view-stack">
        <header class="yx-page-header">
          <div>
            <h1 class="yx-page-title">AI Coach</h1>
            <p class="yx-page-sub">Multi-turn strategist grounded in your real channel analytics, outliers, and comments.</p>
          </div>
        </header>
        ${EmptyState({
          line: 'Configure a local or cloud LLM in Settings to unlock AI Coach.',
          providerNote: 'Works with Ollama, LM Studio, OpenAI, OpenRouter, or Gemini — zero AI credit paywalls.',
          actionLabel: 'Open Settings',
          actionId: 'go-settings'
        })}
      </div>
    `;
  }

  const messagesHtml =
    CoachViewState.messages.length === 0
      ? `
        <div class="yx-card" style="padding:20px">
          <div class="yx-card-top">
            <span class="yx-eyebrow">CHANNEL-GROUNDED PROMPTS</span>
            ${VerdictBadge({ status: 'good', text: llm.model || 'LLM Ready' })}
          </div>
          <p class="yx-page-sub" style="margin:8px 0 14px">
            Every reply is automatically grounded in ${sanitizeText(ch ? `${ch.title} (${ch.handle})` : 'your workspace')} stats, Studio Sync CTR, top outliers, and mined comment questions.
          </p>
          <div class="yx-grid-2" style="gap:10px">
            ${QUICK_PROMPTS.map(
              (prompt) => `
              <button
                type="button"
                class="yx-btn-ghost"
                style="text-align:left;white-space:normal;height:auto;padding:12px"
                data-action="coach-quick-prompt"
                data-payload="${sanitizeText(prompt)}"
                ${CoachViewState.sending ? 'disabled' : ''}
              >
                ${sanitizeText(prompt)}
              </button>
            `
            ).join('')}
          </div>
        </div>
      `
      : `
        <div class="yx-view-stack" style="gap:12px" aria-live="polite">
          ${CoachViewState.messages
            .map((m) => {
              const isAssistant = m.role === 'assistant';
              return `
                <article
                  class="yx-card"
                  style="padding:16px;border-color:${isAssistant ? 'var(--yx-accent)' : 'var(--yx-border)'};background:${isAssistant ? 'var(--yx-surface)' : 'var(--yx-elevated)'}"
                >
                  <div class="yx-card-top" style="margin-bottom:8px">
                    <span class="yx-eyebrow">${isAssistant ? 'YOULYX AI COACH' : 'YOU'}</span>
                    ${isAssistant && m.model ? VerdictBadge({ status: 'good', text: m.model }) : ''}
                  </div>
                  <div style="white-space:pre-wrap;line-height:1.55">${sanitizeText(m.content)}</div>
                </article>
              `;
            })
            .join('')}
        </div>
      `;

  return `
    <div class="yx-view-stack">
      <header class="yx-page-header">
        <div>
          <h1 class="yx-page-title">AI Coach</h1>
          <p class="yx-page-sub">
            Persistent multi-turn coaching grounded in ${sanitizeText(ch ? ch.handle : 'your channel')} analytics, outliers, and viewer questions.
          </p>
        </div>
        <div class="yx-header-meta">
          ${
            CoachViewState.messages.length > 0
              ? `<button type="button" class="yx-btn-ghost" data-action="coach-clear">Clear Thread</button>`
              : ''
          }
        </div>
      </header>

      ${messagesHtml}

      ${
        CoachViewState.error
          ? `<p class="yx-field-error" role="alert">${sanitizeText(CoachViewState.error)}</p>`
          : ''
      }

      <form id="yx-coach-form" class="yx-card" style="padding:16px">
        <label for="yx-coach-input" class="yx-eyebrow">ASK YOUR CHANNEL STRATEGIST</label>
        <textarea
          id="yx-coach-input"
          class="yx-textarea"
          rows="3"
          placeholder="Ask about packaging, retention drop-offs, next video topics, or competitor outliers..."
          ${CoachViewState.sending ? 'disabled' : ''}
        ></textarea>
        <div class="yx-row-actions" style="margin-top:10px;justify-content:space-between;align-items:center">
          <span class="yx-text-muted">Thread saved locally in SQLite · ${sanitizeText(llm.model || '')}</span>
          <button type="submit" class="yx-btn-primary" ${CoachViewState.sending ? 'disabled' : ''}>
            ${CoachViewState.sending ? 'Thinking...' : 'Ask Coach'}
          </button>
        </div>
      </form>
    </div>
  `;
}
