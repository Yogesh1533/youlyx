// Mock fixtures moved from production UI and server (Part A Step 1).
// Do not import these into live UI views.

export const STEP10_VIDEOS_FIXTURE = [
  { id: 'vid-mcp-guide', title: 'MCP Server Architecture in 10 Minutes', runtime: '10:42', keyword: 'mcp server tutorial' },
  { id: 'vid-local-agents', title: 'I Replaced My Coding Workflow With Local AI Agents', runtime: '15:30', keyword: 'local ai coding agents' },
  { id: 'vid-claude-rules', title: '5 Claude Code Rules That Cut Token Waste', runtime: '11:18', keyword: 'claude code workflow' },
  { id: 'vid-m4-bench', title: 'Best Local Coding Models on M4 Max', runtime: '14:05', keyword: 'm4 mac local llm' }
];

export const DEMO_TODAY_FIXTURE = {
  channelScore: { score: 86, delta: '+4 vs 7d', verdict: 'Strong Momentum' },
  vph: {
    current: 418,
    baseline: 302,
    deltaPercent: '+38%',
    activeVideo: 'I Replaced My Coding Workflow With Local AI Agents',
    hourlyPoints: [290, 315, 340, 328, 365, 390, 418]
  },
  rankedActions: [
    {
      id: 'act-title',
      rank: 1,
      status: 'fix',
      verdictText: 'CTR 3.4% (-2.8%)',
      title: 'Fix title on "MCP Server Guide"',
      actionLabel: 'Apply AI Title',
      targetRoute: 'video-seo',
      fixedTitle: 'Build an MCP Server in 10 Minutes (Zero Boilerplate)'
    },
    {
      id: 'act-comments',
      rank: 2,
      status: 'fix',
      verdictText: '8 Unanswered',
      title: 'Reply to 8 high-intent viewer comments',
      actionLabel: 'Reply Now',
      targetRoute: 'comments'
    },
    {
      id: 'act-post',
      rank: 3,
      status: 'good',
      verdictText: 'Peak Window',
      title: 'Post Shorts clip Thu 2:00 PM EST',
      actionLabel: 'Schedule Clip',
      targetRoute: 'scheduler'
    }
  ],
  alerts: [
    {
      id: 'al-spike',
      type: 'Outlier Spike',
      status: 'good',
      badge: '10.9× Outlier Spike',
      text: '"Local AI Agents" hit 418 VPH (+38% vs baseline).',
      actionLabel: 'Clip into 2 Shorts',
      actionId: 'today-alert-spike',
      targetRoute: 'studio'
    },
    {
      id: 'al-drop',
      type: 'Sudden Drop',
      status: 'fix',
      badge: 'CTR Drop -1.8%',
      text: '"MCP Server Guide" CTR slipped to 3.4% in 24h.',
      actionLabel: 'Swap Thumbnail',
      actionId: 'today-alert-drop',
      targetRoute: 'thumbnails'
    }
  ],
  kpis: [
    {
      id: 'kpi-views',
      eyebrow: 'VIEWS (7D)',
      metric: '174.2K',
      verdict: { status: 'good', text: '+24.8% vs 7d' },
      title: '36.1K above your 4-week average.',
      points: [18, 22, 20, 25, 28, 29, 32],
      actionLabel: 'Open Analytics',
      targetRoute: 'analytics',
      details: 'Long-form: 128.4K (74%) · Shorts: 45.8K (26%)'
    },
    {
      id: 'kpi-subs',
      eyebrow: 'SUBSCRIBERS (7D)',
      metric: '+1,140',
      verdict: { status: 'good', text: '+18.2% vs 7d' },
      title: 'Total channel subscribers: 41,280.',
      points: [110, 135, 142, 160, 175, 198, 220],
      actionLabel: 'Top Converters',
      targetRoute: 'subscribers',
      details: 'Top converter: "Local AI Agents" (+490 subs)'
    },
    {
      id: 'kpi-ctr',
      eyebrow: 'IMPRESSION CTR (7D)',
      metric: '6.4%',
      verdict: { status: 'good', text: '+0.9% vs 7d' },
      title: 'Above AI/Tech benchmark (5.2%).',
      points: [5.4, 5.6, 5.5, 5.9, 6.1, 6.2, 6.4],
      actionLabel: 'Test Titles',
      targetRoute: 'titles',
      details: 'Browse Features CTR: 7.1% · Suggested CTR: 5.3%'
    },
    {
      id: 'kpi-avd',
      eyebrow: 'AVG VIEW DURATION',
      metric: '07:42',
      verdict: { status: 'fix', text: '-14s vs 7d' },
      title: '54.8% average retention across 14m videos.',
      points: [485, 478, 472, 468, 465, 460, 462],
      actionLabel: 'Fix Hook Beat',
      targetRoute: 'scripts',
      details: 'First 30s retention: 76% · Mid-video dip at 04:15'
    }
  ]
};

