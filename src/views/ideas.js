import { Card, EmptyState, Skeleton, VideoThumbnail } from '../components/ui.js';
import { ProviderState } from '../providers/index.js';
import { DailyIdeasAdapter } from '../providers/live-adapters.js';
import { sanitizeText } from '../utils/sanitize.js';

export function renderDailyIdeasView() {
  const llmConfigured = Boolean(ProviderState.providers?.llm?.configured);
  const ch = ProviderState.selectedChannel;
  const formatProfile = ch?.formatProfile || 'longform';
  const ideas = DailyIdeasAdapter.getIdeas();

  if (!llmConfigured) {
    return `
      <div class="yx-view-stack">
        <header class="yx-page-header">
          <div>
            <h1 class="yx-page-title">Daily Ideas</h1>
            <p class="yx-page-sub">Video concepts tailored to this channel's outliers and trending feed.</p>
          </div>
        </header>
        ${EmptyState({
          line: 'Configure LLMProvider in .env to generate daily ideas.',
          providerNote: 'Requires YOULYX_LLM_API_KEY and YOULYX_LLM_MODEL.',
          actionLabel: 'Open Settings',
          actionId: 'go-settings'
        })}
      </div>
    `;
  }

  return `
    <div class="yx-view-stack">
      <header class="yx-page-header">
        <div>
          <h1 class="yx-page-title">Daily Ideas</h1>
          <p class="yx-page-sub">
            ${
              formatProfile === 'shorts'
                ? 'Stickman story premises (hook, 3-beat outline, punchline) from your outliers and trending.'
                : 'AI/tech concepts generated from this channel’s top outliers, trending, and stats.'
            }
          </p>
        </div>
        <div class="yx-header-meta">
          <button
            type="button"
            class="yx-btn-primary"
            data-action="ideas-generate"
            ${DailyIdeasAdapter.loading ? 'disabled' : ''}
          >
            ${DailyIdeasAdapter.loading ? 'Generating...' : 'Generate Daily Ideas'}
          </button>
        </div>
      </header>

      ${
        DailyIdeasAdapter.error
          ? `<section class="yx-card"><p class="yx-field-error" role="alert">${sanitizeText(DailyIdeasAdapter.error)}</p></section>`
          : ''
      }

      ${
        DailyIdeasAdapter.loading
          ? Skeleton({ lines: 3, cards: 3 })
          : ideas.length === 0
            ? EmptyState({
                line: 'Click Generate Daily Ideas to synthesize 3 concepts from your live data.',
                providerNote: `Active profile: ${formatProfile === 'shorts' ? 'Shorts storytelling' : 'Long-form education'}.`,
                actionLabel: ''
              })
            : `<section aria-label="Daily Ideas Grid" class="yx-grid-3">
                ${ideas
                  .map((idea, idx) => {
                    const isShorts = (idea.formatProfile || formatProfile) === 'shorts';
                    const storyHtml = isShorts
                      ? `
                        <div class="yx-idea-story">
                          <div><strong>Hook:</strong> ${sanitizeText(idea.hookLine)}</div>
                          <ol class="yx-idea-beats">
                            ${(idea.beats || []).map((b) => `<li>${sanitizeText(b)}</li>`).join('')}
                          </ol>
                          <div><strong>Punchline:</strong> ${sanitizeText(idea.punchline)}</div>
                        </div>
                      `
                      : idea.reason
                        ? `<p class="yx-text-muted">${sanitizeText(idea.reason)}</p>`
                        : '';

                    const sourceHtml = idea.sourceVideoId
                      ? `
                        <div class="yx-idea-source">
                          ${VideoThumbnail({
                            videoId: idea.sourceVideoId,
                            thumbnailUrl: idea.sourceThumbnailUrl,
                            title: idea.sourceVideoTitle,
                            size: 'sm'
                          })}
                          <div class="yx-idea-source-meta">
                            <span class="yx-eyebrow">SOURCE VIDEO</span>
                            <a
                              href="${sanitizeText(idea.sourceVideoUrl || `https://www.youtube.com/watch?v=${idea.sourceVideoId}`)}"
                              target="_blank"
                              rel="noopener noreferrer"
                              class="yx-link-quiet"
                            >
                              ${sanitizeText(idea.sourceVideoTitle || idea.sourceVideoId)}
                            </a>
                          </div>
                        </div>
                      `
                      : '';

                    return Card({
                      id: `idea-card-${idea.id}`,
                      eyebrow: isShorts ? 'SHORTS STORY PREMISE' : 'LONG-FORM CONCEPT',
                      metric: `Idea #${idx + 1}`,
                      verdict: {
                        status: 'good',
                        text: isShorts ? '3-Beat Story' : 'Outlier Backed'
                      },
                      title: idea.title,
                      bodyHtml: `${storyHtml}${sourceHtml}`,
                      primaryAction: {
                        label: 'Send to Title Studio',
                        actionId: 'idea-to-title',
                        payload: idea.title,
                        variant: 'ghost'
                      }
                    });
                  })
                  .join('')}
              </section>`
      }
    </div>
  `;
}
