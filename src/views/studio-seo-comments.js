import {
  Card,
  DataTable,
  EmptyState,
  ScoreMeter,
  Skeleton,
  VerdictBadge,
  VideoThumbnail
} from '../components/ui.js';
import { ProviderState, fetchProviderStatus } from '../providers/index.js';
import { AnalyticsAdapter, safeLocale } from '../providers/live-adapters.js';
import { renderVideoInspectPanel } from './analytics.js';
import { sanitizeText } from '../utils/sanitize.js';

function formatDisplayDate(raw) {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  }).format(d);
}

export const VideoSeoAdapter = {
  selectedVideoId: '',
  liveSynced: false,
  loading: false,
  videos: [],

  async syncLiveVideos({ force = false } = {}) {
    if (this.liveSynced && !force && this.videos.length > 0) return this.videos;
    this.loading = true;
    try {
      const res = await fetch('/api/youtube/videos');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (Array.isArray(data.videos) && data.videos.length > 0) {
        this.videos = data.videos.map((v) => ({
          ...v,
          tags: Array.isArray(v.tags) ? v.tags : [],
          thumbnailUrl: v.thumbnailUrl || `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`
        }));
        if (!this.videos.some((v) => v.id === this.selectedVideoId)) {
          this.selectedVideoId = this.videos[0].id;
        }
        this.liveSynced = true;
      } else {
        this.videos = [];
      }
    } catch {
      // Keep current videos list
    } finally {
      this.loading = false;
    }
    return this.videos;
  },

  getCurrentVideo() {
    return this.videos.find((v) => v.id === this.selectedVideoId) || this.videos[0] || null;
  },

  selectVideo(videoId) {
    if (this.videos.some((v) => v.id === videoId)) {
      this.selectedVideoId = videoId;
    }
  },

  updateCurrent({ title, description, targetKeyword, tags }) {
    const v = this.getCurrentVideo();
    if (!v) return;
    if (typeof title === 'string') v.title = title;
    if (typeof description === 'string') v.description = description;
    if (typeof targetKeyword === 'string') v.targetKeyword = targetKeyword;
    if (Array.isArray(tags)) v.tags = tags;
  },

  addTag(tag) {
    const clean = String(tag || '').trim().toLowerCase();
    const v = this.getCurrentVideo();
    if (!clean || !v) return false;
    if (!v.tags.includes(clean)) {
      v.tags.push(clean);
      return true;
    }
    return false;
  },

  removeTag(tag) {
    const v = this.getCurrentVideo();
    if (!v) return;
    v.tags = v.tags.filter((t) => t !== tag);
  },

  evaluateChecklist(video = this.getCurrentVideo()) {
    if (!video) {
      return { score: 0, checks: [] };
    }
    const kw = String(video.targetKeyword || '').trim().toLowerCase();
    const titleLower = String(video.title || '').toLowerCase();
    const desc = String(video.description || '');
    const descFirst200 = desc.slice(0, 200).toLowerCase();
    const tagsLower = (video.tags || []).map((t) => t.toLowerCase());

    const kwTokens = kw.split(/\s+/).filter((w) => w.length > 2);
    const hasKwInTitle =
      kwTokens.length > 0 && kwTokens.filter((w) => titleLower.includes(w)).length >= Math.min(2, kwTokens.length);
    const titleLen = String(video.title || '').trim().length;
    const goodTitleLen = titleLen >= 28 && titleLen <= 68;
    const hasKwInFirst2Lines =
      kwTokens.length > 0 && kwTokens.filter((w) => descFirst200.includes(w)).length >= Math.min(2, kwTokens.length);
    const hasTimestamps = /00:00/.test(desc) && /\d{2}:\d{2}/.test(desc);
    const hasEnoughTags = tagsLower.length >= 4;

    const checks = [
      {
        id: 'chk-kw-title',
        label: `Target keyword "${video.targetKeyword || 'keyword'}" in title`,
        passed: hasKwInTitle,
        points: 25
      },
      {
        id: 'chk-title-len',
        label: `Title length between 28–68 chars (currently ${titleLen})`,
        passed: goodTitleLen,
        points: 20
      },
      {
        id: 'chk-desc-hook',
        label: 'Target keyword in first 2 lines of description',
        passed: hasKwInFirst2Lines,
        points: 20
      },
      {
        id: 'chk-chapters',
        label: 'Timestamped chapters starting at 00:00',
        passed: hasTimestamps,
        points: 20
      },
      {
        id: 'chk-tags',
        label: `At least 4 topic tags (${tagsLower.length} tags)`,
        passed: hasEnoughTags,
        points: 15
      }
    ];

    const score = checks.reduce((sum, c) => sum + (c.passed ? c.points : 0), 0);
    return { score, checks };
  },

  autoOptimizeCurrent() {
    const v = this.getCurrentVideo();
    if (!v) return null;
    const kw = String(v.targetKeyword || 'youtube tutorial').trim();
    const desc = String(v.description || '');
    if (!desc.toLowerCase().slice(0, 180).includes(kw.toLowerCase())) {
      v.description = `${v.title} — practical ${kw} walkthrough.\n\n${desc}`.trim();
    }
    if (!/00:00/.test(v.description)) {
      v.description = `${v.description}\n\n00:00 Introduction\n01:30 Core Walkthrough\n04:00 Final Result`.trim();
    }
    const defaultTags = [kw.toLowerCase(), 'ai workflow', 'creator tools', 'tutorial'];
    for (const t of defaultTags) {
      if (!v.tags.includes(t)) v.tags.push(t);
    }
    return v;
  }
};

