import { STEP10_VIDEOS, AbTestsAdapter } from '../providers/step10-adapters.js';
import { sanitizeText } from '../utils/sanitize.js';
import { icon } from '../components/icons.js';

export const abTestsState = {
  filter: 'All',
  newOpen: false,
  draftVideoId: 'vid-mcp-guide',
  draftType: 'Title',
  draftA: 'MCP Server Guide',
  draftB: 'Build an MCP Server in 10 Minutes',
  tests: AbTestsAdapter.getInitialTests()
};

function verdictBadgeClass(verdict) {
  if (verdict === 'Winner') return 'yx-badge-good';
  if (verdict === 'Leading') return 'yx-badge-fix';
  return 'yx-badge-info';
}

export function renderAbTestsView() {
  const all = abTestsState.tests;
  const runningCount = all.filter((t) => t.status === 'Running').length;
  const winnersCount = all.filter((t) => t.verdict === 'Winner').length;
  const avgConf = Math.round(
    all.reduce((sum, t) => sum + Number(t.confidence || 0), 0) / Math.max(1, all.length)
  );

  const filtered = all.filter((t) => {
    if (abTestsState.filter === 'Running') return t.status === 'Running';
    if (abTestsState.filter === 'Completed') return t.status === 'Completed';
    if (abTestsState.filter === 'Winners') return t.verdict === 'Winner';
    return true;
  });

  const kpiHtml = `
    <section class="yx-s10-kpi-grid" aria-label="A/B test metrics">
      <article class="yx-card yx-s10-kpi-card">
        <div class="yx-s10-card-top">
          <span class="yx-eyebrow">AVG CTR LIFT</span>
          <span class="yx-badge yx-badge-good">${winnersCount} winners</span>
        </div>
        <div class="yx-s10-kpi-val">+1.7%</div>
        <div class="yx-s10-card-foot">
          <button type="button" class="yx-btn-ghost" data-action="ab-set-filter" data-payload="${abTestsState.filter === 'Winners' ? 'All' : 'Winners'}">
            <span>${abTestsState.filter === 'Winners' ? 'Show All' : 'Filter Winners'}</span>
          </button>
        </div>
      </article>

      <article class="yx-card yx-s10-kpi-card">
        <div class="yx-s10-card-top">
          <span class="yx-eyebrow">ACTIVE TESTS</span>
          <span class="yx-badge ${runningCount > 0 ? 'yx-badge-fix' : 'yx-badge-good'}">${runningCount > 0 ? 'Collecting' : 'Idle'}</span>
        </div>
        <div class="yx-s10-kpi-val">${runningCount} running</div>
        <div class="yx-s10-card-foot">
          <button type="button" class="yx-btn-ghost" data-action="ab-set-filter" data-payload="${abTestsState.filter === 'Running' ? 'All' : 'Running'}">
            <span>${abTestsState.filter === 'Running' ? 'Show All' : 'Filter Running'}</span>
          </button>
        </div>
      </article>

      <article class="yx-card yx-s10-kpi-card">
        <div class="yx-s10-card-top">
          <span class="yx-eyebrow">AVG CONFIDENCE</span>
          <span class="yx-badge yx-badge-info">High Signal</span>
        </div>
        <div class="yx-s10-kpi-val">${avgConf}%</div>
        <div class="yx-s10-card-foot">
          <button type="button" class="yx-btn-ghost" data-action="ab-set-filter" data-payload="All">
            <span>Show All</span>
          </button>
        </div>
      </article>
    </section>
  `;

  const controlsHtml = `
    <section class="yx-s10-toolbar" aria-label="A/B test controls">
      <div class="yx-s10-toolbar-group">
        ${['All', 'Running', 'Completed', 'Winners']
          .map(
            (f) => `
          <button
            type="button"
            class="yx-kw-chip ${abTestsState.filter === f ? 'is-active' : ''}"
            data-action="ab-set-filter"
            data-payload="${f}"
          >
            ${f}
          </button>
        `
          )
          .join('')}
      </div>
      ${
        abTestsState.newOpen
          ? `<button type="button" class="yx-btn-ghost" data-action="ab-toggle-new">Cancel</button>`
          : `<button type="button" class="yx-btn-primary" data-action="ab-toggle-new">
              ${icon('plus', { size: 15 })}
              <span>New A/B Test</span>
            </button>`
      }
    </section>
  `;

  const newFormHtml = abTestsState.newOpen
    ? `
    <section class="yx-card yx-s10-inline-form" aria-label="Create A/B test">
      <div class="yx-s10-grid-2">
        <select id="yx-ab-video" class="yx-an-select" aria-label="Target video">
          ${STEP10_VIDEOS.map(
            (v) => `<option value="${sanitizeText(v.id)}" ${abTestsState.draftVideoId === v.id ? 'selected' : ''}>${sanitizeText(v.title)}</option>`
          ).join('')}
        </select>
        <select id="yx-ab-type" class="yx-an-select" aria-label="Test type">
          ${['Title', 'Thumbnail', 'Title + Thumb']
            .map((tp) => `<option value="${tp}" ${abTestsState.draftType === tp ? 'selected' : ''}>${tp}</option>`)
            .join('')}
        </select>
      </div>
      <div class="yx-s10-grid-2">
        <input id="yx-ab-var-a" type="text" class="yx-kw-input" value="${sanitizeText(abTestsState.draftA)}" placeholder="Variant A label" aria-label="Variant A" />
        <input id="yx-ab-var-b" type="text" class="yx-kw-input" value="${sanitizeText(abTestsState.draftB)}" placeholder="Variant B label" aria-label="Variant B" />
      </div>
      <div class="yx-s10-card-foot">
        <span class="yx-s10-meta">Runs simulated split inside Demo Mode.</span>
        <button type="button" class="yx-btn-primary" data-action="ab-launch">
          ${icon('flask-conical', { size: 15 })}
          <span>Launch Test (Demo)</span>
        </button>
      </div>
    </section>
  `
    : '';

  const gridHtml = `
    <section class="yx-s10-grid-2" aria-label="A/B test experiments">
      ${filtered
        .map((t) => {
          const maxCtr = Math.max(8, t.variantA.ctr, t.variantB.ctr);
          const wA = Math.round((t.variantA.ctr / maxCtr) * 100);
          const wB = Math.round((t.variantB.ctr / maxCtr) * 100);
          return `
        <article class="yx-card yx-s10-card">
          <div class="yx-s10-card-top">
            <span class="yx-eyebrow">${sanitizeText(t.lift)} · ${t.confidence}% CONF</span>
            <span class="yx-badge ${verdictBadgeClass(t.verdict)}">${sanitizeText(t.verdict)}</span>
          </div>
          <h3 class="yx-s10-title">${sanitizeText(t.videoTitle)}</h3>
          <p class="yx-s10-meta">${sanitizeText(t.type)} · ${sanitizeText(t.status)}</p>
          <div class="yx-s10-meter-pair">
            <div class="yx-s10-meter-row">
              <div class="yx-s10-meter-head">
                <span>${sanitizeText(t.variantA.label)}</span>
                <strong>${t.variantA.ctr.toFixed(1)}%</strong>
              </div>
              <div class="yx-s10-meter-track">
                <div class="yx-s10-meter-fill" style="width:${wA}%"></div>
              </div>
            </div>
            <div class="yx-s10-meter-row">
              <div class="yx-s10-meter-head">
                <span>${sanitizeText(t.variantB.label)}</span>
                <strong>${t.variantB.ctr.toFixed(1)}%</strong>
              </div>
              <div class="yx-s10-meter-track">
                <div class="yx-s10-meter-fill is-winner" style="width:${wB}%"></div>
              </div>
            </div>
          </div>
          <div class="yx-s10-card-foot">
            ${
              t.applied
                ? `<button type="button" class="yx-btn-ghost" data-action="ab-open-seo" data-payload="${sanitizeText(t.videoId)}">
                    <span>Open Video SEO</span>
                  </button>`
                : `<button type="button" class="yx-btn-ghost" data-action="ab-apply" data-payload="${sanitizeText(t.id)}">
                    ${icon('check', { size: 15 })}
                    <span>Apply Winner (Demo)</span>
                  </button>`
            }
          </div>
        </article>
      `;
        })
        .join('')}
    </section>
  `;

  return `<div class="yx-s10-view">${kpiHtml}${controlsHtml}${newFormHtml}${gridHtml}</div>`;
}

