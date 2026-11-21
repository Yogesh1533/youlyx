// Mock data and pure helpers for Step 10 remaining studio, optimization, social, and library pages.
// All publishing/sending/deleting actions stay strictly mocked behind Demo Mode.

export const STEP10_VIDEOS = [
  { id: 'vid-mcp-guide', title: 'MCP Server Architecture in 10 Minutes', runtime: '10:42', keyword: 'mcp server tutorial' },
  { id: 'vid-local-agents', title: 'I Replaced My Coding Workflow With Local AI Agents', runtime: '15:30', keyword: 'local ai coding agents' },
  { id: 'vid-claude-rules', title: '5 Claude Code Rules That Cut Token Waste', runtime: '11:18', keyword: 'claude code workflow' },
  { id: 'vid-m4-bench', title: 'Best Local Coding Models on M4 Max', runtime: '14:05', keyword: 'm4 mac local llm' }
];

export const ScriptsAdapter = {
  buildScript(topic = 'Build an MCP Server in 10 Minutes', format = 'Long-form', seed = 0) {
    const cleanTopic = String(topic || '').trim() || 'Build an MCP Server in 10 Minutes';
    const isShorts = format === 'Shorts';
    const alt = seed % 2 === 1;
    if (isShorts) {
      return {
        topic: cleanTopic,
        format: 'Shorts',
        hookScore: alt ? 94 : 91,
        runtime: '00:54',
        beats: [
          {
            id: 'hook',
            label: 'Hook',
            time: '00:00',
            text: alt
              ? `Stop gluing brittle REST scripts together — ${cleanTopic} takes one config file.`
              : `Watch Claude query a live Postgres database via ${cleanTopic} in 9 seconds.`
          },
          {
            id: 'stakes',
            label: 'Problem',
            time: '00:08',
            text: 'Hardcoded tool wrappers break every time an API schema shifts.'
          },
          {
            id: 'steps',
            label: 'Fast Fix',
            time: '00:18',
            text: 'Register one stdio server, expose typed tool schemas, and test with Inspector.'
          },
          {
            id: 'proof',
            label: 'Proof',
            time: '00:38',
            text: 'Zero glue code, instant local tool calls, sub-100ms response in terminal.'
          },
          {
            id: 'cta',
            label: 'Loop CTA',
            time: '00:48',
            text: 'Full starter repo is pinned in the linked long-form walkthrough.'
          }
        ]
      };
    }

    return {
      topic: cleanTopic,
      format: 'Long-form',
      hookScore: alt ? 95 : 92,
      runtime: '11:40',
      beats: [
        {
          id: 'hook',
          label: 'Hook',
          time: '00:00',
          text: alt
            ? `I replaced 14 custom API wrappers with ${cleanTopic} — live demo first.`
            : `In 10 minutes you will run ${cleanTopic} locally with zero boilerplate.`
        },
        {
          id: 'stakes',
          label: 'Stakes',
          time: '00:25',
          text: 'Custom tool glue breaks across IDE upgrades and wastes context tokens.'
        },
        {
          id: 'steps',
          label: 'Build Steps',
          time: '01:30',
          text: 'Scaffold server, define strict input schemas, and wire stdio transport.'
        },
        {
          id: 'proof',
          label: 'Live Proof',
          time: '07:00',
          text: 'Run real agent tasks inside Claude Code and inspect latency side-by-side.'
        },
        {
          id: 'cta',
          label: 'Next Video CTA',
          time: '10:30',
          text: 'Grab the repo below and watch the local coding agent benchmark next.'
        }
      ]
    };
  },

  formatPlainText(script) {
    return (script?.beats || [])
      .map((b) => `[${b.time}] ${b.label}: ${b.text}`)
      .join('\n\n');
  }
};

export const StudioAdapter = {
  TYPES: ['All', 'Shorts Clip', 'B-Roll', 'Voiceover', 'Music', 'Motion Graphic'],

  getInitialAssets() {
    return [
      { id: 'st-1', videoId: 'vid-mcp-guide', videoTitle: 'MCP Server Architecture in 10 Minutes', type: 'Shorts Clip', title: '04:12 Stdio Config Fix Clip', spec: '00:48 · 9:16', status: 'Ready' },
      { id: 'st-2', videoId: 'vid-local-agents', videoTitle: 'I Replaced My Coding Workflow With Local AI Agents', type: 'B-Roll', title: 'M4 Max Terminal Token Speeds', spec: '00:22 · 4K60', status: 'Ready' },
      { id: 'st-3', videoId: 'vid-claude-rules', videoTitle: '5 Claude Code Rules That Cut Token Waste', type: 'Motion Graphic', title: 'Before / After Token Bar Callout', spec: '00:09 · SVG', status: 'Rendering' },
      { id: 'st-4', videoId: 'vid-m4-bench', videoTitle: 'Best Local Coding Models on M4 Max', type: 'Voiceover', title: 'Intro Benchmark Summary VO', spec: '00:34 · Clean', status: 'Ready' },
      { id: 'st-5', videoId: 'vid-mcp-guide', videoTitle: 'MCP Server Architecture in 10 Minutes', type: 'Music', title: 'Low-Pulse Synth Coding Bed', spec: '03:10 · -22 LUFS', status: 'Queued' },
      { id: 'st-6', videoId: 'vid-local-agents', videoTitle: 'I Replaced My Coding Workflow With Local AI Agents', type: 'Shorts Clip', title: '$0 Local Agent Overnight Run', spec: '00:56 · 9:16', status: 'Rendering' }
    ];
  }
};

