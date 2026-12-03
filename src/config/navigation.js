export const NAV_GROUPS = [
  {
    id: 'today-group',
    label: 'Today',
    items: [
      {
        id: 'today',
        label: 'Today',
        icon: 'flame',
        groupLabel: 'Today'
      }
    ]
  },
  {
    id: 'research',
    label: 'Research',
    items: [
      {
        id: 'keywords',
        label: 'Keywords',
        icon: 'search',
        groupLabel: 'Research'
      },
      {
        id: 'outliers',
        label: 'Outliers',
        icon: 'zap',
        groupLabel: 'Research'
      },
      {
        id: 'trending',
        label: 'Trending',
        icon: 'trending-up',
        groupLabel: 'Research'
      },
      {
        id: 'competitors',
        label: 'Competitors',
        icon: 'target',
        groupLabel: 'Research'
      },
      {
        id: 'similar-channels',
        label: 'Similar Channels',
        icon: 'compass',
        groupLabel: 'Research'
      }
    ]
  },
  {
    id: 'create',
    label: 'Create',
    items: [
      {
        id: 'ideas',
        label: 'Daily Ideas',
        icon: 'lightbulb',
        groupLabel: 'Create'
      },
      {
        id: 'ai-coach',
        label: 'AI Coach',
        icon: 'sparkles',
        groupLabel: 'Create'
      },
      {
        id: 'titles',
        label: 'Titles',
        icon: 'type',
        groupLabel: 'Create'
      },
      {
        id: 'thumbnails',
        label: 'Thumbnails',
        icon: 'image',
        groupLabel: 'Create'
      },
      {
        id: 'scripts',
        label: 'Scripts',
        icon: 'file-text',
        groupLabel: 'Create'
      },
      {
        id: 'studio',
        label: 'Video & Asset Studio',
        icon: 'clapperboard',
        groupLabel: 'Create'
      }
    ]
  },
  {
    id: 'optimize',
    label: 'Optimize',
    items: [
      {
        id: 'video-seo',
        label: 'Video SEO',
        icon: 'sliders-horizontal',
        groupLabel: 'Optimize'
      },
      {
        id: 'chapters',
        label: 'Auto Chapters',
        icon: 'list-ordered',
        groupLabel: 'Optimize'
      },
      {
        id: 'transcripts',
        label: 'Transcripts',
        icon: 'scroll-text',
        groupLabel: 'Optimize'
      },
      {
        id: 'ab-tests',
        label: 'A/B Tests',
        icon: 'flask-conical',
        groupLabel: 'Optimize'
      }
    ]
  },
  {
    id: 'grow',
    label: 'Grow',
    items: [
      {
        id: 'analytics',
        label: 'Channel Analytics',
        icon: 'bar-chart-3',
        groupLabel: 'Grow'
      },
      {
        id: 'subscribers',
        label: 'Subscribers',
        icon: 'users',
        groupLabel: 'Grow'
      },
      {
        id: 'earnings',
        label: 'Earnings',
        icon: 'dollar-sign',
        groupLabel: 'Grow'
      }
    ]
  },
  {
    id: 'social',
    label: 'Social',
    items: [
      {
        id: 'comments',
        label: 'Comments',
        icon: 'message-square',
        groupLabel: 'Social'
      },
      {
        id: 'social-outliers',
        label: 'TikTok & IG',
        icon: 'smartphone',
        groupLabel: 'Social',
        requiresProvider: 'social'
      },
      {
        id: 'scheduler',
        label: 'Post Scheduler',
        icon: 'calendar-clock',
        groupLabel: 'Social',
        requiresProvider: 'social'
      }
    ]
  },
  {
    id: 'library',
    label: 'Library',
    items: [
      {
        id: 'bookmarks',
        label: 'Bookmarks',
        icon: 'bookmark',
        groupLabel: 'Library'
      },
      {
        id: 'change-history',
        label: 'Change History',
        icon: 'history',
        groupLabel: 'Library'
      }
    ]
  },
  {
    id: 'settings-group',
    label: 'Settings',
    items: [
      {
        id: 'settings',
        label: 'Settings',
        icon: 'settings',
        groupLabel: 'Settings'
      }
    ]
  }
];

export function getVisibleNavGroups(providers = {}) {
  const socialConnected = Boolean(providers?.social?.connected);
  return NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((item) => {
      if (item.requiresProvider === 'social') return socialConnected;
      return true;
    })
  })).filter((g) => g.items.length > 0);
}

export const ROUTES = NAV_GROUPS.flatMap((g) => g.items);

export function findRoute(id) {
  return ROUTES.find((r) => r.id === id) || ROUTES[0];
}
