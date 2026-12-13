# Uruk search and analytics deployment checklist

The production origin is **https://uruk.page/**. Keep the trailing slash on page
URLs. Files such as `/sitemap.xml` and `/social/074.jpg` have no trailing slash.
Open Graph, Twitter/X and JSON-LD use the same image URL with `?v=` and the
first eight hex digits of the JPEG's SHA-256. The file on disk keeps its name.
After changing a [film moment](../scripts/social-moments.ts), recapture the
WebP with `bun run generate:social-plates 074` (substitute the Trench number)
and rebuild. The version changes only when the rendered JPEG changes.

## 1. Configure Cloudflare before merging `alpha` into `main`

- [ ] Set the optional values from [`.env.example`](../.env.example) in
  [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)
  under **uruk → Settings → Build → Build variables and secrets** for production.
  Locally, Bun reads a gitignored `.env`.
  Use only the public codes. Astro writes them into static output. Adding or
  changing one requires a rebuild. Keep `URUK_DRAFTS` unset in production.
- [ ] Leave `GOOGLE_SITE_VERIFICATION` unset. Use DNS for Google and import
  the verified property into Bing. If using an optional Bing or Yandex HTML
  tag instead, set its `content` value before building.
- [ ] For IndexNow, generate a stable key once with `openssl rand -hex 16`.
  Set `INDEXNOW_KEY` in the build and post-deploy environments. The build emits
  `/<key>.txt` containing the key. Leave it empty to omit the file.
