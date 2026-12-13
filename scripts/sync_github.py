#!/usr/bin/env python3
"""
Curated + Future-Automated GitHub Synchronization Script.
Keeps ONLY the curated flagship projects (1-2 best per domain) while automatically
adding any brand-new repository created after baseline (or tagged with GitHub topic
`portfolio` / `featured` / containing `PORTFOLIO.json`).
"""

from __future__ import annotations

import json
import os
import pathlib
import urllib.request
from datetime import datetime, timezone

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA_PATH = ROOT / "data" / "portfolio-data.json"
IGNORED_SUFFIXES = {"portfolio", "lpu_javadsa_stp25"}
BASELINE_CUTOFF_DATE = "2026-12-14"


def github_get(url: str):
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "automated-portfolio-sync",
    }
    token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def try_fetch_manifest(owner: str, repo: str, branch: str) -> dict | None:
    raw_url = f"https://raw.githubusercontent.com/{owner}/{repo}/{branch}/PORTFOLIO.json"
    try:
        return github_get(raw_url)
    except Exception:
        return None


def classify_repo(repo: dict) -> str:
    text = f"{repo['name']} {repo.get('description') or ''} {' '.join(repo.get('topics') or [])}".lower()
    if any(k in text for k in ["fortress", "fincore", "qa", "sdet", "playwright", "testing", "ledger", "gigledger"]):
        return "RELIABILITY"
    if any(k in text for k in ["rag", "agent", "langgraph", "llm", "vapi", "voice", "boardroom", "verdict"]):
        return "AI & AGENTS"
    if any(k in text for k in [
        "pulse", "analytics", "factorypulse", "bidwatch", "waterprint", "supplyguard",
        "supply-chain", "ghg", "mobility", "rating", "spark", "forest-fire", "data",
        "etl", "vlm", "medtwin", "fraud", "predict", "ml", "nearmiss", "guardian"
    ]):
        return "DATA & ML"
    return "CORE SYSTEMS"


def sync() -> bool:
    data = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    username = data["githubUsername"]
    repos = github_get(f"https://api.github.com/users/{username}/repos?per_page=100&sort=updated")

    existing_by_id = {p["id"]: p for p in data.get("projects", [])}
    existing_order = {p["id"]: idx for idx, p in enumerate(data.get("projects", []))}
    merged_curated = []
    newly_added = []
    auto_skills: dict[str, int] = {}

    for r in repos:
        name = r["name"]
        if r.get("archived") or name.lower() == username.lower() or name.lower() in IGNORED_SUFFIXES:
            continue

        lang = r.get("language") or "Multi-Stack"
        topics = r.get("topics") or []
        seen_tags = set()
        for tag in ([lang] if lang != "Multi-Stack" else []) + topics:
            t = tag.strip().lower()
            if t and t not in seen_tags:
                seen_tags.add(t)
                auto_skills[t] = auto_skills.get(t, 0) + 1

        prev = existing_by_id.get(name)
        created_date = (r.get("created_at") or "")[:10]
        has_opt_in = any(t.lower() in {"portfolio", "featured", "flagship"} for t in topics)
        manifest = try_fetch_manifest(username, name, r.get("default_branch", "main")) if (not prev and (has_opt_in or created_date >= BASELINE_CUTOFF_DATE)) else None

        if prev:
            updated = {
                **prev,
                "description": r.get("description") or prev.get("description"),
                "stars": r.get("stargazers_count", prev.get("stars", 0)),
                "liveUrl": r.get("homepage") or prev.get("liveUrl") or "",
                "topics": topics or prev.get("topics", []),
                "updatedAt": (r.get("updated_at") or prev.get("updatedAt", ""))[:10],
            }
            merged_curated.append(updated)
        elif has_opt_in or created_date >= BASELINE_CUTOFF_DATE or manifest:
            cat = (manifest or {}).get("category") or classify_repo(r)
            default_stack = ([lang] if lang != "Multi-Stack" else []) + [t.upper() for t in topics[:5]]
            newly_added.append({
                "id": name,
                "title": (manifest or {}).get("title") or name.replace("-", " ").replace("_", " ").upper(),
                "repoName": name,
                "category": cat,
                "featured": True,
                "image": (manifest or {}).get("image", ""),
                "metric": (manifest or {}).get("metric") or (lang if lang != "Multi-Stack" else "New Engineered System"),
                "accent": "lime" if cat == "CORE SYSTEMS" else "mint" if cat == "DATA & ML" else "gold",
                "description": (manifest or {}).get("description") or r.get("description") or f"{name} engineering project.",
                "highlights": (manifest or {}).get("highlights") or [r.get("description") or f"Engineered under {username}."],
                "stack": (manifest or {}).get("stack") or default_stack,
                "language": lang,
                "topics": topics,
                "stars": r.get("stargazers_count", 0),
                "repoUrl": r.get("html_url"),
                "liveUrl": r.get("homepage") or (manifest or {}).get("liveUrl") or "",
                "updatedAt": (r.get("updated_at") or "")[:10],
                "isLiveSynced": True,
            })

    merged_curated.sort(key=lambda p: existing_order.get(p["id"], 999))
    for pid, orig in existing_by_id.items():
        if not any(x["id"] == pid for x in merged_curated):
            merged_curated.append(orig)

    data["projects"] = newly_added + merged_curated
    data["autoDetectedSkills"] = sorted(auto_skills.items(), key=lambda kv: -kv[1])
    data["stats"]["curatedCount"] = len(data["projects"])
    data["stats"]["liveApps"] = sum(1 for p in data["projects"] if p.get("liveUrl"))
    data["generatedAt"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    DATA_PATH.write_text(json.dumps(data, indent=2), encoding="utf-8")
    print(f"Synced {len(data['projects'])} flagship projects for {username} ({len(auto_skills)} skills indexed).")
    return True


if __name__ == "__main__":
    sync()
