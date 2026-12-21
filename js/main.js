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

function renderVisualMedia(p, cls = 'wc-media') {
  if (p.image) {
    return `
      <div class="${cls}">
        <img src="./${esc(p.image)}" alt="${esc(p.title)} architecture preview" loading="lazy" />
      </div>
    `;
  }
  return `
    <div class="${cls}">
      <div class="wc-fallback-art">
        <span>// ${esc(p.category)} · ${esc(p.language)}</span>
        <strong>${esc(p.title)}</strong>
        <span>${esc(p.metric)}</span>
      </div>
    </div>
  `;
}

function renderAll(data) {
  portfolioData = data;

  const taglineEl = document.getElementById('hero-tagline');
  if (taglineEl && data.profile?.tagline) taglineEl.textContent = data.profile.tagline;
  const quoteEl = document.getElementById('hero-quote');
  if (quoteEl && data.profile?.quote) quoteEl.textContent = data.profile.quote;

  const curatedCount = data.projects?.length || data.stats?.curatedCount || 8;
  const liveCount = (data.projects || []).filter((p) => Boolean(p.liveUrl)).length;

  const statCuratedEl = document.getElementById('hero-stat-curated');
  if (statCuratedEl) statCuratedEl.textContent = String(curatedCount).padStart(2, '0');
  const statLiveEl = document.getElementById('hero-stat-live');
  if (statLiveEl) statLiveEl.textContent = String(liveCount).padStart(2, '0');
  const goldRepoEl = document.getElementById('gold-repo-count');
  if (goldRepoEl) goldRepoEl.textContent = data.liveSyncMeta?.totalPublicRepos || data.stats?.publicRepos || 20;

  if (data.liveSyncMeta) {
    const syncText = data.liveSyncMeta.newReposDetected > 0
      ? `LIVE +${data.liveSyncMeta.newReposDetected} NEW`
      : `SYNCED · ${String(data.liveSyncMeta.curatedCount).padStart(2, '0')} FLAGSHIPS`;
    const syncEl = document.getElementById('live-sync-label');
    if (syncEl) syncEl.textContent = syncText;
    document.getElementById('footer-sync-stamp').textContent =
      `LIVE SYNCED ${new Date(data.liveSyncMeta.syncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  } else if (data.generatedAt) {
    document.getElementById('footer-sync-stamp').textContent = `SNAPSHOT: ${data.generatedAt.slice(0, 10)}`;
  }

  // Stack Rows
  document.getElementById('stack-rows').innerHTML = (data.skillBands || []).map((band) => `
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
  document.getElementById('auto-skill-count').textContent = `${autoSkills.length} TAGS INDEXED FROM GITHUB`;
  document.getElementById('auto-skills-cloud').innerHTML = autoSkills.slice(0, 28).map(([name, count]) =>
    `<span class="auto-tag">${esc(name.toUpperCase())}<em>×${count}</em></span>`
  ).join('');

  // Credentials — Tapping opens the verified certificate or Oracle ShareBadge + optional PDF
  document.getElementById('cred-list').innerHTML = (data.credentials || []).map((c) => {
    const href = c.url || data.profile.linkedinUrl || '#';
    return `
      <div class="cred-item">
        <div class="cred-top">
          <span class="cred-pill">${esc(c.type)}</span>
          <span>${esc(c.issuer)} · ${esc(c.date)}</span>
          <div class="cred-actions">
            <a href="${esc(href)}" target="_blank" rel="noopener" class="cred-action-link">VERIFY ↗</a>
            ${c.pdfUrl ? `<a href="./${esc(c.pdfUrl)}" target="_blank" rel="noopener" class="cred-action-link cred-pdf-link">PDF ↗</a>` : ''}
          </div>
        </div>
        <h4>${esc(c.title)}</h4>
        <p>${esc(c.detail)}</p>
      </div>
    `;
  }).join('');

  // Digital Badges (Separate Section — Credly + Oracle Micro-Credentials)
  const badgesEl = document.getElementById('badges-grid');
  if (badgesEl) {
    badgesEl.innerHTML = (data.badges || []).map((b) => `
      <a href="${esc(b.url)}" target="_blank" rel="noopener" class="badge-card">
        <div class="cred-top">
          <span class="badge-chip">${esc(b.badge)}</span>
          <span>${esc(b.date)}</span>
          <span class="cred-verify-tag">OPEN BADGE ↗</span>
        </div>
        <h4>${esc(b.title)}</h4>
        <div class="badge-issuer">${esc(b.issuer)}</div>
        <p>${esc(b.detail)}</p>
      </a>
    `).join('');
  }

  // Achievements / Track Record — Renders clickable card when verified URL exists, static card otherwise
  document.getElementById('ach-list').innerHTML = (data.achievements || []).map((a) => {
    const inner = `
      <div class="ach-badge">${esc(a.badge)}</div>
      <div style="flex:1">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
          <h4>${esc(a.title)}</h4>
          ${a.url ? '<span class="cred-verify-tag">OPEN ↗</span>' : '<span class="cred-verify-tag">IN PROGRESS</span>'}
        </div>
        <p>${esc(a.date)} — ${esc(a.detail)}</p>
      </div>
    `;
    if (a.url) {
      return `<a href="${esc(a.url)}" target="_blank" rel="noopener" class="ach-item ach-link-card">${inner}</a>`;
    }
    return `<div class="ach-item">${inner}</div>`;
  }).join('');

  const edu = (data.profile.education && data.profile.education[0]) || {
    institution: 'Lovely Professional University',
    degree: 'B.Tech in Computer Science & Engineering (2023 – 2027)',
    cgpa: '7.20',
    hometown: 'New Delhi, India',
  };
  document.getElementById('edu-box').innerHTML = `
    <div class="sub-mono-head" style="margin-bottom:6px">EDUCATION</div>
    <div class="edu-row">
      <strong>${esc(edu.degree)}</strong>
      <span>${esc(edu.institution)}</span>
    </div>
    <div class="edu-row">
      <strong>CGPA: ${esc(edu.cgpa || '7.20')}</strong>
      <span>Hometown: ${esc(edu.hometown || data.profile.hometown || 'New Delhi, India')}</span>
    </div>
  `;

  // Exactly 2 Resumes: GENERAL RESUME & SPECIALISED RESUME
  const resumes = data.resumes || [
    {
      label: 'GENERAL RESUME',
      sub: 'Systems, Software & Architecture · PDF',
      file: 'assets/Vishesh_Tomar_General_Resume.pdf',
      filename: 'Vishesh_Tomar_General_Resume.pdf',
    },
    {
      label: 'SPECIALISED RESUME',
      sub: 'Data Science, AI/ML & Agentic AI · PDF',
      file: 'assets/Vishesh_Tomar_AI_ML_DataScience_Resume.pdf',
      filename: 'Vishesh_Tomar_AI_ML_DataScience_Resume.pdf',
    },
  ];
  const resumeContainer = document.getElementById('rc-resume-cards');
  if (resumeContainer) {
    resumeContainer.innerHTML = resumes.map((r) => `
      <a href="./${esc(r.file)}" download="${esc(r.filename)}" class="rc-resume-card magnetic">
        <div>
          <strong>${esc(r.label)}</strong>
          <span>${esc(r.sub)}</span>
        </div>
        <span class="rc-dl-pill">DOWNLOAD PDF ↓</span>
      </a>
    `).join('');
  }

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

  document.getElementById('work-track').innerHTML = list.map((p, idx) => {
    const tone = tones[idx % tones.length];
    const num = String(idx + 1).padStart(2, '0');
    return `
      <article class="work-card ${tone}" data-project-id="${esc(p.id)}">
        <div>
          ${renderVisualMedia(p, 'wc-media')}
          <div class="wc-body">
            <div class="wc-top">
              <span>#${num} · ${esc(p.category.toUpperCase())}</span>
              ${p.isLiveSynced ? '<span class="wc-live-tag">NEW SYNC</span>' : (p.liveUrl ? '<span class="wc-live-tag">LIVE DEMO</span>' : '')}
            </div>
            <h3 class="wc-title">${esc(p.title)}</h3>
            <div class="wc-metric">${esc(p.metric)}</div>
            <p class="wc-desc">${esc(p.description)}</p>
          </div>
        </div>
        <div class="wc-foot">
          <span class="wc-stack-line">${esc((p.stack || []).slice(0, 3).join(' · '))}</span>
          <div class="wc-actions">
            ${p.repoUrl ? `<a href="${esc(p.repoUrl)}" target="_blank" rel="noopener">CODE ↗</a>` : `<span class="wc-live-tag">${esc(p.statusLabel || 'ONGOING')}</span>`}
            ${p.liveUrl ? `<a href="${esc(p.liveUrl)}" target="_blank" rel="noopener">LIVE ↗</a>` : ''}
          </div>
        </div>
      </article>
    `;
  }).join('') || '<p class="mono-meta" style="padding:20px">No matching flagship systems found.</p>';

  document.getElementById('track-dots').innerHTML = list.map((_, idx) =>
    `<span class="track-dot ${idx === 0 ? 'active' : ''}"></span>`
  ).join('');

  document.getElementById('work-count-label').textContent =
    `SHOWING ${list.length} OF ${portfolioData.projects.length} CURATED FLAGSHIP SYSTEMS`;

  document.getElementById('flagship-thumb-grid').innerHTML = list.map((p) => `
    <article class="flagship-mini-card" data-project-id="${esc(p.id)}">
      ${renderVisualMedia(p, 'fmc-thumb')}
      <div class="fmc-body">
        <div>
          <div class="fmc-cat">${esc(p.category.toUpperCase())} · ${esc(p.language)}</div>
          <h4 class="fmc-title">${esc(p.title)}</h4>
        </div>
        <div class="fmc-foot">
          <span>${esc(p.metric)}</span>
          <span>INSPECT →</span>
        </div>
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

  const visWrap = document.getElementById('m-visual-wrap');
  const mImg = document.getElementById('m-img');
  if (proj.image) {
    mImg.src = `./${proj.image}`;
    mImg.alt = `${proj.title} architecture visual`;
    visWrap.style.display = 'block';
  } else {
    visWrap.style.display = 'none';
  }

  document.getElementById('m-metric').textContent = proj.metric || proj.language;
  document.getElementById('m-desc').textContent = proj.description;
  document.getElementById('m-highlights').innerHTML = (proj.highlights || []).map((h) => `<li>${esc(h)}</li>`).join('');
  document.getElementById('m-stack').innerHTML = (proj.stack || []).map((s) => `<span class="stack-pill">${esc(s)}</span>`).join('');
  const ghBtn = document.getElementById('m-github');
  if (proj.repoUrl) {
    ghBtn.href = proj.repoUrl;
    ghBtn.style.display = 'inline-flex';
  } else {
    ghBtn.style.display = 'none';
  }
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

function initRichMotion() {
  // 1. Custom Magnetic Cursor Follower
  const dot = document.getElementById('cursor-dot');
  const ring = document.getElementById('cursor-ring');
  if (dot && ring && window.matchMedia('(hover: hover)').matches) {
    let mx = window.innerWidth / 2, my = window.innerHeight / 2;
    let rx = mx, ry = my;
    window.addEventListener('mousemove', (e) => {
      mx = e.clientX; my = e.clientY;
      dot.style.left = `${mx}px`;
      dot.style.top = `${my}px`;
    }, { passive: true });
    const tick = () => {
      rx += (mx - rx) * 0.18;
      ry += (my - ry) * 0.18;
      ring.style.left = `${rx}px`;
      ring.style.top = `${ry}px`;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);

    document.addEventListener('mouseover', (e) => {
      ring.classList.toggle('hovered', Boolean(e.target.closest('a, button, .work-card, .flagship-mini-card, .hero-dossier-card')));
    });
  }

  // 2. Hero portrait stays 100% stable (no tilt, no glare lightening)

  // 3. Dribbble-style Interactive Manifesto Spotlight + 3D Work Card Tilt
  const manifesto = document.querySelector('.manifesto-band');
  if (manifesto) {
    manifesto.addEventListener('mousemove', (e) => {
      const r = manifesto.getBoundingClientRect();
      manifesto.style.setProperty('--mx', `${((e.clientX - r.left) / r.width) * 100}%`);
      manifesto.style.setProperty('--my', `${((e.clientY - r.top) / r.height) * 100}%`);
    }, { passive: true });
  }

  document.addEventListener('mousemove', (e) => {
    const wc = e.target.closest('.work-card, .flagship-mini-card');
    if (wc) {
      const r = wc.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width;
      const py = (e.clientY - r.top) / r.height;
      wc.style.transform = `perspective(900px) rotateX(${(0.5 - py) * 7}deg) rotateY(${(px - 0.5) * 7}deg) translateY(-6px)`;
    }
  }, { passive: true });
  document.addEventListener('mouseout', (e) => {
    const wc = e.target.closest('.work-card, .flagship-mini-card');
    if (wc && !wc.contains(e.relatedTarget)) wc.style.transform = '';
  });

  // 4. Kinetic Text Scramble on Nav Links & Hero Quick Links
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  document.querySelectorAll('.nav-link, .hero-quick-links a').forEach((el) => {
    const orig = el.textContent;
    el.addEventListener('mouseenter', () => {
      let iter = 0;
      clearInterval(el._scrambleTimer);
      el._scrambleTimer = setInterval(() => {
        el.textContent = orig.split('').map((ch, idx) => {
          if (ch === ' ' || ch === '/' || ch === '↗' || idx < iter) return orig[idx];
          return chars[Math.floor(Math.random() * chars.length)];
        }).join('');
        iter += 0.65;
        if (iter >= orig.length) {
          el.textContent = orig;
          clearInterval(el._scrambleTimer);
        }
      }, 24);
    });
  });

  // 5. Subtle Magnetic Pull on buttons
  document.addEventListener('mousemove', (e) => {
    const btn = e.target.closest('.magnetic');
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const dx = (e.clientX - (r.left + r.width / 2)) * 0.16;
    const dy = (e.clientY - (r.top + r.height / 2)) * 0.16;
    btn.style.transform = `translate(${dx}px, ${dy}px)`;
  }, { passive: true });
  document.querySelectorAll('.magnetic').forEach((btn) => {
    btn.addEventListener('mouseleave', () => { btn.style.transform = ''; });
  });
}

function initInteractions() {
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

  const track = document.getElementById('work-track');
  document.getElementById('track-prev').addEventListener('click', () => track.scrollBy({ left: -440, behavior: 'smooth' }));
  document.getElementById('track-next').addEventListener('click', () => track.scrollBy({ left: 440, behavior: 'smooth' }));
  track.addEventListener('scroll', () => {
    const dots = document.querySelectorAll('#track-dots .track-dot');
    if (!dots.length) return;
    const idx = Math.min(dots.length - 1, Math.round(track.scrollLeft / 438));
    dots.forEach((d, i) => d.classList.toggle('active', i === idx));
  });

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

  const modal = document.getElementById('project-modal');
  document.getElementById('m-close').addEventListener('click', () => modal.classList.remove('open'));
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.classList.remove('open'); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') modal.classList.remove('open'); });

  const mobileBtn = document.getElementById('mobile-menu-btn');
  const mobileDrawer = document.getElementById('mobile-drawer');
  mobileBtn?.addEventListener('click', () => mobileDrawer.classList.toggle('open'));
  document.querySelectorAll('.mobile-link').forEach((a) => a.addEventListener('click', () => mobileDrawer.classList.remove('open')));

  const progressBar = document.getElementById('scroll-progress-bar');
  const sections = ['stack', 'impact', 'work', 'credentials', 'badges', 'resumes', 'process']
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
    duration: 0.85,
    stagger: 0.12,
    ease: 'power4.out',
  });
  gsap.from('.hero-dossier-card', {
    x: 34,
    opacity: 0,
    duration: 0.85,
    delay: 0.15,
    ease: 'power3.out',
  });
  gsap.from('.manifesto-title mark', {
    scaleX: 0,
    transformOrigin: 'left center',
    stagger: 0.16,
    duration: 0.65,
    ease: 'power3.out',
    scrollTrigger: { trigger: '.manifesto-band', start: 'top 90%', once: true },
  });
  gsap.from('.proc-step', {
    y: 18,
    opacity: 0,
    stagger: 0.08,
    duration: 0.45,
    scrollTrigger: { trigger: '.process-grid', start: 'top 96%', once: true },
  });

  // Realistic eased scroll-triggered counters
  const countEls = document.querySelectorAll('.count-up');
  if (countEls.length) {
    const runCount = (el) => {
      if (el.dataset.counted) return;
      el.dataset.counted = '1';
      const target = Number(el.dataset.target || 0);
      const suffix = el.dataset.suffix || '';
      const duration = 1600;
      const start = performance.now();
      const tick = (now) => {
        const progress = Math.min(1, (now - start) / duration);
        const eased = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress);
        el.textContent = `${Math.round(eased * target)}${suffix}`;
        if (progress < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    };

    const obs = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          runCount(entry.target);
          obs.unobserve(entry.target);
        }
      });
    }, { threshold: 0.35 });

    countEls.forEach((el) => obs.observe(el));
  }
  ScrollTrigger.refresh();
}

(async function boot() {
  initInteractions();
  initRichMotion();
  const { baseData, forceSync } = await loadDynamicPortfolio((updated) => {
    renderAll(updated);
  });
  forceSyncFn = forceSync;
  renderAll(baseData);
  initAnimations();
})();
