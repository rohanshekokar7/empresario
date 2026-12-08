"""Generate an SEO-friendly XML sitemap and robots.txt for Empresario IIT Kharagpur."""

from datetime import datetime, timezone
import os
import re
import subprocess
import xml.etree.ElementTree as ET
from xml.sax.saxutils import escape

BASE_URL = "https://www.empresario.ecell-iitkgp.co.in"

EXCLUDED_DIRS = {
    ".git",
    "node_modules",
    "Pages elements",
    "cdn-cgi",
    "demos",
    "css",
    "js",
    "fonts",
    "images",
    "final_images",
}

EXCLUDED_FILES = {
    "coming-soon.html",
    "game.html",
}

EXCLUDED_FILE_PREFIXES = ("old_", "temp_")
VERIFICATION_FILE_REGEX = re.compile(r"^google[a-f0-9]+\.html$", re.IGNORECASE)

EXCLUDED_ROUTE_REGEX = re.compile(
    r"(^|/)(admin|auth|login|logout|api|private|dashboard|internal|draft)(/|\.|$|-|_)",
    re.IGNORECASE,
)

NOINDEX_REGEX = re.compile(
    r'<meta[^>]+name=["\']robots["\'][^>]+content=["\'][^"\']*noindex',
    re.IGNORECASE,
)

CANONICAL_REGEX = re.compile(
    r'<link[^>]+rel=["\']canonical["\'][^>]+href=["\']([^"\']+)["\']',
    re.IGNORECASE,
)

PAGE_METADATA = {
    "index.html": ("1.00", "weekly"),
    "info.html": ("0.90", "weekly"),
    "tracks.html": ("0.90", "weekly"),
    "registration.html": ("0.90", "weekly"),
    "incentives.html": ("0.85", "weekly"),
    "services.html": ("0.80", "monthly"),
    "resources.html": ("0.80", "monthly"),
    "winners.html": ("0.80", "monthly"),
    "mentors.html": ("0.80", "monthly"),
    "associations.html": ("0.75", "monthly"),
    "sponsors.html": ("0.75", "monthly"),
    "media.html": ("0.75", "monthly"),
    "contact-us.html": ("0.70", "monthly"),
}

# Placeholder for any future dynamic routes (e.g., generated from JSON/data sources).
DYNAMIC_ROUTES = []


def is_excluded_path(rel_path: str, html_content: str) -> bool:
    """Return True if the path or HTML metadata marks the route as non-indexable."""
    filename = os.path.basename(rel_path)
    if filename in EXCLUDED_FILES or filename.startswith(EXCLUDED_FILE_PREFIXES):
        return True
    if VERIFICATION_FILE_REGEX.match(filename):
        return True
    if EXCLUDED_ROUTE_REGEX.search(rel_path):
        return True
    if NOINDEX_REGEX.search(html_content):
        return True
    return False


def resolve_canonical_url(rel_path: str, html_content: str) -> str:
    """Resolve the absolute canonical URL for a page."""
    match = CANONICAL_REGEX.search(html_content)
    if match:
        href = match.group(1).strip()
        if href.startswith(BASE_URL):
            return href
    if rel_path == "index.html":
        return f"{BASE_URL}/"
    return f"{BASE_URL}/{rel_path}"


def get_accurate_lastmod(rel_path: str) -> str:
    """Return ISO 8601 UTC lastmod from filesystem mtime (if dirty) or git commit history."""
    try:
        status = subprocess.check_output(
            ["git", "status", "--porcelain", "--", rel_path],
            stderr=subprocess.DEVNULL,
            text=True,
        ).strip()
        if not status:
            git_ts = subprocess.check_output(
                ["git", "log", "-1", "--format=%cI", "--", rel_path],
                stderr=subprocess.DEVNULL,
                text=True,
            ).strip()
            if git_ts:
                dt = datetime.fromisoformat(git_ts)
                return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S+00:00")
    except (subprocess.SubprocessError, ValueError):
        pass

    mtime = os.path.getmtime(rel_path)
    return datetime.fromtimestamp(mtime, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%S+00:00")


def collect_indexable_urls(root_dir: str = ".") -> list[dict]:
    """Scan root_dir for public, indexable HTML pages and configured dynamic routes."""
    entries = []
    seen_locs = set()

    for dirpath, dirnames, filenames in os.walk(root_dir):
        dirnames[:] = sorted(d for d in dirnames if d not in EXCLUDED_DIRS)
        for filename in sorted(filenames):
            if not filename.endswith(".html"):
                continue
            full_path = os.path.join(dirpath, filename)
            rel_path = os.path.relpath(full_path, root_dir).replace(os.sep, "/")

            with open(full_path, "r", encoding="utf-8", errors="ignore") as f:
                content = f.read()

            if is_excluded_path(rel_path, content):
                continue

            loc = resolve_canonical_url(rel_path, content)
            if loc in seen_locs:
                continue
            seen_locs.add(loc)

            priority, changefreq = PAGE_METADATA.get(rel_path, ("0.70", "monthly"))
            entries.append(
                {
                    "loc": loc,
                    "lastmod": get_accurate_lastmod(rel_path),
                    "changefreq": changefreq,
                    "priority": priority,
                }
            )

    for route in DYNAMIC_ROUTES:
        loc = route["loc"]
        if loc not in seen_locs and not EXCLUDED_ROUTE_REGEX.search(loc):
            seen_locs.add(loc)
            entries.append(route)

    entries.sort(key=lambda item: (-float(item["priority"]), item["loc"]))
    return entries


def build_sitemap_xml(entries: list[dict]) -> str:
    """Render and validate a Sitemaps 0.9 compliant XML document."""
    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ]
    for entry in entries:
        lines.extend(
            [
                "  <url>",
                f"    <loc>{escape(entry['loc'])}</loc>",
                f"    <lastmod>{escape(entry['lastmod'])}</lastmod>",
                f"    <changefreq>{escape(entry['changefreq'])}</changefreq>",
                f"    <priority>{escape(entry['priority'])}</priority>",
                "  </url>",
            ]
        )
    lines.append("</urlset>")
    xml_text = "\n".join(lines) + "\n"

    # Validate well-formedness before returning.
    ET.fromstring(xml_text)
    return xml_text


def build_robots_txt() -> str:
    """Render an SEO-friendly robots.txt referencing the canonical XML sitemap."""
    lines = [
        "User-agent: *",
        "Allow: /",
        "",
        "# Exclude private, admin, auth, API, template, and legacy routes",
        "Disallow: /admin/",
        "Disallow: /auth/",
        "Disallow: /api/",
        "Disallow: /private/",
        "Disallow: /Pages%20elements/",
        "Disallow: /cdn-cgi/",
        "Disallow: /coming-soon.html",
        "Disallow: /game.html",
        "Disallow: /old_git.html",
        "Disallow: /old_registration_temp.html",
        "Disallow: /temp_logos.html",
        "Disallow: /app_script.js",
        "",
        f"Sitemap: {BASE_URL}/sitemap.xml",
    ]
    return "\n".join(lines) + "\n"


def main() -> None:
    """Generate sitemap.xml and robots.txt in the repository root."""
    entries = collect_indexable_urls(".")
    sitemap_xml = build_sitemap_xml(entries)
    robots_txt = build_robots_txt()

    with open("sitemap.xml", "w", encoding="utf-8") as f:
        f.write(sitemap_xml)

    with open("robots.txt", "w", encoding="utf-8") as f:
        f.write(robots_txt)

    print(f"Generated sitemap.xml with {len(entries)} canonical URLs.")


if __name__ == "__main__":
    main()
