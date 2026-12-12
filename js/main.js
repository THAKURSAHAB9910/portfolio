import { loadDynamicPortfolio } from './github-sync.js';

let portfolioData = null;
let activeCategory = 'ALL';
let searchQuery = '';
let forceSyncFn = null;

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderAll(data) {
  portfolioData = data;

  // Profile & Hero telemetry
  const taglineEl = document.getElementById('hero-tagline');
  if (taglineEl && data.profile?.tagline) taglineEl.textContent = data.profile.tagline;

  document.getElementById('hero-stat-repos').textContent = data.stats.publicRepos;
  document.getElementById('hero-stat-live').textContent = data.stats.liveApps;
  document.getElementById('gold-repo-count').textContent = data.stats.publicRepos;

  if (data.liveSyncMeta) {
    const syncText = data.liveSyncMeta.newReposDetected > 0
      ? `LIVE +${data.liveSyncMeta.newReposDetected} NEW`
      : `LIVE (${data.liveSyncMeta.liveRepoCount})`;
    document.getElementById('live-sync-label').textContent = syncText;
    document.getElementById('footer-sync-stamp').textContent =
      `LIVE SYNCED ${new Date(data.liveSyncMeta.syncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  } else if (data.generatedAt) {
    document.getElementById('footer-sync-stamp').textContent = `SNAPSHOT: ${data.generatedAt.slice(0, 10)}`;
  }

  // Stack Rows
  const stackEl = document.getElementById('stack-rows');
  stackEl.innerHTML = (data.skillBands || []).map((band) => `
    <div class="stack-row">
      <div class="stack-row-left">
        <span class="stack-idx">${esc(band.index)}</span>
        <div>
          <h3>${esc(band.title)}</h3>
          <p>${esc(band.summary)}</p>
        </div>
      </div>
      <div class="stack-pills">
        ${(band.pills || []).map((pill) => `<span class="stack-pill">${esc(pill)}</span>`).join('')}
      </div>
    </div>
  `).join('');

  // Auto-Detected GitHub Topics & Languages
  const autoSkills = data.autoDetectedSkills || [];
  document.getElementById('auto-skill-count').textContent = `${autoSkills.length} TAGS INDEXED FROM REPOS`;
  document.getElementById('auto-skills-cloud').innerHTML = autoSkills.slice(0, 28).map(([name, count]) =>
    `<span class="auto-tag">${esc(name.toUpperCase())}<em>×${count}</em></span>`
  ).join('');

  // Credentials
  document.getElementById('cred-list').innerHTML = (data.credentials || []).map((c) => `
    <article class="cred-item">
      <div class="cred-top">
        <span class="cred-pill">${esc(c.type)}</span>
        <span>${esc(c.issuer)} · ${esc(c.date)}</span>
      </div>
      <h4>${esc(c.title)}</h4>
      <p>${esc(c.detail)}</p>
    </article>
  `).join('');

  // Achievements & Education
  document.getElementById('ach-list').innerHTML = (data.achievements || []).map((a) => `
    <article class="ach-item">
      <div class="ach-badge">${esc(a.badge)}</div>
      <div>
        <h4>${esc(a.title)}</h4>
        <p>${esc(a.date)} — ${esc(a.detail)}</p>
      </div>
    </article>
  `).join('');

  document.getElementById('edu-box').innerHTML = `
    <div class="sub-mono-head" style="margin-bottom:6px">ACADEMIC FOUNDATION</div>
    ${(data.profile.education || []).map((e) => `
      <div class="edu-row">
        <strong>${esc(e.institution)} — ${esc(e.score)}</strong>
        <span>${esc(e.degree)} (${esc(e.period)})</span>
      </div>
    `).join('')}
  `;

  // Resumes
  document.getElementById('resume-buttons').innerHTML = (data.resumes || []).map((r) => `
    <a href="./${esc(r.file)}" download="${esc(r.filename)}" class="resume-dl-btn">
      ↓ ${esc(r.role.toUpperCase())}
    </a>
  `).join('');

  renderWork();
}

function getFilteredProjects() {
  if (!portfolioData) return [];
  return portfolioData.projects.filter((p) => {
    const matchCat = activeCategory === 'ALL' || p.category === activeCategory;
    const q = searchQuery.trim().toLowerCase();
    const matchSearch = !q || [p.title, p.repoName, p.description, ...(p.stack || []), ...(p.topics || [])]
      .join(' ').toLowerCase().includes(q);
    return matchCat && matchSearch;
  });
}

function renderWork() {
  const list = getFilteredProjects();
  const tones = ['tone-lime', 'tone-mint', 'tone-gold', 'tone-cream'];

  // Sideways card track: featured first or top 12 matching
  const trackItems = list.slice(0, 12);
  const trackEl = document.getElementById('work-track');
  trackEl.innerHTML = trackItems.map((p, idx) => {
    const tone = tones[idx % tones.length];
    const num = String(idx + 1).padStart(2, '0');
    return `
      <article class="work-card ${tone}" data-project-id="${esc(p.id)}">
        <div>
          <div class="wc-top">
            <span>#${num} — ${esc((p.updatedAt || '2026').slice(0, 4))} · ${esc(p.category.toUpperCase())}</span>
            ${p.isLiveSynced ? '<span class="wc-live-tag">NEW SYNC</span>' : (p.liveUrl ? '<span class="wc-live-tag">LIVE DEMO</span>' : '')}
          </div>
          <h3 class="wc-title">${esc(p.title)}</h3>
          <div class="wc-metric">${esc(p.metric)}</div>
          <p class="wc-desc">${esc(p.description)}</p>
        </div>
        <div class="wc-foot">
          <span>${esc((p.stack || []).slice(0, 3).join(' · '))}</span>
          <div class="wc-actions">
            <a href="${esc(p.repoUrl)}" target="_blank" rel="noopener">CODE ↗</a>
            ${p.liveUrl ? `<a href="${esc(p.liveUrl)}" target="_blank" rel="noopener">LIVE ↗</a>` : ''}
          </div>
        </div>
      </article>
    `;
  }).join('') || '<p class="mono-meta" style="padding:20px">No matching projects found.</p>';

  // Pagination dots
  document.getElementById('track-dots').innerHTML = trackItems.slice(0, 8).map((_, idx) =>
    `<span class="track-dot ${idx === 0 ? 'active' : ''}"></span>`
  ).join('');

  document.getElementById('work-count-label').textContent =
    `SHOWING ${list.length} OF ${portfolioData.projects.length} SYNCED REPOSITORIES`;

  // Complete Index Grid
  document.getElementById('repo-index-grid').innerHTML = list.map((p) => `
    <article class="repo-mini-card" data-project-id="${esc(p.id)}">
      <div>
        <div class="rmc-head">
          <span>${esc(p.category.toUpperCase())}</span>
          <span>${esc(p.language)}</span>
        </div>
        <h4 class="rmc-title">${esc(p.title)}</h4>
        <p class="rmc-desc">${esc(p.description)}</p>
      </div>
      <div class="rmc-links">
        <span>${esc(p.metric)}</span>
        <span>INSPECT →</span>
      </div>
    </article>
  `).join('');

  document.querySelectorAll('[data-project-id]').forEach((card) => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('a')) return;
      openProjectModal(card.dataset.projectId);
    });
  });
}

function openProjectModal(projectId) {
  const proj = portfolioData?.projects.find((p) => p.id === projectId);
  if (!proj) return;
  document.getElementById('m-category').textContent = `${proj.category.toUpperCase()} · UPDATED ${proj.updatedAt || '2026'}`;
  document.getElementById('m-title').textContent = proj.title;
  document.getElementById('m-metric').textContent = proj.metric || proj.language;
  document.getElementById('m-desc').textContent = proj.description;
  document.getElementById('m-highlights').innerHTML = (proj.highlights || []).map((h) => `<li>${esc(h)}</li>`).join('');
  document.getElementById('m-stack').innerHTML = (proj.stack || []).map((s) => `<span class="stack-pill">${esc(s)}</span>`).join('');
  document.getElementById('m-github').href = proj.repoUrl;
  const liveBtn = document.getElementById('m-live');
  if (proj.liveUrl) {
    liveBtn.href = proj.liveUrl;
    liveBtn.style.display = 'inline-flex';
  } else {
    liveBtn.style.display = 'none';
  }
  const modal = document.getElementById('project-modal');
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
}

function initInteractions() {
  // Filters
  document.querySelectorAll('#role-pills .role-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#role-pills .role-pill').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeCategory = btn.dataset.cat;
      renderWork();
    });
  });

  document.getElementById('project-search').addEventListener('input', (e) => {
    searchQuery = e.target.value;
    renderWork();
  });

  // Sideways scroll buttons + dot sync
  const track = document.getElementById('work-track');
  document.getElementById('track-prev').addEventListener('click', () => track.scrollBy({ left: -430, behavior: 'smooth' }));
  document.getElementById('track-next').addEventListener('click', () => track.scrollBy({ left: 430, behavior: 'smooth' }));
  track.addEventListener('scroll', () => {
    const dots = document.querySelectorAll('#track-dots .track-dot');
    if (!dots.length) return;
    const idx = Math.min(dots.length - 1, Math.round(track.scrollLeft / 428));
    dots.forEach((d, i) => d.classList.toggle('active', i === idx));
  });

  // Manual Live Sync button
  document.getElementById('force-sync-btn').addEventListener('click', async () => {
    const btn = document.getElementById('force-sync-btn');
    btn.textContent = '↻ SYNCING...';
    if (forceSyncFn) {
      const updated = await forceSyncFn();
      if (updated) renderAll(updated);
    }
    btn.textContent = '✓ SYNCED';
    setTimeout(() => { btn.textContent = '↻ SYNC GITHUB NOW'; }, 1800);
  });

  // Modal close
  const modal = document.getElementById('project-modal');
  document.getElementById('m-close').addEventListener('click', () => modal.classList.remove('open'));
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.classList.remove('open'); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') modal.classList.remove('open'); });

  // Resume quick jump
  ['open-resumes-btn', 'hero-resume-btn'].forEach((id) => {
    document.getElementById(id)?.addEventListener('click', () => {
      document.getElementById('resumes')?.scrollIntoView({ behavior: 'smooth' });
    });
  });

  // Mobile drawer
  const mobileBtn = document.getElementById('mobile-menu-btn');
  const mobileDrawer = document.getElementById('mobile-drawer');
  mobileBtn?.addEventListener('click', () => mobileDrawer.classList.toggle('open'));
  document.querySelectorAll('.mobile-link').forEach((a) => a.addEventListener('click', () => mobileDrawer.classList.remove('open')));

  // Scroll Progress & Scrollspy
  const progressBar = document.getElementById('scroll-progress-bar');
  const sections = ['stack', 'impact', 'work', 'credentials', 'process']
    .map((id) => document.getElementById(id))
    .filter(Boolean);

  window.addEventListener('scroll', () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    if (max > 0) progressBar.style.width = `${(window.scrollY / max) * 100}%`;

    const scrollPos = window.scrollY + 140;
    let activeId = '';
    for (const sec of sections) {
      if (sec.offsetTop <= scrollPos) activeId = sec.id;
    }
    document.querySelectorAll('.nav-link').forEach((link) => {
      link.classList.toggle('active', link.dataset.section === activeId);
    });
  }, { passive: true });
}

function initAnimations() {
  if (!window.gsap) return;
  gsap.registerPlugin(ScrollTrigger);

  gsap.from('.hero-wordmark .word-inner', {
    y: '110%',
    duration: 0.9,
    stagger: 0.14,
    ease: 'power4.out',
  });
  gsap.from('.hero-dossier-card', {
    x: 36,
    opacity: 0,
    duration: 0.9,
    delay: 0.2,
    ease: 'power3.out',
  });

  gsap.from('.manifesto-title mark', {
    scaleX: 0.65,
    opacity: 0,
    stagger: 0.12,
    duration: 0.55,
    ease: 'power3.out',
    scrollTrigger: { trigger: '.manifesto-band', start: 'top 95%', once: true },
  });

  gsap.from('.proc-step', {
    y: 18,
    opacity: 0,
    stagger: 0.08,
    duration: 0.45,
    scrollTrigger: { trigger: '.process-grid', start: 'top 96%', once: true },
  });

  document.querySelectorAll('.count-up').forEach((el) => {
    const target = Number(el.dataset.target || 0);
    const suffix = el.dataset.suffix || '';
    const counter = { val: 0 };
    gsap.to(counter, {
      val: target,
      duration: 0.9,
      ease: 'power2.out',
      scrollTrigger: { trigger: '#gold-stat-strip', start: 'top 96%', once: true },
      onUpdate: () => {
        el.textContent = `${Math.round(counter.val)}${suffix}`;
      },
    });
  });
  ScrollTrigger.refresh();
}

(async function boot() {
  initInteractions();
  const { baseData, forceSync } = await loadDynamicPortfolio((updated) => {
    renderAll(updated);
  });
  forceSyncFn = forceSync;
  renderAll(baseData);
  initAnimations();
})();
