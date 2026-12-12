/**
 * Real-time client-side GitHub auto-sync + fallback snapshot hydration.
 * Immediately renders pre-synced data/portfolio-data.json, then checks GitHub REST API
 * so newly pushed repositories, topics, live demo URLs, and derived skills appear
 * automatically on the portfolio even before the scheduled Actions cron runs.
 */

const CACHE_TTL_MS = 15 * 60 * 1000;
const IGNORED_REPOS = new Set(['portfolio', 'lpu_javadsa_stp25']);

export function classifyRepo(repo) {
  const text = `${repo.name} ${repo.description || ''} ${(repo.topics || []).join(' ')}`.toLowerCase();
  if (/(fortress|fincore|qa|sdet|playwright|testing)/.test(text)) return 'QA / SDET';
  if (/(rag|agent|langgraph|llm|vapi|voice|vlm|medtwin|boardroom|verdict|fraud|predict|ml|ai|vision|conveyor|oracle|beltsense|aether|causal|fitflow|recommender|nearmiss|talent)/.test(text)) return 'AI / ML & GenAI';
  if (/(pulse|analytics|ledger|gigledger|factorypulse|bidwatch|waterprint|supplyguard|supply-chain|ghg|mobility|rating|spark|forest-fire|data|etl)/.test(text)) return 'Data & BI';
  return 'Software Dev';
}

export async function loadDynamicPortfolio(onLiveUpdate) {
  const resp = await fetch('./data/portfolio-data.json', { cache: 'no-store' });
  const baseData = await resp.json();
  const username = baseData.githubUsername;
  const cacheKey = `gh_portfolio_cache_v2_${username}`;

  // Background or cached GitHub REST sync
  syncWithGitHub(username, baseData, cacheKey, false).then((updated) => {
    if (updated && typeof onLiveUpdate === 'function') {
      onLiveUpdate(updated);
    }
  }).catch(() => {});

  return {
    baseData,
    forceSync: () => syncWithGitHub(username, baseData, cacheKey, true),
  };
}

async function syncWithGitHub(username, baseData, cacheKey, bypassCache) {
  try {
    let liveRepos = null;
    if (!bypassCache) {
      const cachedRaw = localStorage.getItem(cacheKey);
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw);
        if (Date.now() - parsed.ts < CACHE_TTL_MS && Array.isArray(parsed.repos)) {
          liveRepos = parsed.repos;
        }
      }
    }

    if (!liveRepos) {
      const ghResp = await fetch(`https://api.github.com/users/${username}/repos?per_page=100&sort=updated`, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (!ghResp.ok) return null;
      liveRepos = await ghResp.json();
      localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), repos: liveRepos }));
    }

    const baseById = new Map(baseData.projects.map((p, i) => [p.id, { ...p, _order: i }]));
    const autoSkills = new Map();
    const merged = [];
    let newDetectedCount = 0;

    for (const r of liveRepos) {
      if (r.archived || r.name.toLowerCase() === username.toLowerCase() || IGNORED_REPOS.has(r.name.toLowerCase())) {
        continue;
      }
      const existing = baseById.get(r.name);
      const lang = r.language || existing?.language || 'Multi-Stack';
      const topics = Array.isArray(r.topics) ? r.topics : [];

      const seenRepoTags = new Set();
      for (const s of [...(lang !== 'Multi-Stack' ? [lang] : []), ...topics]) {
        const key = String(s).trim().toLowerCase();
        if (key && !seenRepoTags.has(key)) {
          seenRepoTags.add(key);
          autoSkills.set(key, (autoSkills.get(key) || 0) + 1);
        }
      }

      if (existing) {
        merged.push({
          ...existing,
          description: r.description || existing.description,
          stars: r.stargazers_count ?? existing.stars,
          liveUrl: r.homepage || existing.liveUrl,
          topics: topics.length ? topics : existing.topics,
          updatedAt: (r.updated_at || existing.updatedAt || '').slice(0, 10),
        });
      } else {
        newDetectedCount += 1;
        const cat = classifyRepo(r);
        merged.push({
          id: r.name,
          title: r.name.replace(/[-_]/g, ' ').toUpperCase(),
          repoName: r.name,
          category: cat,
          featured: false,
          metric: lang !== 'Multi-Stack' ? `${lang} · New GitHub Repo` : 'Live GitHub Sync',
          accent: cat === 'Software Dev' ? 'lime' : cat === 'Data & BI' ? 'mint' : 'gold',
          description: r.description || `${r.name} — newly synced repository from GitHub.`,
          highlights: [r.description || `Auto-discovered live from github.com/${username}/${r.name}.`],
          stack: [...(lang !== 'Multi-Stack' ? [lang] : []), ...topics.slice(0, 6).map((t) => t.toUpperCase())],
          language: lang,
          topics,
          stars: r.stargazers_count || 0,
          repoUrl: r.html_url,
          liveUrl: r.homepage || '',
          updatedAt: (r.updated_at || '').slice(0, 10),
          createdAt: (r.created_at || '').slice(0, 10),
          isLiveSynced: true,
        });
      }
    }

    const featured = merged.filter((p) => p.featured).sort((a, b) => (a._order ?? 999) - (b._order ?? 999));
    const others = merged.filter((p) => !p.featured).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));

    return {
      ...baseData,
      projects: [...featured, ...others],
      autoDetectedSkills: Array.from(autoSkills.entries()).sort((a, b) => b[1] - a[1]),
      liveSyncMeta: {
        syncedAt: new Date().toISOString(),
        newReposDetected: newDetectedCount,
        liveRepoCount: merged.length,
      },
      stats: {
        ...baseData.stats,
        publicRepos: merged.length,
        liveApps: merged.filter((p) => Boolean(p.liveUrl)).length,
      },
    };
  } catch {
    return null;
  }
}