export function renderVideoSeoView() {
  if (VideoSeoAdapter.loading && VideoSeoAdapter.videos.length === 0) {
    return Skeleton({ lines: 5, cards: 3 });
  }

  const videos = VideoSeoAdapter.videos;
  const video = VideoSeoAdapter.getCurrentVideo();

  if (!video || videos.length === 0) {
    return `
      <div class="yx-view-stack">
        <header class="yx-page-header">
          <div>
            <h1 class="yx-page-title">Video SEO</h1>
            <p class="yx-page-sub">Live metadata and analytics inspection for your channel uploads.</p>
          </div>
        </header>
        ${EmptyState({
          line: 'Connect a YouTube channel in Settings.',
          actionLabel: 'Open Settings',
          actionId: 'go-settings'
        })}
      </div>
    `;
  }

  const { score, checks } = VideoSeoAdapter.evaluateChecklist(video);

  const checklistHtml = checks
    .map(
      (c) => `
      <li class="yx-seo-check-row ${c.passed ? 'is-passed' : 'is-missing'}">
        <span>${sanitizeText(c.label)}</span>
        ${VerdictBadge({
          status: c.passed ? 'good' : 'fix',
          text: c.passed ? `+${c.points} pts` : `Missing (+${c.points})`
        })}
      </li>
    `
    )
    .join('');

  const tagsHtml = (video.tags || [])
    .map(
      (t) => `
      <span class="yx-tag-pill">
        #${sanitizeText(t)}
        <button
          type="button"
          class="yx-tag-remove"
          data-action="seo-remove-tag"
          data-payload="${sanitizeText(t)}"
          aria-label="Remove tag ${sanitizeText(t)}"
        >×</button>
      </span>
    `
    )
    .join('');

  const videoListRowsHtml = videos
    .map(
      (v) => `
      <tr>
        <td>
          <div class="yx-video-cell">
            ${VideoThumbnail({
              videoId: v.id,
              thumbnailUrl: v.thumbnailUrl,
              title: v.title,
              duration: v.duration,
              size: 'sm'
            })}
            <div class="yx-video-cell-text">
              <strong>${sanitizeText(v.title)}</strong>
              <span class="yx-text-muted">${sanitizeText(formatDisplayDate(v.publishedAtIso || v.publishedAt))}</span>
            </div>
          </div>
        </td>
        <td>${sanitizeText(safeLocale(v.views))}</td>
        <td>
          <button
            type="button"
            class="yx-btn-ghost yx-btn-sm"
            data-action="seo-select-video-btn"
            data-payload="${sanitizeText(v.id)}"
          >
            ${v.id === video.id ? 'Inspecting' : 'Inspect'}
          </button>
        </td>
      </tr>
    `
    )
    .join('');

  const inspected =
    AnalyticsAdapter.inspectedVideo?.videoId === video.id ? AnalyticsAdapter.inspectedVideo : null;

  return `
    <div class="yx-view-stack">
      <header class="yx-page-header">
        <div>
          <h1 class="yx-page-title">Video SEO &amp; Inspect</h1>
          <p class="yx-page-sub">Audit metadata, retention curve, and traffic sources per video.</p>
        </div>
      </header>

      <section aria-label="Channel Video SEO List">
        ${DataTable({
          caption: 'Channel Uploads for SEO Inspection',
          columns: ['Video', 'Views', 'Action'],
          rowsHtml: videoListRowsHtml
        })}
      </section>

      ${renderVideoInspectPanel(inspected, video)}

      <section class="yx-grid-2" aria-label="SEO Score and Metadata Editor">
        <div class="yx-card yx-seo-editor-card">
          <div class="yx-card-top">
            <span class="yx-eyebrow">SELECTED VIDEO</span>
            ${VerdictBadge({
              status: score >= 85 ? 'good' : score >= 65 ? 'fix' : 'problem',
              text: `${score}/100 SEO Score`
            })}
          </div>
          ${VideoThumbnail({
            videoId: video.id,
            thumbnailUrl: video.thumbnailUrl,
            title: video.title,
            duration: video.duration,
            size: 'md'
          })}
          <form id="yx-seo-form" class="yx-stack-form">
            <div class="yx-field-group">
              <label for="yx-seo-keyword" class="yx-eyebrow">TARGET KEYWORD</label>
              <input
                type="text"
                id="yx-seo-keyword"
                class="yx-kw-input"
                value="${sanitizeText(video.targetKeyword || '')}"
              />
            </div>

            <div class="yx-field-group">
              <label for="yx-seo-title" class="yx-eyebrow">VIDEO TITLE (${video.title.length}/70 CHARS)</label>
              <input
                type="text"
                id="yx-seo-title"
                class="yx-kw-input"
                value="${sanitizeText(video.title)}"
              />
            </div>

            <div class="yx-field-group">
              <label for="yx-seo-desc" class="yx-eyebrow">DESCRIPTION &amp; CHAPTERS</label>
              <textarea
                id="yx-seo-desc"
                class="yx-textarea"
                rows="6"
              >${sanitizeText(video.description || '')}</textarea>
            </div>

            <div class="yx-row-actions">
              <button type="submit" class="yx-btn-primary">Update Score</button>
              <button
                type="button"
                class="yx-btn-ghost"
                data-action="seo-auto-optimize"
              >
                Auto-Fix Missing Checks
              </button>
              <button
                type="button"
                class="yx-btn-ghost"
                data-action="seo-push-live"
                data-payload="${sanitizeText(video.id)}"
                title="Requires opt-in Write Mode in Settings; saves before-state to Change History for 1-click rollback"
              >
                ${ProviderState.settingsConfig?.writeMode?.enabled ? 'Push Live to YouTube' : 'Push Live (Enable in Settings)'}
              </button>
            </div>
          </form>
        </div>

        <div class="yx-card">
          ${ScoreMeter({
            score,
            label: 'Video SEO Score',
            delta: `${checks.filter((c) => c.passed).length}/${checks.length} Passed`
          })}

          <ul class="yx-clean-list" style="margin-top:var(--yx-space-3)">
            ${checklistHtml}
          </ul>

          <div class="yx-field-group" style="margin-top:var(--yx-space-3)">
            <span class="yx-eyebrow">TOPIC TAGS (${(video.tags || []).length})</span>
            <div class="yx-tag-cloud">${tagsHtml || '<span class="yx-text-muted">No tags yet</span>'}</div>
            <div class="yx-kw-search-row" style="margin-top:var(--yx-space-2)">
              <input
                type="text"
                id="yx-seo-tag-input"
                class="yx-kw-input"
                placeholder="Add topic tag..."
              />
              <button type="button" class="yx-btn-ghost" data-action="seo-add-tag">Add Tag</button>
            </div>
          </div>
        </div>
      </section>
    </div>
  `;
}

