// Youlyx Client Provider Layer (Live-only; all API keys and OAuth tokens stay on 127.0.0.1 server)

export const ProviderState = {
  selectedChannelId: '',
  selectedChannel: null,
  channels: [],
  providers: null,
  quota: null,
  settingsConfig: null,
  today: null,
  loadingToday: false
};

export async function fetchSettingsConfig() {
  try {
    const res = await fetch('/api/settings/config');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    ProviderState.settingsConfig = data;
    return data;
  } catch {
    return null;
  }
}

export async function saveLlmSettings(payload = {}) {
  try {
    const res = await fetch('/api/settings/llm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      await Promise.all([fetchProviderStatus(), fetchSettingsConfig()]);
    }
    return { status: res.status, ...data };
  } catch {
    return { status: 503, ok: false, error: 'Local server not reachable.' };
  }
}

export async function regenerateExtensionToken() {
  try {
    const res = await fetch('/api/settings/ext-token/regenerate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      await fetchSettingsConfig();
    }
    return { status: res.status, ...data };
  } catch {
    return { status: 503, ok: false, error: 'Local server not reachable.' };
  }
}

export async function runSnapshotBatch(channelId = '') {
  try {
    const res = await fetch('/api/snapshots/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channelId: channelId || ProviderState.selectedChannelId })
    });
    const data = await res.json().catch(() => ({}));
    await fetchProviderStatus();
    return { status: res.status, ...data };
  } catch {
    return { status: 503, ok: false, error: 'Local server not reachable.' };
  }
}

export async function setWriteMode(enabled) {
  try {
    const res = await fetch('/api/settings/write-mode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: Boolean(enabled) })
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) await fetchSettingsConfig();
    return { status: res.status, ...data };
  } catch {
    return { status: 503, ok: false, error: 'Local server not reachable.' };
  }
}

export async function pushVideoMetadataLive(payload = {}) {
  try {
    const res = await fetch('/api/youtube/video/update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    await fetchProviderStatus();
    return { status: res.status, ...data };
  } catch {
    return { status: 503, ok: false, error: 'Local server not reachable.' };
  }
}

export async function rollbackVideoMetadata(changeId) {
  try {
    const res = await fetch('/api/youtube/video/rollback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ changeId })
    });
    const data = await res.json().catch(() => ({}));
    await fetchProviderStatus();
    return { status: res.status, ...data };
  } catch {
    return { status: 503, ok: false, error: 'Local server not reachable.' };
  }
}

export async function fetchPersistentChangeHistory() {
  try {
    const res = await fetch('/api/change-history');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    return { ok: false, metadataChanges: [], packagingChanges: [] };
  }
}

export async function fetchCoachHistory() {
  try {
    const res = await fetch('/api/coach/history');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    return { ok: false, messages: [] };
  }
}

export async function sendCoachMessage(message) {
  try {
    const res = await fetch('/api/coach/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message })
    });
    const data = await res.json().catch(() => ({}));
    await fetchProviderStatus();
    return { status: res.status, ...data };
  } catch {
    return { status: 503, ok: false, error: 'Local server not reachable.' };
  }
}

export async function clearCoachThread() {
  try {
    const res = await fetch('/api/coach/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}'
    });
    return await res.json();
  } catch {
    return { ok: false, messages: [] };
  }
}

export async function generateThumbnailImage(prompt) {
  try {
    const res = await fetch('/api/image/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt })
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, ...data };
  } catch {
    return { status: 503, ok: false, error: 'Local server not reachable.' };
  }
}

export async function exportNichePack() {
  try {
    const res = await fetch('/api/niche-pack/export');
    return await res.json();
  } catch {
    return { ok: false, error: 'Local server not reachable.' };
  }
}

export async function importNichePack(pack) {
  try {
    const res = await fetch('/api/niche-pack/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pack })
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) await fetchProviderStatus();
    return { status: res.status, ...data };
  } catch {
    return { status: 503, ok: false, error: 'Local server not reachable.' };
  }
}

export async function runLocalShortsClip(payload = {}) {
  try {
    const res = await fetch('/api/media/clip', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Local server not reachable.' };
  }
}

export async function importYouTubeStudioCsv(csvText) {
  try {
    const res = await fetch('/api/analytics/import-csv', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ csvText })
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, ...data };
  } catch {
    return { status: 503, ok: false, error: 'Local server not reachable.' };
  }
}

export async function syncCompetitorsRss() {
  try {
    const res = await fetch('/api/competitors/rss-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}'
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Local server not reachable.' };
  }
}

export async function fetchDiscoveredOutliers() {
  try {
    const res = await fetch('/api/outliers/discover');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    return { ok: false, items: [] };
  }
}

export async function discoverHiddenOutliersLive({ query, maxSubscribers = 100000, days = 180 } = {}) {
  try {
    const res = await fetch('/api/outliers/discover', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, maxSubscribers, days })
    });
    const data = await res.json().catch(() => ({}));
    await fetchProviderStatus();
    return { status: res.status, ...data };
  } catch {
    return { status: 503, ok: false, error: 'Local server not reachable.' };
  }
}

export async function expandKeywordsZeroQuotaLive(query, mode = 'modifiers') {
  try {
    const res = await fetch('/api/keywords/expand', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, mode })
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Local server not reachable.' };
  }
}

export async function fetchKeywordRanks() {
  try {
    const res = await fetch('/api/keywords/ranks');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    return { ok: false, ranks: [] };
  }
}

export async function checkKeywordRankLive(keyword) {
  try {
    const res = await fetch('/api/keywords/rank-check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keyword })
    });
    const data = await res.json().catch(() => ({}));
    await fetchProviderStatus();
    return { status: res.status, ...data };
  } catch {
    return { status: 503, ok: false, error: 'Local server not reachable.' };
  }
}