export async function handleAbTestsAction(act, payload, ctx) {
  if (act === 'ab-set-filter') {
    abTestsState.filter = payload || 'All';
    ctx.renderStage();
  } else if (act === 'ab-toggle-new') {
    abTestsState.newOpen = !abTestsState.newOpen;
    ctx.renderStage();
  } else if (act === 'ab-launch') {
    const vid = STEP10_VIDEOS.find((v) => v.id === abTestsState.draftVideoId) || STEP10_VIDEOS[0];
    const labelA = abTestsState.draftA.trim() || 'Variant A';
    const labelB = abTestsState.draftB.trim() || 'Variant B';
    abTestsState.tests.unshift({
      id: `ab-${abTestsState.tests.length + 1}`,
      videoId: vid.id,
      videoTitle: vid.title,
      type: abTestsState.draftType,
      status: 'Running',
      confidence: 68,
      lift: '+1.2% CTR',
      verdict: 'Leading',
      applied: false,
      variantA: { label: `A: ${labelA}`, ctr: 4.5 },
      variantB: { label: `B: ${labelB}`, ctr: 5.7 }
    });
    abTestsState.newOpen = false;
    abTestsState.filter = 'All';
    ctx.renderStage();
    ctx.showToast('Launched test in Demo Mode.');
  } else if (act === 'ab-apply') {
    const test = abTestsState.tests.find((t) => t.id === payload);
    if (test) {
      test.applied = true;
      test.status = 'Completed';
      test.verdict = 'Winner';
      test.confidence = Math.max(92, test.confidence);
      ctx.renderStage();
      ctx.showToast('Winner applied in Demo Mode.');
    }
  } else if (act === 'ab-open-seo') {
    ctx.openVideoSeoById(payload);
  }
}

export function wireAbTestsInputs(container) {
  const vEl = container.querySelector('#yx-ab-video');
  if (vEl) vEl.addEventListener('change', (e) => { abTestsState.draftVideoId = e.target.value; });
  const tEl = container.querySelector('#yx-ab-type');
  if (tEl) tEl.addEventListener('change', (e) => { abTestsState.draftType = e.target.value; });
  const aEl = container.querySelector('#yx-ab-var-a');
  if (aEl) aEl.addEventListener('input', () => { abTestsState.draftA = aEl.value; });
  const bEl = container.querySelector('#yx-ab-var-b');
  if (bEl) bEl.addEventListener('input', () => { abTestsState.draftB = bEl.value; });
}
