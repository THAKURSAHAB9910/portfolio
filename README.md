# Vishesh Tomar — Dynamic Engineering Portfolio

Editorial developer portfolio inspired by Swiss brutalist typography, paired with a **zero-touch two-tier GitHub synchronization pipeline** so newly pushed repositories, live deployments, languages, and topic tags appear automatically without manual edits.

**Live Site:** [https://thakursahab9910.github.io/portfolio/](https://thakursahab9910.github.io/portfolio/)

---

## Automated GitHub Sync Architecture

1. **Scheduled & Triggered Build Sync (`scripts/sync_github.py` + `.github/workflows/deploy.yml`)**
   - Runs on every push, manual `workflow_dispatch`, and every 6 hours via GitHub Actions cron (`0 */6 * * *`).
   - Queries `api.github.com/users/THAKURSAHAB9910/repos`, classifies new repositories (`Software Dev`, `AI / ML & GenAI`, `Data & BI`, `QA / SDET`), updates derived skills, reads optional `PORTFOLIO.json` manifests inside repositories for extra highlights/certificates, commits `data/portfolio-data.json`, and redeploys to GitHub Pages.
2. **Real-Time Client Sync (`js/github-sync.js`)**
   - Hydrates instantaneously from `data/portfolio-data.json`, then checks GitHub REST API (`15m` local cache or manual `↻ SYNC GITHUB NOW`) so brand-new public repositories appear live before the next scheduled build.

## Tech Stack

- Semantic HTML5, CSS Grid/Flexbox (`Barlow Condensed`, `Anton`, `IBM Plex Mono`)
- Modular ES6 JavaScript (`github-sync.js`, `main.js`)
- GSAP 3 + ScrollTrigger animations
- Python 3.11 automated GitHub ingestion + GitHub Actions CI/CD -> GitHub Pages