export async function fetchProviderStatus() {
  try {
    const res = await fetch('/api/providers/status');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    ProviderState.selectedChannelId = data.selectedChannelId || '';
    ProviderState.selectedChannel = data.selectedChannel || null;
    ProviderState.channels = Array.isArray(data.channels) ? data.channels : [];
    ProviderState.providers = data.providers || null;
    ProviderState.quota = data.quota || null;
    return data;
  } catch {
    return null;
  }
}

export async function selectActiveChannel(channelId) {
  try {
    const res = await fetch('/api/channels/select', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channelId })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    ProviderState.selectedChannelId = data.selectedChannelId || '';
    ProviderState.selectedChannel = data.selectedChannel || null;
    ProviderState.channels = Array.isArray(data.channels) ? data.channels : [];
    ProviderState.today = null;
    await fetchProviderStatus();
    return data;
  } catch {
    return { ok: false };
  }
}

export async function updateChannelFormatProfile(channelId, payload = {}) {
  try {
    const res = await fetch('/api/channels/profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channelId, ...payload })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    ProviderState.today = null;
    await fetchProviderStatus();
    return data;
  } catch {
    return { ok: false };
  }
}

export async function fetchTodayDashboard({ force = false } = {}) {
  if (ProviderState.today && !force) return ProviderState.today;
  ProviderState.loadingToday = true;
  try {
    const res = await fetch('/api/youtube/today');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    ProviderState.today = data;
    await fetchProviderStatus();
    return data;
  } catch {
    ProviderState.today = {
      mode: 'Disconnected',
      connected: false,
      channel: null,
      latestVideo: null,
      velocityCard: null,
      videos: [],
      kpis: []
    };
    return ProviderState.today;
  } finally {
    ProviderState.loadingToday = false;
  }
}

export async function startGoogleOAuth() {
  try {
    const res = await fetch('/auth/google/start');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    return {
      configured: false,
      pkceReady: false,
      message: 'Local server not reachable. Run `node server/index.mjs`.'
    };
  }
}

export async function disconnectGoogleOAuth(channelId = '') {
  try {
    const res = await fetch('/api/channels/disconnect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channelId: channelId || ProviderState.selectedChannelId })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    ProviderState.today = null;
    await fetchProviderStatus();
    return data;
  } catch {
    return { ok: false, message: 'Failed to disconnect channel.' };
  }
}

export async function clearServerCache(channelId = '') {
  try {
    const res = await fetch('/api/cache/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channelId })
    });
    const data = await res.json();
    ProviderState.today = null;
    await fetchProviderStatus();
    return data;
  } catch {
    return { cleared: false };
  }
}

export async function testLlmProvider() {
  try {
    const res = await fetch('/api/llm/test', { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    await fetchProviderStatus();
    return { status: res.status, ...data };
  } catch {
    return {
      status: 503,
      ok: false,
      verified: false,
      error: 'Local server not reachable.'
    };
  }
}

export async function callLlmTask({ task = 'coach', prompt = '', context = {} } = {}) {
  try {
    const res = await fetch('/api/llm/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ task, prompt, context })
    });
    const data = await res.json().catch(() => ({}));
    await fetchProviderStatus();
    if (res.status === 503 || data.needsProvider) {
      return {
        status: 503,
        mode: 'Not configured',
        needsProvider: true,
        headline: 'AI Coach not configured',
        error: data.error || 'LLM provider not configured.'
      };
    }
    if (res.status === 429 || data.capHit) {
      return {
        status: 429,
        mode: 'Cap Reached',
        capHit: true,
        headline: 'Daily LLM cap reached',
        error: data.error || 'Daily LLM call cap reached.'
      };
    }
    if (!res.ok) {
      return {
        status: res.status,
        mode: 'Error',
        error: data.error || `LLM request failed (HTTP ${res.status}).`
      };
    }
    return { status: res.status, ...data };
  } catch {
    return {
      status: 503,
      mode: 'Not configured',
      needsProvider: true,
      headline: 'AI Coach not configured',
      error: 'Local server not reachable.'
    };
  }
}

export async function askAiCoach(prompt, mode = 'fast', extraContext = {}) {
  const today = ProviderState.today || {};
  const kpiMap = Object.fromEntries((today.kpis || []).map((k) => [k.id, k.metric]));
  const context = {
    handle: today.channel?.channelHandle || '',
    views7d: kpiMap['kpi-views'] || 'No data yet',
    subsDelta7d: kpiMap['kpi-subs'] || 'No data yet',
    ...extraContext
  };
  return callLlmTask({ task: 'coach', prompt, context });
}

export async function fetchAbExperiments() {
  try {
    const res = await fetch('/api/ab-tests');
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && Boolean(data.ok), ...data };
  } catch {
    return { ok: false, experiments: [], writeModeEnabled: false };
  }
}

export async function createAbExperimentLive(payload = {}) {
  try {
    const res = await fetch('/api/ab-tests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && Boolean(data.ok), ...data };
  } catch {
    return { ok: false, error: 'Local server not reachable.' };
  }
}

export async function updateAbExperimentLive(payload = {}) {
  try {
    const res = await fetch('/api/ab-tests/update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && Boolean(data.ok), ...data };
  } catch {
    return { ok: false, error: 'Local server not reachable.' };
  }
}

export async function deleteAbExperimentLive(id) {
  try {
    const res = await fetch('/api/ab-tests/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: Number(id) })
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && Boolean(data.ok), ...data };
  } catch {
    return { ok: false, error: 'Local server not reachable.' };
  }
}