- [ ] In [Web Analytics → Manage site](https://developers.cloudflare.com/web-analytics/get-started/),
  choose **Enable with JS Snippet installation** for `uruk.page`. Copy the
  snippet's token into `CLOUDFLARE_ANALYTICS_TOKEN`. Astro adds one deferred
  beacon. **Keep automatic edge injection off** and avoid a second installation
  through Zaraz or a tag manager.
- [ ] In [AI Crawl Control](https://developers.cloudflare.com/ai-crawl-control/),
  check the search and citation crawler policies. For an exact copy of
  [Uruk's robots.txt](../public/robots.txt), turn off
  [Managed robots.txt / Bot Preference Sync](https://developers.cloudflare.com/bots/additional-configurations/managed-robots-txt/).
  Restrictive policies with sync enabled can prepend crawler-specific rules
  and Content Signals. A later wildcard `Allow` cannot cancel those rules.
- [ ] Review AI Crawl Control blocks, [Bot Fight Mode](https://developers.cloudflare.com/bots/get-started/bot-fight-mode/)
  and Security Events for challenges on pages, assets and crawler files.
  Confirm access for Googlebot, Bingbot, YandexBot and AI search crawlers
  such as [OAI-SearchBot](https://developers.openai.com/api/docs/bots/).
  Search and model-training permissions are separate decisions.
- [ ] Keep [Caching Level](https://developers.cloudflare.com/cache/how-to/set-caching-level/)
  on **Standard**. Disable **Ignore Query String** for `/social/*` and make
  sure any custom cache key includes `v`.
- [ ] Keep `workers_dev: false` in [Wrangler](../wrangler.jsonc) and the
  production **workers.dev** route disabled under **Settings → Domains & Routes**. Check
  [Version URLs](https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/)
  separately from [branch Previews](https://developers.cloudflare.com/workers/previews/).
  Use `curl -sSI "$ALPHA_PREVIEW_URL"` on the actual preview URL. Expect
  `X-Robots-Tag: noindex` on public `workers.dev` previews, including
  `https://alpha-uruk.aleph1-9012-3e2.workers.dev/`. Keep the header off
  `uruk.page`. For [custom preview domains](https://developers.cloudflare.com/workers/previews/custom-domains/),
  disable unused routes, protect them with Cloudflare Access or set
  `noindex` specifically on those hosts.

## 2. Check history and deploy

- [ ] In **Workers Builds → uruk → Settings → Build**, confirm the production
  branch is `main` and the build command is exactly `bun run build:production`.
  The [production script](../scripts/build-production.sh) fetches full history if
  shallow, runs `bun run build` and checks `bun run check:seo --require-dates`.
  A failed fetch or missing date stops the release. Retry from a full clone
  when offline. Keep the deploy command separate. If moving to
  [GitHub Actions](https://github.com/actions/checkout), set `fetch-depth: 0`
  on `actions/checkout`.
- [ ] Run `bun install --frozen-lockfile` and `bun run build:production` with
  the same build values locally. An ordinary `bun run build` in a shallow
  clone omits inferred dates from the sitemap and structured data. Keep
  the output of `check:screens` local because it includes drafts.
- [ ] Merge `alpha` into `main`. Confirm Workers Builds deployed the expected
  commit and its production `dist/` to `uruk.page`. Run the live checks below
  before submitting the sitemap.

**How dates work.** The first non-draft revision on the branch is a publication
proxy. A later change to article text, sources, review status or the selected film
updates the modification date. Whitespace, comments and a change to `checked`
alone do not. `checked` dates the search for expert review only. For known dates
use the optional Markdown frontmatter fields shown below.

```yaml
publishedAt: "2026-11-09"
updatedAt: "2026-12-06T13:37:08Z"
```

Each field overrides its Git value, even in a shallow clone. Keep an explicit
`updatedAt` current or remove it to resume inference. If an override contradicts
the other inferred date, the inference is omitted. The build never supplies
today's date as a fallback.

## 3. Check the live deployment

For a quick check, export the deployed `INDEXNOW_KEY` and run the following.
Expect `77` with today's formatted sitemap and HTTP 200 with `text/plain`
for the key, with no redirect.

```sh
curl -fsS https://uruk.page/sitemap.xml | grep -c '<lastmod>'
curl -I "https://uruk.page/${INDEXNOW_KEY}.txt"
```

Run the full check from the release checkout with `curl`, `xmllint`, OpenSSL, the production `dist/`
and the same `INDEXNOW_KEY` exported in your shell. Every canonical page and
file must return HTTP 200 directly. Expect **77 URLs and 77 dates** at launch.
The check counts XML elements, so it also works on a minified sitemap.

```sh
(
set -eu
: "${INDEXNOW_KEY:?Export the deployed IndexNow key first}"
site=https://uruk.page
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

check_url() {
  response=$(curl -qfsSI -o /dev/null -w '%{http_code} %{content_type}' "$site$1")
  printf '%s %s\n' "$response" "$1"
  case "${response%%;*}" in
    "200 $2"|"200 ${3:-$2}") return 0 ;;
    *) return 1 ;;
  esac
}
for path in / /about/ /how-we-check/ /results/ /results/074/; do
  check_url "$path" text/html
done
check_url /robots.txt text/plain
check_url /sitemap.xml application/xml text/xml
check_url /social/074.jpg image/jpeg
curl -qfsS "$site/results/074/" -o "$tmp/result.html"
card=$(grep -Eo 'https://uruk\.page/social/074\.jpg\?v=[0-9a-f]{8}' "$tmp/result.html" | head -n 1)
test -n "$card"
check_url "${card#"$site"}" image/jpeg
curl -qfsS "$card" -o "$tmp/074.jpg"
test "${card##*=}" = "$(openssl dgst -sha256 -r "$tmp/074.jpg" | cut -c 1-8)"
check_url "/${INDEXNOW_KEY}.txt" text/plain
curl -qfsS "$site/${INDEXNOW_KEY}.txt" -o "$tmp/key"
printf '%s' "$INDEXNOW_KEY" | cmp - "$tmp/key"
curl -qfsS "$site/robots.txt" -o "$tmp/robots.txt"
diff -u public/robots.txt "$tmp/robots.txt"

curl -qfsS "$site/sitemap.xml" -o "$tmp/map.xml"
xmllint --noout "$tmp/map.xml"
urls='/*[local-name()="urlset"]/*[local-name()="url"]'
date='*[local-name()="lastmod"]'
expected=$(xmllint --xpath "count($urls)" dist/sitemap.xml)
live=$(xmllint --xpath "count($urls)" "$tmp/map.xml")
dated=$(xmllint --xpath "count($urls[count($date)=1 and normalize-space($date)])" "$tmp/map.xml")
printf '%s URLs, %s with a lastmod (expected %s)\n' "$live" "$dated" "$expected"
test "$expected" -gt 0
test "$live" = "$expected"
test "$dated" = "$live"
)
```

Expect the slashless page to redirect to `/results/074/`. Check production
for any `X-Robots-Tag: noindex` or robots meta restrictions. Look for the
canonical, social tags and JSON-LD in the initial HTML and one beacon script.

```sh
curl -qfsSI https://uruk.page/results/074 | grep -iE '^(HTTP/|location:)'
curl -qfsSI https://uruk.page/results/074/ | grep -iE '^(HTTP/|x-robots-tag:)'
curl -qfsS https://uruk.page/results/074/ | grep -Eo '<(title|meta|link rel="canonical"|script type="application/ld\+json")[^>]*>[^<]*'
curl -qfsS https://uruk.page/ | grep -o 'static.cloudflareinsights.com/beacon.min.js' | wc -l
```

Visit a result with extensions disabled. In DevTools confirm one
`beacon.min.js` load and a successful RUM request, then look for traffic in
Web Analytics. Browsers and extensions may block the beacon. Compare trends
with Cloudflare traffic and webmaster search reports. Edge requests include
bots and assets, so they do not represent individual readers.

Check the [Kakeya preview](https://uruk.page/social/074.jpg) and paste
`https://uruk.page/results/074/` into the [Sharing Debugger](https://developers.facebook.com/tools/debug/)
and [Schema.org Validator](https://validator.schema.org/). Compare the preview
and review label with the article. Refresh the platform's cache after a correction.

## 4. Google Search Console

1. Add `uruk.page` as a **Domain** property in [Search Console](https://search.google.com/search-console).
   In **Cloudflare → uruk.page → DNS → Records**, add a TXT record named
   `@` with Google's complete `google-site-verification=…` value. Click
   **Verify** in Search Console and keep the record. This covers HTTP, HTTPS,
   the apex and all subdomains without a build variable or HTML tag.
   See [ownership verification](https://support.google.com/webmasters/answer/9008080).
2. In **Sitemaps** submit `https://uruk.page/sitemap.xml`. Enter just
   `sitemap.xml` if the property prefix is already shown. Confirm **Success**.
3. Use **URL Inspection → Test live URL** to verify Googlebot access, rendered
   text and index eligibility. Request indexing for the homepage, `/results/`,
   `/how-we-check/` and priority examples [248](https://uruk.page/results/248/),
   [074](https://uruk.page/results/074/) and [158](https://uruk.page/results/158/).
   After indexing, compare Google’s selected canonical with the declared URL.
4. Check Article and BreadcrumbList in the [Rich Results Test](https://search.google.com/test/rich-results).
   Use [PageSpeed Insights](https://pagespeed.web.dev/) on home, the index and
   a film. Revisit [Core Web Vitals](https://developers.google.com/search/docs/appearance/core-web-vitals)
   in Search Console when field data is available. Collect mobile LCP, INP
   and CLS before deciding on changes to the voyage or the roll.

## 5. Bing Webmaster Tools and IndexNow

1. In [Bing Webmaster Tools](https://www.bing.com/webmasters/), [import the
   verified Google property](https://www.bing.com/webmasters/help/add-and-verify-site-12184f8b).
   Alternatively add `https://uruk.page/` manually, use the `msvalidate.01`
   value as `BING_SITE_VERIFICATION`, rebuild and verify.
2. In **Sitemaps** confirm the import or submit `https://uruk.page/sitemap.xml`.
   Use [URL Inspection](https://www.bing.com/webmasters/help/url-inspection-55a30305)
   for the priority pages. Bing also supplies results to
   [DuckDuckGo](https://duckduckgo.com/duckduckgo-help-pages/results/sources),
   [Yahoo](https://uk.help.yahoo.com/kb/SLN35619.html) and
   [Ecosia](https://support.ecosia.org/article/579-search-results-providers).
   Coverage varies by provider and market.
3. After a successful production deployment, run these commands from the
   deployed Git revision with the same build output. Set `LAST_LIVE_SHA` to
   the previous successful release commit. Both revisions must be available.

```sh
bun run indexnow --since "$LAST_LIVE_SHA"          # local dry run
bun run indexnow --since "$LAST_LIVE_SHA" --submit
```

The optional post-deploy step checks the public key file, the live sitemap
against `dist/sitemap.xml`, and the changed URL responses. It sends a single
batch for changed published results, withdrawals and relevant index changes.
Skip this step for preview deployments. Use the initial sitemap submission
when no prior release is available.

4. Check **IndexNow Insights** in Bing for the submitted URLs. HTTP 200 means
   received, 202 means key validation is pending. Neither promises indexing.
   [IndexNow](https://www.indexnow.org/documentation) shares notifications
   with participating engines, including Yandex. Avoid duplicate notifications
   if another service already sends them.

## 6. Brave Search and optional Yandex

- **Brave.** Confirm the Googlebot live test in step 4 and inspect the actual
  robots response. [Brave's crawler](https://search.brave.com/help/brave-search-crawler)
  follows Googlebot crawlability and uses no distinct advertised user-agent.
  Check [`site:uruk.page`](https://search.brave.com/search?q=site%3Auruk.page)
  as a spot check. Use [Submit URL](https://search.brave.com/submit-url)
  for priority or updated canonical pages, one full URL at a time. Use the
  public form in place of a sitemap dashboard.
- **Yandex.** Add `https://uruk.page/` to [Yandex Webmaster](https://webmaster.yandex.com/).
  [Verify ownership](https://yandex.com/support/webmaster/en/service/rights)
  by DNS or set `YANDEX_SITE_VERIFICATION`, rebuild and verify the HTML tag.
  Submit `https://uruk.page/sitemap.xml` in
  [Sitemap files](https://yandex.com/support/webmaster/en/indexing-options/sitemap)
  and review indexing diagnostics.