export const AbTestsAdapter = {
  getInitialTests() {
    return [
      {
        id: 'ab-1',
        videoId: 'vid-local-agents',
        videoTitle: 'I Replaced My Coding Workflow With Local AI Agents',
        type: 'Title + Thumb',
        status: 'Completed',
        confidence: 96,
        lift: '+2.4% CTR',
        verdict: 'Winner',
        applied: true,
        variantA: { label: 'A: Local AI Coding Guide', ctr: 4.8 },
        variantB: { label: 'B: I Replaced Cloud Copilots', ctr: 7.2 }
      },
      {
        id: 'ab-2',
        videoId: 'vid-mcp-guide',
        videoTitle: 'MCP Server Architecture in 10 Minutes',
        type: 'Title',
        status: 'Running',
        confidence: 89,
        lift: '+1.9% CTR',
        verdict: 'Leading',
        applied: false,
        variantA: { label: 'A: MCP Server Guide', ctr: 3.4 },
        variantB: { label: 'B: Build an MCP Server in 10 Min', ctr: 5.3 }
      },
      {
        id: 'ab-3',
        videoId: 'vid-claude-rules',
        videoTitle: '5 Claude Code Rules That Cut Token Waste',
        type: 'Thumbnail',
        status: 'Running',
        confidence: 74,
        lift: '+0.8% CTR',
        verdict: 'Collecting',
        applied: false,
        variantA: { label: 'A: Dark Terminal Grid', ctr: 5.7 },
        variantB: { label: 'B: -60% Tokens Contrast Card', ctr: 6.5 }
      },
      {
        id: 'ab-4',
        videoId: 'vid-m4-bench',
        videoTitle: 'Best Local Coding Models on M4 Max',
        type: 'Title',
        status: 'Completed',
        confidence: 94,
        lift: '+1.6% CTR',
        verdict: 'Winner',
        applied: true,
        variantA: { label: 'A: M4 Max LLM Speeds', ctr: 4.9 },
        variantB: { label: 'B: Best Local Coding Models on M4 Max', ctr: 6.5 }
      }
    ];
  }
};

export const ChaptersAdapter = {
  getInitialByVideo() {
    return {
      'vid-mcp-guide': [
        { id: 'ch-1', time: '00:00', title: 'Live MCP Server Demo' },
        { id: 'ch-2', time: '01:15', title: 'Why Stdio Transport Matters' },
        { id: 'ch-3', time: '03:40', title: 'Define Typed Tool Schemas' },
        { id: 'ch-4', time: '06:50', title: 'Debug With MCP Inspector' },
        { id: 'ch-5', time: '09:10', title: 'Connect Claude Desktop Cleanly' }
      ],
      'vid-local-agents': [
        { id: 'ch-1', time: '00:00', title: 'Cloud Copilots vs Local Agents' },
        { id: 'ch-2', time: '02:10', title: 'Ollama + Qwen 14B Setup' },
        { id: 'ch-3', time: '05:45', title: 'Real Multi-File Refactor Test' },
        { id: 'ch-4', time: '11:20', title: 'Token Speed & Cost Breakdown' }
      ],
      'vid-claude-rules': [
        { id: 'ch-1', time: '00:00', title: 'Why Prompts Waste Context' },
        { id: 'ch-2', time: '02:05', title: 'Rule 1: Read-Before-Edit Scoping' },
        { id: 'ch-3', time: '05:30', title: 'Rule 3: Single-Module Test Loops' },
        { id: 'ch-4', time: '08:45', title: 'Subagent Guardrails Summary' }
      ],
      'vid-m4-bench': [
        { id: 'ch-1', time: '00:00', title: 'M4 Max Memory Bandwidth Setup' },
        { id: 'ch-2', time: '03:20', title: 'Qwen 14B vs 32B Tok/s' },
        { id: 'ch-3', time: '08:15', title: 'Real IDE + Docker Load Test' },
        { id: 'ch-4', time: '12:00', title: 'Recommended Daily Model' }
      ]
    };
  },

  autoGenerateForVideo(videoId) {
    const base = this.getInitialByVideo()[videoId] || this.getInitialByVideo()['vid-mcp-guide'];
    return base.map((row) => ({ ...row }));
  },

  formatBlock(chapters = []) {
    return chapters
      .filter((c) => c.time.trim() || c.title.trim())
      .map((c) => `${c.time.trim() || '00:00'} ${c.title.trim()}`)
      .join('\n');
  }
};