/**
 * 11. COMMENTS (Keeps 403 message; sentiment badge per video; LLM question mining; draft replies only)
 */
export const CommentsInboxAdapter = {
  filterTab: 'all',
  videoFilter: 'all',
  loading: false,
  miningLoading: false,
  miningError: '',
  loaded: false,
  data: null,
  error: null,

  async fetchComments({ force = false } = {}) {
    if (this.loaded && !force && this.data) return this.data;
    this.loading = true;
    try {
      const res = await fetch('/api/youtube/comments');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      this.data = json;
      this.error = json.error || null;
      this.loaded = true;
      if (this.error) {
        console.info(
          `[YouTube API] ${this.error.endpoint || 'commentThreads.list'} HTTP ${this.error.status || 403}: reason=${this.error.reason || 'insufficientPermissions'} (${this.error.detailReason || 'ACCESS_TOKEN_SCOPE_INSUFFICIENT'}) — ${this.error.message || ''}`
        );
      }
      await fetchProviderStatus();
      return json;
    } catch (err) {
      this.error = {
        status: 500,
        endpoint: 'youtube.commentThreads.list',
        reason: 'networkError',
        message: String(err?.message || 'Unable to load comments.'),
        missingScope: false
      };
      this.data = { mode: 'Live', comments: [], videos: [], error: this.error };
      this.loaded = true;
      return this.data;
    } finally {
      this.loading = false;
    }
  },

  async mineQuestions() {
    const comments = this.data?.comments || [];
    if (comments.length === 0) return [];
    this.miningLoading = true;
    this.miningError = '';
    try {
      const res = await fetch('/api/youtube/comments/questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ comments })
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        this.miningError = json.error || 'Question mining failed.';
        return [];
      }
      if (this.data) {
        this.data.minedQuestions = Array.isArray(json.questions) ? json.questions : [];
      }
      await fetchProviderStatus();
      return this.data?.minedQuestions || [];
    } catch {
      this.miningError = 'Could not reach server for question mining.';
      return [];
    } finally {
      this.miningLoading = false;
    }
  },

  async saveDraftReply(commentId, draftText) {
    try {
      await fetch('/api/youtube/comments/draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ commentId, draftText })
      });
      const target = (this.data?.comments || []).find((c) => c.id === commentId);
      if (target) target.draftReply = draftText;
      return true;
    } catch {
      return false;
    }
  },

  getFilteredComments() {
    const list = this.data?.comments || [];
    return list.filter((c) => {
      if (this.videoFilter !== 'all' && c.videoId !== this.videoFilter) return false;
      if (this.filterTab === 'unanswered' && c.answered) return false;
      if (this.filterTab === 'questions' && !c.isQuestion) return false;
      return true;
    });
  }
};

