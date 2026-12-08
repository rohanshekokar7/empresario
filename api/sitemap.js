const fs = require("fs");
const path = require("path");

const BASE_URL = "https://www.empresario.ecell-iitkgp.co.in";

const EXCLUDED_FILES = new Set(["coming-soon.html", "game.html"]);
const EXCLUDED_PREFIXES = ["old_", "temp_"];
const VERIFICATION_FILE_REGEX = /^google[a-f0-9]+\.html$/i;
const EXCLUDED_ROUTE_REGEX =
  /(^|\/)(admin|auth|login|logout|api|private|dashboard|internal|draft)(\/|\.|$|-|_)/i;
const NOINDEX_REGEX =
  /<meta[^>]+name=["']robots["'][^>]+content=["'][^"']*noindex/i;
const CANONICAL_REGEX =
  /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i;

const PAGE_METADATA = {
  "index.html": { priority: "1.00", changefreq: "weekly" },
  "info.html": { priority: "0.90", changefreq: "weekly" },
  "tracks.html": { priority: "0.90", changefreq: "weekly" },
  "registration.html": { priority: "0.90", changefreq: "weekly" },
  "incentives.html": { priority: "0.85", changefreq: "weekly" },
  "services.html": { priority: "0.80", changefreq: "monthly" },
  "resources.html": { priority: "0.80", changefreq: "monthly" },
  "winners.html": { priority: "0.80", changefreq: "monthly" },
  "mentors.html": { priority: "0.80", changefreq: "monthly" },
  "associations.html": { priority: "0.75", changefreq: "monthly" },
  "sponsors.html": { priority: "0.75", changefreq: "monthly" },
  "media.html": { priority: "0.75", changefreq: "monthly" },
  "contact-us.html": { priority: "0.70", changefreq: "monthly" },
};

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildSitemapEntries(rootDir) {
  const entries = [];
  const seen = new Set();

  for (const file of fs.readdirSync(rootDir).sort()) {
    if (!file.endsWith(".html")) continue;
    if (EXCLUDED_FILES.has(file)) continue;
    if (EXCLUDED_PREFIXES.some((prefix) => file.startsWith(prefix))) continue;
    if (VERIFICATION_FILE_REGEX.test(file)) continue;
    if (EXCLUDED_ROUTE_REGEX.test(file)) continue;

    const fullPath = path.join(rootDir, file);
    const stat = fs.statSync(fullPath);
    if (!stat.isFile()) continue;

    const html = fs.readFileSync(fullPath, "utf8");
    if (NOINDEX_REGEX.test(html)) continue;

    const canonicalMatch = html.match(CANONICAL_REGEX);
    let loc = file === "index.html" ? `${BASE_URL}/` : `${BASE_URL}/${file}`;
    if (canonicalMatch && canonicalMatch[1].startsWith(BASE_URL)) {
      loc = canonicalMatch[1].trim();
    }

    if (seen.has(loc)) continue;
    seen.add(loc);

    const meta = PAGE_METADATA[file] || { priority: "0.70", changefreq: "monthly" };
    entries.push({
      loc,
      lastmod: stat.mtime.toISOString().replace(/\.\d{3}Z$/, "+00:00"),
      changefreq: meta.changefreq,
      priority: meta.priority,
    });
  }

  entries.sort(
    (a, b) =>
      parseFloat(b.priority) - parseFloat(a.priority) ||
      a.loc.localeCompare(b.loc)
  );
  return entries;
}

module.exports = function handler(req, res) {
  const rootDir = process.cwd();
  const entries = buildSitemapEntries(rootDir);

  const xmlRows = entries
    .map(
      (entry) => `  <url>
    <loc>${escapeXml(entry.loc)}</loc>
    <lastmod>${escapeXml(entry.lastmod)}</lastmod>
    <changefreq>${escapeXml(entry.changefreq)}</changefreq>
    <priority>${escapeXml(entry.priority)}</priority>
  </url>`
    )
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${xmlRows}
</urlset>
`;

  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  res.setHeader(
    "Cache-Control",
    "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400"
  );
  res.status(200).send(xml);
};