export const TranscriptsAdapter = {
  getByVideo() {
    return {
      'vid-mcp-guide': [
        { id: 'tr-1', time: '00:00', text: 'Watch Claude read a live local database through one MCP server in nine seconds.', highlight: true },
        { id: 'tr-2', time: '00:18', text: 'Instead of copying glue scripts into every client, MCP standardizes tools and resources.', highlight: false },
        { id: 'tr-3', time: '04:12', text: 'Use your absolute uv binary path inside claude_desktop_config.json to avoid ENOENT errors.', highlight: true },
        { id: 'tr-4', time: '06:50', text: 'Always verify every tool schema inside MCP Inspector before opening your IDE.', highlight: true },
        { id: 'tr-5', time: '09:15', text: 'Keep resources strictly read-only so agent side effects stay predictable.', highlight: false }
      ],
      'vid-local-agents': [
        { id: 'tr-1', time: '00:00', text: 'I ran local AI coding agents for seven days with zero cloud API spend.', highlight: true },
        { id: 'tr-2', time: '02:15', text: 'Qwen 2.5 Coder 14B Q4_K_M hits forty tokens per second on 32GB unified memory.', highlight: true },
        { id: 'tr-3', time: '06:10', text: 'Cap context at sixteen thousand tokens so Xcode and Docker never trigger swap.', highlight: false },
        { id: 'tr-4', time: '11:20', text: 'Pre-commit typechecks caught eighty percent of broken agent imports before CI.', highlight: true }
      ],
      'vid-claude-rules': [
        { id: 'tr-1', time: '00:00', text: 'Five short CLAUDE.md rules cut our daily monorepo token waste by sixty percent.', highlight: true },
        { id: 'tr-2', time: '02:10', text: 'Scope subagents to read-only file searches and pass only changed line ranges.', highlight: true },
        { id: 'tr-3', time: '06:40', text: 'Keep every rule file under sixty lines so instructions never get buried.', highlight: false }
      ],
      'vid-m4-bench': [
        { id: 'tr-1', time: '00:00', text: 'Testing seven quantized coding models on M4 Max under real daily developer load.', highlight: true },
        { id: 'tr-2', time: '04:05', text: 'Metal offload holds steady throughput even with VS Code and containers running.', highlight: false },
        { id: 'tr-3', time: '10:30', text: 'For tool calling accuracy per watt, 14B Q4_K_M wins the daily driver spot.', highlight: true }
      ]
    };
  },

  formatTranscript(lines = []) {
    return lines.map((l) => `[${l.time}] ${l.text}`).join('\n');
  },

  formatSrt(lines = []) {
    return lines
      .map((l, idx) => `${idx + 1}\n00:${l.time},000 --> 00:${l.time},500\n${l.text}`)
      .join('\n\n');
  }
};

export const SocialOutliersAdapter = {
  getItems() {
    return [
      {
        id: 'soc-1',
        platform: 'TikTok',
        handle: '@localai.clips',
        title: '9-Second Local Postgres MCP Query',
        hook: 'Watch Claude read my local database with zero cloud keys.',
        metric: '9.4× · 640K',
        reason: 'Terminal proof at 00:01 drives 78% 3-second hold.',
        sound: 'Clean Pulse Loop'
      },
      {
        id: 'soc-2',
        platform: 'Instagram',
        handle: '@devstack.reels',
        title: '32GB Mac vs Paid Coding APIs',
        hook: 'Can a 14B local model beat cloud copilots offline?',
        metric: '7.1× · 410K',
        reason: 'Split-screen cost meter sparks strong saves.',
        sound: 'Minimal Tech Tick'
      },
      {
        id: 'soc-3',
        platform: 'Sounds',
        handle: 'Trending Audio',
        title: 'Clean Pulse Loop (118 BPM)',
        hook: 'Soft synth under voiceover keeps code demos crisp.',
        metric: '+210% uses',
        reason: 'Top dev creators pair it with screen captures.',
        sound: 'Clean Pulse Loop'
      },
      {
        id: 'soc-4',
        platform: 'TikTok',
        handle: '@shipfast.dev',
        title: '12-Line CLAUDE.md Rule Trick',
        hook: 'Cut your AI coding token bill in half with 12 lines.',
        metric: '6.8× · 325K',
        reason: 'Concrete line-count promise triggers shares.',
        sound: 'Soft Focus Beat'
      },
      {
        id: 'soc-5',
        platform: 'Instagram',
        handle: '@silicon.shorts',
        title: 'MCP Inspector Debugging in 30s',
        hook: 'Stop guessing why your MCP server hangs on boot.',
        metric: '5.5× · 215K',
        reason: 'Quick fix reel captures high bookmark rate.',
        sound: 'Minimal Tech Tick'
      },
      {
        id: 'soc-6',
        platform: 'Sounds',
        handle: 'Trending Audio',
        title: 'Soft Focus Beat (Lo-Fi)',
        hook: 'Steady background pulse for benchmark overlays.',
        metric: '+145% uses',
        reason: 'Zero vocals so tutorial narration stays clear.',
        sound: 'Soft Focus Beat'
      }
    ];
  }
};

