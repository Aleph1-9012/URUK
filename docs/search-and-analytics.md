# Uruk search and analytics deployment checklist

The production origin is **https://uruk.page/**. Keep the trailing slash on page
URLs. Files such as `/sitemap.xml` and `/social/074.jpg` have no trailing slash.

## 1. Prepare the production build

- [ ] Set the optional values from [`.env.example`](../.env.example) in the
  production **build** environment. Locally, Bun reads a gitignored `.env`.
  Use only the public codes. Astro writes them into static output. Adding or
  changing one requires a rebuild. Keep `URUK_DRAFTS` unset in production.
- [ ] Choose the verification methods in steps 4–6 before building if you want
  to deploy all tags at once. The codes are the values inside `content="…"`.
- [ ] For IndexNow, generate a stable key once with `openssl rand -hex 16`.
  Set `INDEXNOW_KEY` in the build and post-deploy environments. The build emits
  `/<key>.txt` containing the key. Leave it empty to omit the file.
- [ ] Prefer full Git history. In GitHub Actions set `fetch-depth: 0` on checkout.
  Check with `git rev-parse --is-shallow-repository`. A shallow or missing
  history leaves inferred dates out of the sitemap and structured data.
- [ ] Run `bun install --frozen-lockfile`, `bun run build`, then
  `bun run check:seo` with the same environment. Deploy that production
  `dist/` through the existing Cloudflare Workers Static Assets deployment.
  Keep the output of `check:screens` local because it includes drafts.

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

## 2. Configure Cloudflare once

- [ ] In **Web Analytics → Manage site**, choose **Enable with JS Snippet
  installation** for `uruk.page`. Copy the snippet's token into
  `CLOUDFLARE_ANALYTICS_TOKEN`. Astro adds one deferred beacon.
  **Keep automatic edge injection off when using the Astro beacon.** If you
  already use edge injection, leave the environment variable empty. Avoid
  a second Zaraz or tag-manager installation. See [Cloudflare setup](https://developers.cloudflare.com/web-analytics/get-started/).
- [ ] Check [Managed robots.txt / Bot Preference Sync](https://developers.cloudflare.com/bots/additional-configurations/managed-robots-txt/).
  Cloudflare can prepend its own directives. Inspect the live response after
  deployment and after any policy change.
- [ ] Review [AI Crawl Control](https://developers.cloudflare.com/ai-crawl-control/),
  [Bot Fight Mode](https://developers.cloudflare.com/bots/get-started/bot-fight-mode/)
  and Security Events for unexpected challenges or blocks on pages, assets and
  crawler files. Confirm access for Googlebot, Bingbot, YandexBot and AI search
  crawlers such as [OAI-SearchBot](https://developers.openai.com/api/docs/bots/).
  Search and model-training permissions are separate decisions.
- [ ] Visit a result with extensions disabled. In DevTools confirm one
  `beacon.min.js` load and a successful RUM request, then look for traffic in
  Web Analytics. Browsers and extensions may block the beacon. Compare trends
  with Cloudflare traffic and webmaster search reports. Edge requests include
  bots and assets, so they do not represent individual readers.

## 3. Check the live deployment

Run from a shell with `curl` and `xmllint`. Expect 200 on each printed URL
without following redirects. The slashless result should redirect to
`/results/074/`. The HTML should contain the canonical, social tags and JSON-LD
without an indexing restriction. Check that the sitemap count matches the
production SEO check.

```sh
site=https://uruk.page
for path in / /about/ /how-we-check/ /results/ /results/074/ /robots.txt /sitemap.xml /social/074.jpg; do
  curl -sS -o /dev/null -w '%{response_code} %{content_type} %{url_effective}\n' "$site$path"
done
curl -sSI "$site/results/074" | grep -iE '^(HTTP/|location:)'
curl -fsS "$site/robots.txt"
curl -fsS "$site/sitemap.xml" | xmllint --noout -
curl -fsS "$site/sitemap.xml" | xmllint --xpath 'count(//*[local-name()="url"])' -
curl -sSI "$site/results/074/" | grep -iE '^(HTTP/|x-robots-tag:)'
curl -fsS "$site/results/074/" | grep -Eo '<(title|meta|link rel="canonical"|script type="application/ld\+json")[^>]*>[^<]*'
curl -fsS "$site/" | grep -o 'static.cloudflareinsights.com/beacon.min.js' | wc -l
```

Check the [Kakeya preview](https://uruk.page/social/074.jpg) and paste
`https://uruk.page/results/074/` into the [Sharing Debugger](https://developers.facebook.com/tools/debug/)
and [Schema.org Validator](https://validator.schema.org/). Compare the preview
and review label with the article. Refresh the platform's cache after a correction.

## 4. Google Search Console

1. Add `uruk.page` as a **Domain** property in [Search Console](https://search.google.com/search-console).
   Publish Google's TXT record at the DNS root and verify. This covers all
   protocols and subdomains. Alternatively add the **URL prefix**
   `https://uruk.page/`, choose **HTML tag**, build with
   `GOOGLE_SITE_VERIFICATION`, then verify. Keep the chosen proof in place.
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