export const KEYWORD_PRESETS_FIXTURE = {
  'mcp server tutorial': {
    term: 'mcp server tutorial',
    overallScore: 91,
    verdict: { status: 'good', text: 'High Opportunity' },
    volume: '148K / mo',
    volumeNum: 148000,
    volumeDelta: '+42% (7d)',
    trend7d: [58, 64, 67, 74, 83, 91, 100],
    competition: 'Low',
    competitionScore: 24,
    competitionStatus: 'good',
    avgVph: '640 VPH avg',
    heroReason: 'Search demand jumped 42% with low creator supply.'
  },
  'local ai coding agents': {
    term: 'local ai coding agents',
    overallScore: 88,
    verdict: { status: 'good', text: 'High Opportunity' },
    volume: '112K / mo',
    volumeNum: 112000,
    volumeDelta: '+34% (7d)',
    trend7d: [52, 56, 61, 68, 76, 84, 92],
    competition: 'Low',
    competitionScore: 29,
    competitionStatus: 'good',
    avgVph: '675 VPH avg',
    heroReason: 'High developer watch time and low competition.'
  },
  'claude code workflow': {
    term: 'claude code workflow',
    overallScore: 84,
    verdict: { status: 'good', text: 'Strong Trend' },
    volume: '89K / mo',
    volumeNum: 89000,
    volumeDelta: '+29% (7d)',
    trend7d: [49, 54, 59, 63, 71, 79, 86],
    competition: 'Medium',
    competitionScore: 42,
    competitionStatus: 'fix',
    avgVph: '660 VPH avg',
    heroReason: 'Fast-growing agent topic with strong click intent.'
  }
};

export const OUTLIER_FEED_FIXTURE = [
  {
    id: 'out-1',
    title: 'I Replaced Cloud Copilots With Local AI Agents',
    channel: 'BuildWithSam',
    channelAvg: '18K avg',
    views: '256K',
    viewsNum: 256000,
    multiplier: 14.2,
    vph: '1.4K VPH',
    vphNum: 1400,
    age: '3 days ago',
    niche: 'AI Engineering',
    format: 'Long-form',
    duration: '15:42',
    topicKeyword: 'local ai coding agents'
  },
  {
    id: 'out-2',
    title: 'Build Your First MCP Server in 10 Minutes',
    channel: 'DevStack Daily',
    channelAvg: '21K avg',
    views: '254K',
    viewsNum: 254000,
    multiplier: 12.1,
    vph: '1.1K VPH',
    vphNum: 1100,
    age: '5 days ago',
    niche: 'AI Engineering',
    format: 'Long-form',
    duration: '11:28',
    topicKeyword: 'mcp server tutorial'
  }
];

export const TRENDING_FEED_FIXTURE = [
  {
    id: 'tr-1',
    title: 'MCP Agents Just Unlocked Real Browser Automation',
    channel: 'AI Systems Weekly',
    views: '412K',
    viewsNum: 412000,
    vphNum: 4200,
    age: '14 hours ago',
    category: 'AI & Tech',
    format: 'Long-form',
    duration: '14:16',
    topicKeyword: 'mcp server tutorial',
    baselineText: '9.4× baseline'
  }
];