export function renderCommentsView() {
  if (CommentsInboxAdapter.loading && !CommentsInboxAdapter.data) {
    return Skeleton({ lines: 4, cards: 3 });
  }

  const videoCounts = Array.isArray(CommentsInboxAdapter.data?.videoCommentCounts)
    ? CommentsInboxAdapter.data.videoCommentCounts
    : [];
  const totalComments =
    typeof CommentsInboxAdapter.data?.totalComments === 'number'
      ? CommentsInboxAdapter.data.totalComments
      : videoCounts.reduce((sum, v) => sum + (Number(v.commentCount) || 0), 0);

  const countsTableHtml =
    videoCounts.length > 0
      ? `
        <section aria-label="Comments and Sentiment by Video">
          <div class="yx-section-head">
            <h2 class="yx-section-title">Channel Comment Count &amp; Sentiment</h2>
            <span class="yx-text-muted">${sanitizeText(safeLocale(totalComments, '0'))} total comments across ${videoCounts.length} live videos</span>
          </div>
          ${DataTable({
            caption: 'Live Comment Count and Sentiment by Video',
            columns: ['Video', 'Comments', 'Sentiment'],
            rowsHtml: videoCounts
              .map(
                (v) => `
                <tr>
                  <td>
                    <div class="yx-video-cell">
                      ${VideoThumbnail({
                        videoId: v.id,
                        thumbnailUrl: v.thumbnailUrl,
                        title: v.title,
                        duration: v.duration,
                        size: 'sm'
                      })}
                      <div class="yx-video-cell-text">
                        <strong>${sanitizeText(v.title)}</strong>
                      </div>
                    </div>
                  </td>
                  <td><strong>${sanitizeText(safeLocale(v.commentCount, '0'))}</strong></td>
                  <td>${VerdictBadge({ status: v.sentimentStatus || 'fix', text: v.sentimentLabel || 'Neutral' })}</td>
                </tr>
              `
              )
              .join('')
          })}
        </section>
      `
      : '';

  const err = CommentsInboxAdapter.error || CommentsInboxAdapter.data?.error;
  if (err) {
    const status = Number(err.status || 403);
    const reason = err.reason || 'insufficientPermissions';
    const detailReason = err.detailReason ? ` (${err.detailReason})` : '';
    const message = err.message || 'Request had insufficient authentication scopes.';
    const showReconnect = Boolean(err.missingScope || status === 403 || status === 401);

    return `
      <div class="yx-view-stack">
        <header class="yx-page-header">
          <div>
            <h1 class="yx-page-title">Comments</h1>
            <p class="yx-page-sub">Live viewer comments via YouTube Data API commentThreads.list (draft replies only).</p>
          </div>
          <div class="yx-header-meta">
            <div class="yx-stat-chip">
              <span class="yx-eyebrow">TOTAL COMMENTS</span>
              <strong>${sanitizeText(safeLocale(totalComments, '0'))}</strong>
            </div>
          </div>
        </header>

        <section class="yx-card" role="status" aria-label="YouTube API Error">
          <div class="yx-card-top">
            <span class="yx-eyebrow">GOOGLE API ERROR · HTTP ${status} · COMMENTTHREADS.LIST</span>
            ${VerdictBadge({ status: 'problem', text: `${reason}${detailReason}` })}
          </div>
          <h2 class="yx-section-title">${sanitizeText(message)}</h2>
          <p class="yx-page-sub">
            Google returned reason <code>${sanitizeText(reason)}</code> on <code>commentThreads.list</code>.
            Grant the <code>youtube.force-ssl</code> scope to read channel comment threads.
          </p>
          ${
            showReconnect
              ? `<div class="yx-card-footer">
                  <button
                    type="button"
                    class="yx-btn-primary"
                    data-action="connect-oauth"
                  >
                    Reconnect
                  </button>
                </div>`
              : ''
          }
        </section>

        ${countsTableHtml}
      </div>
    `;
  }

  const comments = CommentsInboxAdapter.getFilteredComments();
  const minedQuestions = Array.isArray(CommentsInboxAdapter.data?.minedQuestions)
    ? CommentsInboxAdapter.data.minedQuestions
    : [];

  return `
    <div class="yx-view-stack">
      <header class="yx-page-header">
        <div>
          <h1 class="yx-page-title">Comments</h1>
          <p class="yx-page-sub">Viewer question mining and local reply drafts (never sent).</p>
        </div>
        <div class="yx-header-meta">
          <button
            type="button"
            class="yx-btn-primary"
            data-action="comments-mine-questions"
            ${CommentsInboxAdapter.miningLoading || comments.length === 0 ? 'disabled' : ''}
          >
            ${CommentsInboxAdapter.miningLoading ? 'Mining Questions...' : 'Mine Viewer Questions'}
          </button>
        </div>
      </header>

      <section class="yx-card" aria-label="Questions Viewers Asked">
        <div class="yx-card-top">
          <span class="yx-eyebrow">QUESTIONS VIEWERS ASKED</span>
          ${VerdictBadge({
            status: minedQuestions.length > 0 ? 'good' : 'fix',
            text: `${minedQuestions.length} Mined`
          })}
        </div>
        ${
          CommentsInboxAdapter.miningError
            ? `<p class="yx-field-error" role="alert">${sanitizeText(CommentsInboxAdapter.miningError)}</p>`
            : minedQuestions.length > 0
              ? `<ul class="yx-clean-list">
                  ${minedQuestions.map((q) => `<li><strong>${sanitizeText(q)}</strong></li>`).join('')}
                </ul>`
              : `<p class="yx-text-muted">Click Mine Viewer Questions to extract top questions from loaded comments.</p>`
        }
      </section>

      ${countsTableHtml}

      ${
        comments.length === 0
          ? EmptyState({
              line: 'No viewer comments found on your channel yet.',
              actionLabel: 'Open Settings',
              actionId: 'go-settings'
            })
          : `<section aria-label="Comment Thread Cards" class="yx-grid-3">
              ${comments
                .map((c) => {
                  const sentStatus =
                    c.sentiment === 'positive' ? 'good' : c.sentiment === 'critical' ? 'problem' : 'fix';
                  return Card({
                    id: `comment-card-${c.id}`,
                    eyebrow: `${c.author} · ${c.publishedAt}`,
                    metric: c.videoTitle,
                    verdict: {
                      status: sentStatus,
                      text: c.sentiment || 'neutral'
                    },
                    title: c.text,
                    bodyHtml: `
                      <div class="yx-field-group" style="margin-top:8px">
                        <label class="yx-eyebrow" for="draft-${sanitizeText(c.id)}">DRAFT REPLY ONLY (NEVER SENT)</label>
                        <textarea
                          id="draft-${sanitizeText(c.id)}"
                          class="yx-textarea"
                          rows="2"
                          data-comment-draft-id="${sanitizeText(c.id)}"
                        >${sanitizeText(c.draftReply || '')}</textarea>
                      </div>
                    `,
                    primaryAction: {
                      label: 'Save Draft Reply',
                      actionId: 'comment-save-draft',
                      payload: c.id,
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
