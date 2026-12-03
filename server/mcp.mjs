#!/usr/bin/env node
// Youlyx Local MCP Server (Model Context Protocol over stdio — JSON-RPC 2.0, zero external deps)
// Connects Claude Desktop, Cursor, Windsurf, Gemini CLI, and any MCP client to your local Youlyx SQLite intelligence.

import readline from 'node:readline';
import { pathToFileURL } from 'node:url';
import {
  listChannels,
  getChannel,
  getSelectedChannelId,
  getChannelCache,
  getDailyCounters,
  listNicheChannels,
  getStoredOutliers,
  listChannelKeywords,
  getMinedQuestions,
  listChannelComments,
  computeTrueVphMap,
  listPackagingChanges,
  getStudioMetricsMap,
  listStudioCsvVideos,
  listDiscoveredOutliers,
  listKeywordRankHistory,
  listAbExperiments
} from './db.mjs';
import { fetchYouTubeSuggestions } from './youtube-live.mjs';
import { expandKeywordsZeroQuota } from './keywords-intel.mjs';
import { fetchRealYouTubeTranscript, analyzeRetentionDropoffs } from './transcripts.mjs';
import {
  analyzeGrowthQuadrants,
  computeLaunchRanking,
  computeBestPublishTimes
} from './analytics-insights.mjs';

export const MCP_SERVER_INFO = {
  name: 'youlyx-mcp',
  version: '1.0.0'
};

export const MCP_PROTOCOL_VERSION = '2024-11-05';

export const MCP_TOOLS = [
  {
    name: 'list_channels',
    description:
      'List all connected YouTube channels in Youlyx, the active channel, format profiles (longform/shorts), median views, and daily YouTube API quota usage.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false
    }
  },
  {
    name: 'get_channel_analytics',
    description:
      'Get cached YouTube Analytics summary, daily trends, traffic sources, per-video stats, true VPH velocity, and locally synced YouTube Studio Impressions/CTR for the active or specified channel.',
    inputSchema: {
      type: 'object',
      properties: {
        channelId: {
          type: 'string',
          description: 'Optional YouTube channel ID. Defaults to the currently selected channel in Youlyx.'
        },
        range: {
          type: 'string',
          enum: ['7d', '28d', '90d', '365d'],
          description: 'Analytics date range (default: 28d).'
        }
      },
      additionalProperties: false
    }
  },
  {
    name: 'get_niche_outliers',
    description:
      'Get tracked competitor channels and top outlier videos (views vs channel 30-video median and views-per-subscriber) for the active or specified channel.',
    inputSchema: {
      type: 'object',
      properties: {
        channelId: {
          type: 'string',
          description: 'Optional channel ID. Defaults to the active channel.'
        },
        limit: {
          type: 'number',
          description: 'Maximum number of outlier videos to return (1-20, default: 10).'
        }
      },
      additionalProperties: false
    }
  },
  {
    name: 'get_keyword_opportunities',
    description:
      'Get saved keyword opportunity research from Youlyx SQLite, or run a live zero-quota YouTube autocomplete demand lookup for a query.',
    inputSchema: {
      type: 'object',
      properties: {
        channelId: {
          type: 'string',
          description: 'Optional channel ID. Defaults to the active channel.'
        },
        query: {
          type: 'string',
          description: 'Optional keyword to check live YouTube autocomplete suggestions (0 YouTube API quota units).'
        },
        expand: {
          type: 'boolean',
          description: 'If true with query, runs 0-quota recursive long-tail expansion clustered by viewer intent (Tutorial, Comparison, Problem/Fix, Review).'
        }
      },
      additionalProperties: false
    }
  },
  {
    name: 'get_video_transcript',
    description:
      'Fetch the real timestamped YouTube caption transcript for any videoId (cached locally in Youlyx SQLite).',
    inputSchema: {
      type: 'object',
      properties: {
        videoId: {
          type: 'string',
          description: 'YouTube video ID (e.g. dQw4w9WgXcQ).'
        },
        lang: {
          type: 'string',
          description: 'Preferred language code (default: en).'
        }
      },
      required: ['videoId'],
      additionalProperties: false
    }
  },
  {
    name: 'diagnose_retention_dropoffs',
    description:
      'Correlate a video\'s cached YouTube Analytics retention curve (audienceWatchRatio) with its real timestamped transcript to pinpoint the steepest drop-off windows and exact spoken words causing viewer exits.',
    inputSchema: {
      type: 'object',
      properties: {
        videoId: {
          type: 'string',
          description: 'YouTube video ID from your channel.'
        },
        channelId: {
          type: 'string',
          description: 'Optional channel ID. Defaults to active channel.'
        }
      },
      required: ['videoId'],
      additionalProperties: false
    }
  },
  {
    name: 'get_packaging_history',
    description:
      'Get detected title and thumbnail packaging changes across your videos and tracked competitors, plus true VPH (Views Per Hour) velocity calculated from local snapshots.',
    inputSchema: {
      type: 'object',
      properties: {
        channelId: {
          type: 'string',
          description: 'Optional channel ID. Defaults to active channel.'
        },
        limit: {
          type: 'number',
          description: 'Maximum packaging change events to return (default: 25).'
        }
      },
      additionalProperties: false
    }
  },
  {
    name: 'get_comment_questions',
    description:
      'Get mined audience questions, video sentiment summaries, and top unanswered viewer questions from Youlyx Comments Inbox for video ideation.',
    inputSchema: {
      type: 'object',
      properties: {
        channelId: {
          type: 'string',
          description: 'Optional channel ID. Defaults to active channel.'
        }
      },
      additionalProperties: false
    }
  },
  {
    name: 'get_growth_diagnosis',
    description:
      'Get 4-Quadrant Growth Diagnosis (Winners to repeat, Hidden Gems with high retention + low CTR to repackage, Hook Fixes), 1-of-10 Launch Ranking, Shorts vs Long-form format split, and Best Time to Post from live API or imported YouTube Studio CSV.',
    inputSchema: {
      type: 'object',
      properties: {
        channelId: {
          type: 'string',
          description: 'Optional channel ID. Works even without OAuth if a YouTube Studio CSV was imported.'
        },
        range: {
          type: 'string',
          enum: ['7d', '28d', '90d', '365d'],
          description: 'Analytics range (default: 28d).'
        }
      },
      additionalProperties: false
    }
  }
];