export const MY_CHANNEL_VIDEOS_FIXTURE = [
  {
    id: 'vid-mcp-guide',
    title: 'MCP Server Guide',
    targetKeyword: 'mcp server tutorial',
    status: 'Published · 3.4% CTR',
    views: '18.4K',
    duration: '12:18',
    description:
      'In this video we connect AI tools to a local service using MCP and run through basic requests step by step so your workflow stays clean and predictable.',
    tags: ['mcp', 'ai', 'coding']
  },
  {
    id: 'vid-local-agents',
    title: 'Local AI Coding Agents: I Replaced Cloud Copilots in 15 Min',
    targetKeyword: 'local ai coding agents',
    status: 'Published · 7.2% CTR',
    views: '218K',
    duration: '15:30',
    description:
      'Learn how local ai coding agents run offline on your machine without cloud API costs.',
    tags: ['local ai coding agents', 'ollama coding agent setup']
  }
];

export const DAILY_IDEAS_SEED_FIXTURE = [
  {
    id: 'idea-1',
    title: 'Build an MCP Server in Python in 10 Minutes',
    score: 95,
    format: 'Long-form',
    targetKeyword: 'mcp server python tutorial',
    predictedViews: '120K–190K',
    reason: 'Search demand jumped +42% with very low creator competition.',
    hook: 'Show Claude reading a live local database in 9 seconds.',
    angle: 'Zero-boilerplate walkthrough using official Python MCP SDK.'
  }
];

export const OWN_CHANNEL_BENCHMARK_FIXTURE = {
  id: 'own-creatorlab',
  name: 'CreatorLab',
  handle: '@creatorlab',
  niche: 'AI Engineering',
  subs: '41.3K',
  subsNum: 41300,
  views30d: '640K',
  views30dNum: 640000,
  avgVph: '418 VPH',
  vphNum: 418,
  cadence: '2.5 / wk',
  cadenceNum: 2.5,
  postingTimes: 'Tue, Thu · 2 PM EST',
  topVideo: 'Local AI Coding Agents',
  topVideoViews: '218K'
};

export const INITIAL_COMPETITORS_FIXTURE = [
  {
    id: 'comp-devstack',
    name: 'DevStack Daily',
    handle: '@devstackdaily',
    niche: 'AI Engineering',
    subs: '68.4K',
    subsNum: 68400,
    views30d: '1.12M',
    views30dNum: 1120000,
    avgVph: '790 VPH',
    vphNum: 790,
    cadence: '3.0 / wk',
    cadenceNum: 3.0,
    postingTimes: 'Tue, Thu · 2 PM EST',
    topVideo: 'Build Your First MCP Server in 10 Minutes',
    topVideoViews: '254K'
  }
];

export const SIMILAR_CHANNELS_CATALOG_FIXTURE = [
  {
    id: 'sim-siliconlab',
    name: 'SiliconLab',
    handle: '@siliconlab',
    niche: 'Local AI',
    tier: 'Peer',
    matchScore: 94,
    subs: '46.2K',
    subsNum: 46200,
    views30d: '780K',
    views30dNum: 780000,
    avgVph: '540 VPH',
    vphNum: 540,
    cadence: '2.0 / wk',
    postingTimes: 'Tue, Thu · 3 PM EST',
    topVideo: 'Best Local Coding Models on M4 Max',
    topVideoViews: '112K'
  }
];

export const SOCIAL_OUTLIERS_FIXTURE = [
  {
    id: 'soc-1',
    platform: 'TikTok',
    handle: '@localai.clips',
    title: '9-Second Local Postgres MCP Query',
    hook: 'Watch Claude read my local database with zero cloud keys.',
    metric: '9.4× · 640K',
    reason: 'Terminal proof at 00:01 drives 78% 3-second hold.',
    sound: 'Clean Pulse Loop'
  }
];

export const FALLBACK_COMMENTS_INBOX_FIXTURE = [
  {
    id: 'cmt-1',
    parentId: 'cmt-1',
    author: '@devon_builds',
    initials: 'DB',
    avatarTone: 'accent',
    videoId: 'vid-mcp-guide',
    videoTitle: 'MCP Server Architecture in 10 Minutes',
    text: 'Followed your stdio setup at 04:12, but Claude Desktop throws ENOENT on uv.',
    publishedAt: '18m ago',
    likes: 42,
    isQuestion: true,
    isSuperfan: true,
    priorComments: 9,
    sentiment: 'neutral',
    topic: 'MCP Setup',
    priority: 98,
    answered: false,
    creatorReply: null
  }
];
