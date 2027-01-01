/**
 * Curated + Future-Automated GitHub Sync Engine.
 * Preserves ONLY the curated flagship projects (1-2 best per domain) while
 * automatically adding any NEW repository created in the future (or any repo
 * tagged with topic `portfolio` or `featured`) + live-updating stars/skills.
 */

const CACHE_TTL_MS = 15 * 60 * 1000;
const IGNORED_REPOS = new Set(['portfolio', 'lpu_javadsa_stp25']);
const BASELINE_CUTOFF_DATE = '2026-12-14';

export function classifyRepo(repo) {
  const text = `${repo.name} ${repo.description || ''} ${(repo.topics || []).join(' ')}`.toLowerCase();
  if (/(fortress|fincore|qa|sdet|playwright|testing|ledger|gigledger)/.test(text)) return 'RELIABILITY';
  if (/(rag|agent|langgraph|llm|vapi|voice|boardroom|verdict)/.test(text)) return 'AI & AGENTS';
  if (/(pulse|analytics|factorypulse|bidwatch|waterprint|supplyguard|supply-chain|ghg|mobility|rating|spark|forest-fire|data|etl|vlm|medtwin|fraud|predict|ml|nearmiss|guardian)/.test(text)) return 'DATA & ML';
  return 'CORE SYSTEMS';
}

export async function loadDynamicPortfolio(onLiveUpdate) {
  const resp = await fetch('./data/portfolio-data.json', { cache: 'no-store' });
  const baseData = await resp.json();
  const username = baseData.githubUsername;
  const cacheKey = `gh_curated_sync_v6_${username}`;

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

    const baseById = new Map(baseData.projects.map((p, i) => [p.id.toLowerCase(), { ...p, _order: i }]));
    const autoSkills = new Map();
    const merged = [];
    let newDetectedCount = 0;

    for (const r of liveRepos) {
      if (r.archived || r.name.toLowerCase() === username.toLowerCase() || IGNORED_REPOS.has(r.name.toLowerCase())) {
        continue;
      }

      const lang = r.language || 'Multi-Stack';
      const topics = Array.isArray(r.topics) ? r.topics : [];
      const seenRepoTags = new Set();
      for (const s of [...(lang !== 'Multi-Stack' ? [lang] : []), ...topics]) {
        const key = String(s).trim().toLowerCase();
        if (key && !seenRepoTags.has(key)) {
          seenRepoTags.add(key);
          autoSkills.set(key, (autoSkills.get(key) || 0) + 1);
        }
      }

      const existing = baseById.get(r.name.toLowerCase());
      const createdDate = (r.created_at || '').slice(0, 10);
      const hasOptInTopic = topics.some((t) => ['portfolio', 'featured', 'flagship'].includes(String(t).toLowerCase()));
      const isFutureNewProject = createdDate >= BASELINE_CUTOFF_DATE;

      if (existing) {
        merged.push({
          ...existing,
          description: r.description || existing.description,
          stars: r.stargazers_count ?? existing.stars,
          liveUrl: r.homepage || existing.liveUrl,
          topics: topics.length ? topics : existing.topics,
          updatedAt: (r.updated_at || existing.updatedAt || '').slice(0, 10),
        });
      } else if (hasOptInTopic || isFutureNewProject) {
        newDetectedCount += 1;
        const cat = classifyRepo(r);
        merged.push({
          id: r.name,
          title: r.name.replace(/[-_]/g, ' ').toUpperCase(),
          repoName: r.name,
          category: cat,
          featured: true,
          image: '',
          metric: lang !== 'Multi-Stack' ? `${lang} · New System` : 'New Engineered System',
          accent: cat === 'CORE SYSTEMS' ? 'lime' : cat === 'DATA & ML' ? 'mint' : 'gold',
          description: r.description || `${r.name} — newly shipped engineering project.`,
          highlights: [r.description || `Auto-discovered live from github.com/${username}/${r.name}.`],
          stack: [...(lang !== 'Multi-Stack' ? [lang] : []), ...topics.slice(0, 5).map((t) => t.toUpperCase())],
          language: lang,
          topics,
          stars: r.stargazers_count || 0,
          repoUrl: r.html_url,
          liveUrl: r.homepage || '',
          updatedAt: (r.updated_at || '').slice(0, 10),
          isLiveSynced: true,
        });
      }
    }

    const curated = merged.filter((p) => !p.isLiveSynced).sort((a, b) => (a._order ?? 999) - (b._order ?? 999));
    const newlyBuilt = merged.filter((p) => p.isLiveSynced).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));

    for (const p of baseData.projects) {
      const pid = p.id.toLowerCase();
      if (!newlyBuilt.some((c) => c.id.toLowerCase() === pid) && !curated.some((c) => c.id.toLowerCase() === pid)) {
        curated.push(p);
      }
    }

    const seenIds = new Set();
    const finalProjects = [...newlyBuilt, ...curated].filter((p) => {
      const k = p.id.toLowerCase();
      if (seenIds.has(k)) return false;
      seenIds.add(k);
      return true;
    });

    return {
      ...baseData,
      projects: finalProjects,
      autoDetectedSkills: Array.from(autoSkills.entries()).sort((a, b) => b[1] - a[1]),
      liveSyncMeta: {
        syncedAt: new Date().toISOString(),
        newReposDetected: newDetectedCount,
        curatedCount: finalProjects.length,
        totalPublicRepos: liveRepos.filter((r) => !r.archived).length,
      },
      stats: {
        ...baseData.stats,
        curatedCount: finalProjects.length,
        liveApps: finalProjects.filter((p) => Boolean(p.liveUrl)).length,
      },
    };
  } catch {
    return null;
  }
}
