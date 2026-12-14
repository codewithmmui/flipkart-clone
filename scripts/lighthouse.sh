#!/usr/bin/env bash
# Measures Lighthouse scores (mobile + desktop presets) for key pages of a running storefront.
# Usage: scripts/lighthouse.sh [base-url]   → docs/lighthouse/<page>-<preset>.json + summary.md
set -euo pipefail
BASE="${1:-http://localhost:3000}"
OUT="docs/lighthouse"; mkdir -p "$OUT"
PAGES=("home|/" "listing|/c/mobiles" "product|/p/samsung-galaxy-s8-mint-green-128-gb-d74ae8" "search|/search?q=shoes")
for entry in "${PAGES[@]}"; do
  name="${entry%%|*}"; path="${entry#*|}"
  for preset in mobile desktop; do
    flags=(--quiet --output=json --output-path="$OUT/$name-$preset.json" --chrome-flags="--headless=new --no-sandbox"
           --only-categories=performance,accessibility,best-practices,seo)
    [ "$preset" = desktop ] && flags+=(--preset=desktop)
    npx --yes lighthouse@13.8.0 "$BASE$path" "${flags[@]}" || echo "lighthouse failed for $name/$preset"
  done
done
node -e '
const fs=require("fs"),p="docs/lighthouse";const rows=[];
for(const f of fs.readdirSync(p).filter(f=>f.endsWith(".json")).sort()){const r=JSON.parse(fs.readFileSync(p+"/"+f));const c=r.categories;const a=r.audits;
rows.push(`| ${f.replace(".json","")} | ${Math.round(c.performance.score*100)} | ${Math.round(c.accessibility.score*100)} | ${Math.round(c["best-practices"].score*100)} | ${Math.round(c.seo.score*100)} | ${a["largest-contentful-paint"].displayValue} | ${a["cumulative-layout-shift"].displayValue} | ${a["total-blocking-time"].displayValue} |`);}
fs.writeFileSync(p+"/summary.md",`Measured ${new Date().toISOString()} against ${process.argv[1]}\n\n| page-preset | Perf | A11y | Best | SEO | LCP | CLS | TBT |\n|---|---|---|---|---|---|---|---|\n${rows.join("\n")}\n`);
console.log(fs.readFileSync(p+"/summary.md","utf8"));' "$BASE"