export const MCP_RESOURCES = [
  {
    uri: 'youlyx://channels',
    name: 'Connected YouTube Channels',
    description: 'List of connected channels, format profiles, niche context, and active selection.',
    mimeType: 'application/json'
  },
  {
    uri: 'youlyx://quota',
    name: 'Daily YouTube API & LLM Quota',
    description: 'Current daily YouTube API units, search.list cap, LLM calls, and Vision calls.',
    mimeType: 'application/json'
  }
];

function resolveChannelId(argChannelId) {
  const clean = String(argChannelId || '').trim();
  return clean || getSelectedChannelId();
}

function toolJsonResult(payload, isError = false) {
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(payload, null, 2)
      }
    ],
    ...(isError ? { isError: true } : {})
  };
}

export async function callMcpTool(name, args = {}) {
  const safeArgs = args && typeof args === 'object' ? args : {};

  if (name === 'list_channels') {
    const selectedChannelId = getSelectedChannelId();
    return toolJsonResult({
      selectedChannelId,
      channels: listChannels(),
      quota: getDailyCounters()
    });
  }

  if (name === 'get_channel_analytics') {
    const channelId = resolveChannelId(safeArgs.channelId);
    const channel = getChannel(channelId);
    if (!channel) {
      return toolJsonResult({ error: 'No channel connected in Youlyx yet.' }, true);
    }
    const range = ['7d', '28d', '90d', '365d'].includes(safeArgs.range) ? safeArgs.range : '28d';
    const analytics =
      getChannelCache(channelId, `yt:analytics:${range}`) ||
      getChannelCache(channelId, `yt:analytics:v1:${range}`);
    const today = getChannelCache(channelId, 'yt:today');
    const studioMetrics = getStudioMetricsMap(channelId);
    const vphMap = computeTrueVphMap(channelId);

    return toolJsonResult({
      channel,
      range,
      analyticsCached: Boolean(analytics),
      summary: analytics?.summary || null,
      trafficSources: analytics?.trafficSources || [],
      geographies: analytics?.geographies || [],
      devices: analytics?.devices || [],
      videos: (analytics?.videos || today?.videos || []).slice(0, 15).map((v) => {
        const vid = v.videoId || v.id;
        return {
          ...v,
          trueVph: vphMap[vid]?.vph ?? null,
          studioImpressions: studioMetrics[vid]?.impressions ?? null,
          studioCtrPct: studioMetrics[vid]?.ctrPct ?? null
        };
      }),
      studioChannelMetrics: studioMetrics.__channel__ || null
    });
  }

  if (name === 'get_niche_outliers') {
    const channelId = resolveChannelId(safeArgs.channelId);
    const channel = getChannel(channelId);
    if (!channel) {
      return toolJsonResult({ error: 'No channel connected in Youlyx yet.' }, true);
    }
    const limit = Math.max(1, Math.min(20, Number(safeArgs.limit) || 10));
    const competitors = listNicheChannels(channelId);
    const outliers = getStoredOutliers(channelId, channel.formatProfile).slice(0, limit);
    const vphMap = computeTrueVphMap(channelId);

    return toolJsonResult({
      channelId,
      formatProfile: channel.formatProfile,
      competitorCount: competitors.length,
      competitors: competitors.map((c) => ({
        channelId: c.competitorChannelId,
        title: c.title,
        handle: c.handle,
        subscribers: c.subscribers,
        medianViews: c.medianViews,
        uploads28d: c.uploads28d
      })),
      outliers: outliers.map((o) => ({
        ...o,
        trueVph: vphMap[o.videoId]?.vph ?? null
      })),
      discoveredHiddenOutliers: listDiscoveredOutliers(channelId, limit)
    });
  }

  if (name === 'get_keyword_opportunities') {
    const channelId = resolveChannelId(safeArgs.channelId);
    const saved = channelId ? listChannelKeywords(channelId) : [];
    const rankHistory = channelId ? listKeywordRankHistory(channelId, 30) : [];
    const query = String(safeArgs.query || '').trim();
    let liveAutocomplete = null;
    let longTailExpansion = null;
    if (query) {
      if (safeArgs.expand) {
        longTailExpansion = await expandKeywordsZeroQuota(query, { mode: 'modifiers' });
      } else {
        const sug = await fetchYouTubeSuggestions(query);
        const count = sug.suggestions.length;
        const estScore = sug.available ? Math.max(25, Math.min(92, Math.round((count / 10) * 85))) : 50;
        liveAutocomplete = {
          query,
          available: sug.available,
          estimatedDemandScore: estScore,
          suggestions: sug.suggestions
        };
      }
    }
    return toolJsonResult({
      channelId,
      savedKeywords: saved,
      rankHistory,
      liveAutocomplete,
      longTailExpansion
    });
  }

  if (name === 'get_video_transcript') {
    const videoId = String(safeArgs.videoId || '').trim();
    const lang = String(safeArgs.lang || 'en').trim();
    const res = await fetchRealYouTubeTranscript(videoId, { lang });
    if (!res.ok) {
      return toolJsonResult({ videoId, error: res.error || 'Transcript unavailable.' }, true);
    }
    return toolJsonResult({
      videoId: res.videoId,
      language: res.language,
      source: res.source,
      cached: Boolean(res.cached),
      segmentCount: res.segments.length,
      plainText: res.plainText,
      segments: res.segments.slice(0, 120)
    });
  }

  if (name === 'diagnose_retention_dropoffs') {
    const channelId = resolveChannelId(safeArgs.channelId);
    const videoId = String(safeArgs.videoId || '').trim();
    if (!videoId) {
      return toolJsonResult({ error: 'videoId is required.' }, true);
    }

    const inspected = channelId
      ? getChannelCache(channelId, `yt:inspect:${videoId}`) ||
        getChannelCache(channelId, `yt:inspect:v1:${videoId}`)
      : null;
    const today = channelId ? getChannelCache(channelId, 'yt:today') : null;
    const videoMeta = (today?.videos || []).find((v) => (v.videoId || v.id) === videoId) || null;
    const transcript = await fetchRealYouTubeTranscript(videoId);
    const studioMetric = channelId ? getStudioMetricsMap(channelId)[videoId] || null : null;

    const analysis = analyzeRetentionDropoffs({
      retentionCurve: inspected?.retentionCurve || [],
      transcriptSegments: transcript.ok ? transcript.segments : [],
      durationSeconds: Number(videoMeta?.durationSeconds || 0)
    });

    return toolJsonResult({
      videoId,
      title: videoMeta?.title || videoId,
      hasRetentionCurve: analysis.hasCurve,
      hasTranscript: transcript.ok,
      transcriptSource: transcript.ok ? transcript.source : 'unavailable',
      avgViewPercentage: inspected?.avgViewPercentage ?? null,
      studioImpressions: studioMetric?.impressions ?? null,
      studioCtrPct: studioMetric?.ctrPct ?? null,
      ...analysis
    });
  }

  if (name === 'get_packaging_history') {
    const channelId = resolveChannelId(safeArgs.channelId);
    if (!channelId) {
      return toolJsonResult({ error: 'No channel connected in Youlyx yet.' }, true);
    }
    const limit = Math.max(1, Math.min(100, Number(safeArgs.limit) || 25));
    return toolJsonResult({
      channelId,
      changes: listPackagingChanges(channelId, limit),
      trueVphByVideo: computeTrueVphMap(channelId)
    });
  }

  if (name === 'get_comment_questions') {
    const channelId = resolveChannelId(safeArgs.channelId);
    if (!channelId) {
      return toolJsonResult({ error: 'No channel connected in Youlyx yet.' }, true);
    }
    const mined = getMinedQuestions(channelId);
    const comments = listChannelComments(channelId, 30);
    return toolJsonResult({
      channelId,
      minedQuestions: mined.questions,
      videoSentiments: mined.videoSentiments,
      unansweredQuestions: comments.filter((c) => c.isQuestion && !c.answered).slice(0, 15)
    });
  }

  if (name === 'get_growth_diagnosis') {
    const channelId = resolveChannelId(safeArgs.channelId) || '__csv__';
    const range = ['7d', '28d', '90d', '365d'].includes(safeArgs.range) ? safeArgs.range : '28d';
    const cached =
      channelId !== '__csv__'
        ? getChannelCache(channelId, `yt:analytics:${range}`) || getChannelCache(channelId, 'yt:today')
        : null;
    const csvVideos = listStudioCsvVideos(channelId);
    const studioMap = getStudioMetricsMap(channelId);

    const baseVideos =
      Array.isArray(cached?.videos) && cached.videos.length > 0
        ? cached.videos.map((v) => {
            const vid = v.videoId || v.id;
            const sm = studioMap[vid];
            return {
              ...v,
              ctrPct: sm?.ctrPct || v.ctrPct || 0,
              impressions: sm?.impressions || v.impressions || 0
            };
          })
        : csvVideos;

    return toolJsonResult({
      channelId,
      source: cached ? 'live-cache' : csvVideos.length > 0 ? 'studio-csv' : 'empty',
      videoCount: baseVideos.length,
      formatSplit: cached?.formatSplit || [],
      launchRanking: computeLaunchRanking(baseVideos),
      growthQuadrants: analyzeGrowthQuadrants(baseVideos),
      bestPublishTimes: computeBestPublishTimes(baseVideos),
      abExperiments: listAbExperiments(channelId, 15)
    });
  }

  return toolJsonResult({ error: `Unknown tool: ${name}` }, true);
}

