import { ScriptsAdapter } from '../providers/step10-adapters.js';
import { sanitizeText } from '../utils/sanitize.js';
import { icon } from '../components/icons.js';

export const scriptsState = {
  topic: 'Build an MCP Server in 10 Minutes',
  format: 'Long-form',
  seed: 0,
  draft: ScriptsAdapter.buildScript('Build an MCP Server in 10 Minutes', 'Long-form', 0)
};

export function renderScriptsView() {
  const d = scriptsState.draft;
  const kpiHtml = `
    <section class="yx-s10-kpi-grid" aria-label="Script metrics">
      <article class="yx-card yx-s10-kpi-card">
        <div class="yx-s10-card-top">
          <span class="yx-eyebrow">HOOK SCORE</span>
          <span class="yx-badge yx-badge-good">Strong</span>
        </div>
        <div class="yx-s10-kpi-val">${d.hookScore}/100</div>
        <div class="yx-s10-card-foot">
          <button type="button" class="yx-btn-ghost" data-action="scripts-copy-all">
            ${icon('copy', { size: 15 })}
            <span>Copy Script</span>
          </button>
        </div>
      </article>

      <article class="yx-card yx-s10-kpi-card">
        <div class="yx-s10-card-top">
          <span class="yx-eyebrow">EST. RUNTIME</span>
          <span class="yx-badge yx-badge-good">On Target</span>
        </div>
        <div class="yx-s10-kpi-val">${sanitizeText(d.runtime)}</div>
        <div class="yx-s10-card-foot">
          <button type="button" class="yx-btn-ghost" data-action="scripts-open-seo">
            <span>Open Video SEO</span>
          </button>
        </div>
      </article>

      <article class="yx-card yx-s10-kpi-card">
        <div class="yx-s10-card-top">
          <span class="yx-eyebrow">BEATS</span>
          <span class="yx-badge yx-badge-info">Balanced</span>
        </div>
        <div class="yx-s10-kpi-val">${d.beats.length} sections</div>
        <div class="yx-s10-card-foot">
          <button type="button" class="yx-btn-ghost" data-action="scripts-reset">
            ${icon('rotate-ccw', { size: 15 })}
            <span>Reset Draft</span>
          </button>
        </div>
      </article>
    </section>
  `;

  const controlsHtml = `
    <section class="yx-s10-toolbar" aria-label="Script generator controls">
      <div class="yx-s10-toolbar-group">
        <input
          id="yx-scripts-topic"
          type="text"
          class="yx-kw-input yx-s10-input"
          value="${sanitizeText(scriptsState.topic)}"
          placeholder="Video topic or hook angle..."
          aria-label="Video topic"
        />
        ${['Long-form', 'Shorts']
          .map(
            (fmt) => `
          <button
            type="button"
            class="yx-kw-chip ${scriptsState.format === fmt ? 'is-active' : ''}"
            data-action="scripts-set-format"
            data-payload="${fmt}"
          >
            ${fmt}
          </button>
        `
          )
          .join('')}
      </div>
      <button type="button" class="yx-btn-primary" data-action="scripts-generate">
        ${icon('sparkles', { size: 15 })}
        <span>Generate Script</span>
      </button>
    </section>
  `;

  const beatsHtml = `
    <section class="yx-s10-stack" aria-label="Editable script beats">
      ${d.beats
        .map(
          (beat) => `
        <article class="yx-card yx-s10-beat-row">
          <div class="yx-s10-card-top">
            <span class="yx-s10-title">${sanitizeText(beat.time)} · ${sanitizeText(beat.label)}</span>
            <span class="yx-badge yx-badge-info">Beat</span>
          </div>
          <textarea
            class="yx-seo-textarea"
            rows="2"
            data-script-beat="${sanitizeText(beat.id)}"
            aria-label="${sanitizeText(beat.label)} script beat"
          >${sanitizeText(beat.text)}</textarea>
          <div class="yx-s10-card-foot">
            <button
              type="button"
              class="yx-btn-ghost"
              data-action="scripts-copy-beat"
              data-payload="${sanitizeText(beat.id)}"
            >
              ${icon('copy', { size: 15 })}
              <span>Copy Beat</span>
            </button>
          </div>
        </article>
      `
        )
        .join('')}
    </section>
  `;

  return `<div class="yx-s10-view">${kpiHtml}${controlsHtml}${beatsHtml}</div>`;
}

export async function handleScriptsAction(act, payload, ctx) {
  if (act === 'scripts-set-format') {
    scriptsState.format = payload === 'Shorts' ? 'Shorts' : 'Long-form';
    scriptsState.draft = ScriptsAdapter.buildScript(scriptsState.topic, scriptsState.format, scriptsState.seed);
    ctx.renderStage();
  } else if (act === 'scripts-generate') {
    scriptsState.seed += 1;
    scriptsState.draft = ScriptsAdapter.buildScript(scriptsState.topic, scriptsState.format, scriptsState.seed);
    ctx.renderStage();
    ctx.showToast('Script draft updated.');
  } else if (act === 'scripts-reset') {
    scriptsState.seed = 0;
    scriptsState.draft = ScriptsAdapter.buildScript(scriptsState.topic, scriptsState.format, 0);
    ctx.renderStage();
    ctx.showToast('Reset script draft.');
  } else if (act === 'scripts-copy-all') {
    await ctx.copyText(ScriptsAdapter.formatPlainText(scriptsState.draft), 'Copied');
  } else if (act === 'scripts-copy-beat') {
    const beat = scriptsState.draft.beats.find((b) => b.id === payload);
    if (beat) {
      await ctx.copyText(`[${beat.time}] ${beat.text}`, 'Copied');
    }
  } else if (act === 'scripts-open-seo') {
    ctx.openVideoSeoDraft(scriptsState.topic, ScriptsAdapter.formatPlainText(scriptsState.draft));
  }
}

export function wireScriptsInputs(container) {
  const topicEl = container.querySelector('#yx-scripts-topic');
  if (topicEl) {
    topicEl.addEventListener('input', () => {
      scriptsState.topic = topicEl.value;
    });
  }
  container.querySelectorAll('[data-script-beat]').forEach((el) => {
    el.addEventListener('input', () => {
      const beat = scriptsState.draft.beats.find((b) => b.id === el.dataset.scriptBeat);
      if (beat) beat.text = el.value;
    });
  });
}