export const SchedulerAdapter = {
  PLATFORMS: ['YouTube Shorts', 'TikTok', 'Instagram Reels'],
  SLOTS: ['Next peak window', '+1 day peak', '+3 days peak', 'Save as draft'],

  getAccounts() {
    return [
      { id: 'acc-yt', platform: 'YouTube Shorts', handle: '@creatorlab', status: 'Demo Linked' },
      { id: 'acc-tt', platform: 'TikTok', handle: '@creatorlab.ai', status: 'Demo Linked' },
      { id: 'acc-ig', platform: 'Instagram Reels', handle: '@creatorlab.dev', status: 'Demo Linked' }
    ];
  },

  getInitialPosts() {
    return [
      {
        id: 'sch-1',
        platforms: ['YouTube Shorts', 'TikTok'],
        caption: 'Build an MCP server in 10 minutes — live Postgres query demo.',
        slot: 'Next peak window',
        status: 'Scheduled'
      },
      {
        id: 'sch-2',
        platforms: ['Instagram Reels'],
        caption: '14B vs 32B Qwen Coder on 32GB M4 MacBook Pro.',
        slot: '+1 day peak',
        status: 'Scheduled'
      },
      {
        id: 'sch-3',
        platforms: ['YouTube Shorts', 'TikTok', 'Instagram Reels'],
        caption: '5 CLAUDE.md rules that cut monorepo token waste by 60%.',
        slot: 'Save as draft',
        status: 'Draft'
      }
    ];
  }
};

export const ChangeHistoryAdapter = {
  getInitialLogs() {
    return [
      {
        id: 'chg-1',
        videoId: 'vid-local-agents',
        videoTitle: 'I Replaced My Coding Workflow With Local AI Agents',
        type: 'Title',
        lift: '+2.4% CTR',
        verdict: 'Lifted',
        when: '2 days ago',
        before: 'Local AI Coding Guide',
        after: 'I Replaced My Coding Workflow With Local AI Agents'
      },
      {
        id: 'chg-2',
        videoId: 'vid-claude-rules',
        videoTitle: '5 Claude Code Rules That Cut Token Waste',
        type: 'Thumbnail',
        lift: '+1.5% CTR',
        verdict: 'Lifted',
        when: '4 days ago',
        before: 'Dense IDE screenshot',
        after: '-60% TOKENS high-contrast card'
      },
      {
        id: 'chg-3',
        videoId: 'vid-mcp-guide',
        videoTitle: 'MCP Server Architecture in 10 Minutes',
        type: 'Chapters',
        lift: '+00:42 AVD',
        verdict: 'Lifted',
        when: '6 days ago',
        before: 'No description timestamps',
        after: '5 keyword-matched 00:00 chapters'
      },
      {
        id: 'chg-4',
        videoId: 'vid-m4-bench',
        videoTitle: 'Best Local Coding Models on M4 Max',
        type: 'SEO',
        lift: '+31% Search',
        verdict: 'Lifted',
        when: '9 days ago',
        before: 'Generic tags only',
        after: 'Front-loaded m4 mac local llm in lead lines'
      },
      {
        id: 'chg-5',
        videoId: 'vid-mcp-guide',
        videoTitle: 'MCP Server Architecture in 10 Minutes',
        type: 'Title',
        lift: 'Pending',
        verdict: 'Tracking',
        when: '1d ago',
        before: 'MCP Server Guide',
        after: 'Build an MCP Server in 10 Minutes'
      },
      {
        id: 'chg-6',
        videoId: 'vid-local-agents',
        videoTitle: 'I Replaced My Coding Workflow With Local AI Agents',
        type: 'SEO',
        lift: '-0.2% CTR',
        verdict: 'Reverted',
        when: '12 days ago',
        before: '3 concise tags',
        after: 'Restored original hook description'
      }
    ];
  }
};