export async function handleMcpMessage(msg) {
  if (!msg || typeof msg !== 'object') {
    return {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'Invalid Request' }
    };
  }

  const { id, method, params } = msg;
  const isNotification = id === undefined || id === null;

  if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
    return null;
  }

  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: {
          tools: {},
          resources: {}
        },
        serverInfo: MCP_SERVER_INFO
      }
    };
  }

  if (method === 'ping') {
    return { jsonrpc: '2.0', id, result: {} };
  }

  if (method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: { tools: MCP_TOOLS }
    };
  }

  if (method === 'tools/call') {
    const toolName = String(params?.name || '');
    const toolArgs = params?.arguments || {};
    try {
      const result = await callMcpTool(toolName, toolArgs);
      return { jsonrpc: '2.0', id, result };
    } catch (err) {
      return {
        jsonrpc: '2.0',
        id,
        result: toolJsonResult({ error: String(err?.message || 'Tool execution failed.') }, true)
      };
    }
  }

  if (method === 'resources/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: { resources: MCP_RESOURCES }
    };
  }

  if (method === 'resources/read') {
    const uri = String(params?.uri || '');
    if (uri === 'youlyx://channels') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          contents: [
            {
              uri,
              mimeType: 'application/json',
              text: JSON.stringify(
                { selectedChannelId: getSelectedChannelId(), channels: listChannels() },
                null,
                2
              )
            }
          ]
        }
      };
    }
    if (uri === 'youlyx://quota') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          contents: [
            {
              uri,
              mimeType: 'application/json',
              text: JSON.stringify(getDailyCounters(), null, 2)
            }
          ]
        }
      };
    }
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32602, message: `Unknown resource URI: ${uri}` }
    };
  }

  if (isNotification) return null;

  return {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${method}` }
  };
}

export function startMcpStdioServer() {
  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity
  });

  rl.on('line', async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      process.stdout.write(
        `${JSON.stringify({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: 'Parse error' }
        })}\n`
      );
      return;
    }

    const response = await handleMcpMessage(parsed);
    if (response) {
      process.stdout.write(`${JSON.stringify(response)}\n`);
    }
  });
}

// Run stdio server only when executed directly
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startMcpStdioServer();
}
