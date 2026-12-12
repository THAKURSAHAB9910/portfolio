#!/usr/bin/env python3
"""
Automated GitHub -> Portfolio Synchronization Script.
Runs inside GitHub Actions (schedule, workflow_dispatch, push) or locally.
Automatically detects new repositories, extracts languages/topics/live links
and optional PORTFOLIO.json manifests, and updates data/portfolio-data.json.
"""

from __future__ import annotations

import json
import os
import pathlib
import urllib.error
import urllib.request
from datetime import datetime, timezone

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA_PATH = ROOT / "data" / "portfolio-data.json"
IGNORED_SUFFIXES = {"portfolio", "lpu_javadsa_stp25"}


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
    if any(k in text for k in ["fortress", "fincore", "qa", "sdet", "playwright", "testing"]):
        return "QA / SDET"
    if any(k in text for k in [
        "rag", "agent", "langgraph", "llm", "vapi", "voice", "vlm", "medtwin",
        "boardroom", "verdict", "fraud", "predict", "ml", "ai", "vision",
        "conveyor", "oracle", "beltsense", "aether", "causal", "fitflow", "recommender", "nearmiss", "talent"
    ]):
        return "AI / ML & GenAI"
    if any(k in text for k in [
        "pulse", "analytics", "ledger", "gigledger", "factorypulse", "bidwatch",
        "waterprint", "supplyguard", "supply-chain", "ghg", "mobility", "rating",
        "spark", "forest-fire", "data", "etl"
    ]):
        return "Data & BI"
    return "Software Dev"


def sync() -> bool:
    data = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    username = data["githubUsername"]
    repos = github_get(f"https://api.github.com/users/{username}/repos?per_page=100&sort=updated")

    existing_by_id = {p["id"]: p for p in data.get("projects", [])}
    merged_projects = []
    auto_skills: dict[str, int] = {}

    for r in repos:
        name = r["name"]
        if r.get("archived") or name.lower() == username.lower() or name.lower() in IGNORED_SUFFIXES:
            continue

        manifest = try_fetch_manifest(username, name, r.get("default_branch", "main"))
        prev = existing_by_id.get(name, {})

        lang = r.get("language") or prev.get("language") or "Multi-Stack"
        topics = r.get("topics") or []
        seen_repo_tags = set()
        for tag in ([lang] if lang and lang != "Multi-Stack" else []) + topics:
            t = tag.strip().lower()
            if t and t not in seen_repo_tags:
                seen_repo_tags.add(t)
                auto_skills[t] = auto_skills.get(t, 0) + 1

        category = (manifest or {}).get("category") or prev.get("category") or classify_repo(r)
        default_stack = ([lang] if lang and lang != "Multi-Stack" else []) + [t.upper() for t in topics[:6]]

        proj = {
            "id": name,
            "title": (manifest or {}).get("title") or prev.get("title") or name.replace("-", " ").replace("_", " ").upper(),
            "repoName": name,
            "category": category,
            "featured": (manifest or {}).get("featured", prev.get("featured", False)),
            "metric": (manifest or {}).get("metric") or prev.get("metric") or (lang if lang != "Multi-Stack" else "Active Repository"),
            "accent": prev.get("accent") or ("lime" if category == "Software Dev" else "mint" if category == "Data & BI" else "gold"),
            "description": (manifest or {}).get("description") or r.get("description") or prev.get("description") or f"{name} engineering repository.",
            "highlights": (manifest or {}).get("highlights") or prev.get("highlights") or [r.get("description") or f"Maintained in {username}."],
            "stack": (manifest or {}).get("stack") or prev.get("stack") or default_stack,
            "language": lang,
            "topics": topics,
            "stars": r.get("stargazers_count", 0),
            "repoUrl": r.get("html_url"),
            "liveUrl": r.get("homepage") or (manifest or {}).get("liveUrl") or prev.get("liveUrl") or "",
            "updatedAt": (r.get("updated_at") or "")[:10],
            "createdAt": (r.get("created_at") or "")[:10],
            "isLiveSynced": False,
        }
        merged_projects.append(proj)

        # Optional certificate/achievement auto-registration from repo PORTFOLIO.json
        if manifest and manifest.get("certificate") and "credentials" in data:
            cert = manifest["certificate"]
            if not any(c.get("title") == cert.get("title") for c in data["credentials"]):
                data["credentials"].insert(0, cert)
        if manifest and manifest.get("achievement") and "achievements" in data:
            ach = manifest["achievement"]
            if not any(a.get("title") == ach.get("title") for a in data["achievements"]):
                data["achievements"].insert(0, ach)

    # Sort: keep featured items in existing relative order first, then newest updated repos
    existing_order = {p["id"]: idx for idx, p in enumerate(data.get("projects", []))}
    featured = [p for p in merged_projects if p["featured"]]
    featured.sort(key=lambda p: existing_order.get(p["id"], 9999))
    others = sorted([p for p in merged_projects if not p["featured"]], key=lambda p: p["updatedAt"], reverse=True)

    data["projects"] = featured + others
    data["autoDetectedSkills"] = sorted(auto_skills.items(), key=lambda kv: -kv[1])
    data["stats"]["publicRepos"] = len(data["projects"])
    data["stats"]["liveApps"] = sum(1 for p in data["projects"] if p.get("liveUrl"))
    data["generatedAt"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    DATA_PATH.write_text(json.dumps(data, indent=2), encoding="utf-8")
    print(f"Synced {len(data['projects'])} repos for {username} ({len(auto_skills)} unique auto-detected skills).")
    return True


if __name__ == "__main__":
    sync()
