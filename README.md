# URUK

[Visit Uruk](https://uruk.page/) · [Suggest a correction][correction]

Uruk is an open-source visual guide to 73 mathematical results from papers
written by AI models, taken from
[OpenAI's October 2026 release](https://github.com/openai/math/tree/4eaee87548250b2682affda7d05d947c05554bae).
Each article opens with a short film, explains the problem in plain language,
states the result and cites its sources. A dated label records whether
mathematicians have publicly reviewed it.

## Screenshots

### Home page

![Uruk home page with engraved ornaments reflected in water](docs/screenshots/home.png)

### All results

![Results roll and list with search and review-status filters](docs/screenshots/results.png)

### A film

Paper 074, the Kakeya problem, paused at 58 seconds as tubes swing into a bush.

![Paper 074's film beside the article's opening and its review label](docs/screenshots/film.png)

### On a phone

<img src="docs/screenshots/mobile-reading.png" width="390" alt="Paper 003's problem statement on a phone, with formulas" />

## Suggest a correction

[Open an issue][correction] with the article URL, the passage and your
suggested wording. Cite a page or theorem for a mathematical change, or link
the public review for a change to a review label.

To edit an article yourself, find its Markdown file by the number in its URL
(`/results/158/` is `158-plane-not-five-colorable.md`) in
[`src/content/results/`](https://github.com/Aleph1-9012/URUK/tree/alpha/src/content/results)
and open a pull request against `alpha`.

[correction]: https://github.com/Aleph1-9012/URUK/issues/new?body=Article%20URL%3A%0A%0APassage%3A%0A%0ASuggested%20change%3A%0A%0ASource%20%28if%20applicable%29%3A

## Run locally

You need Git, Bun and Node.js 22.22 or newer.

```sh
git clone --branch alpha https://github.com/Aleph1-9012/URUK.git
cd URUK
bun install --frozen-lockfile
bun run dev
```

Then open `http://127.0.0.1:4321`.

## Check a change

```sh
bun run verify              # types, content, tests and production build
bun run check:content       # articles only
bun run check:seo           # public HTML, sitemap and cards, after bun run build
bun run check:interactions  # browser behaviour, after bun run build
bun run check:screens       # layouts at every screen size
```

The browser checks use Chromium at `/usr/bin/chromium`. Run them one at a time.
For screen checks you can pass routes, e.g. `bun run check:screens / /results/074/`.
Set `URUK_SCREEN_WORKERS` to run several layouts in parallel on one preview
server (default 1, maximum 13). Screenshots go under `$TMPDIR/uruk-work/screens/`
or `/tmp/uruk-work/screens/`.

## Search and analytics

The static build generates the sitemap, structured data and social cards.
The [deployment checklist](docs/search-and-analytics.md) covers content dates,
optional verification codes, Cloudflare Web Analytics, IndexNow and submission
to search engines. All settings in [`.env.example`](.env.example) are optional.

### Trench social cards

The build uses [committed WebP stills](src/assets/social-plates/) to compose
1200 × 630 JPEGs. It never opens a browser. A new Trench uses Uruk's engraving
until its first still is available.

To change a frame, edit [`scripts/social-moments.ts`](scripts/social-moments.ts).
Each entry gives the film time in milliseconds and, optionally, a rectangle
around one complete diagram. Omit the rectangle for the entire film stage.
Unlisted films default to 68% of their duration.

```sh
bun run build
bun run generate:social-plates 074 158  # omit numbers to recapture all published films
bun run build
bun run check:seo
```

Only the capture step needs Chromium. It uses the browser checks' preview
port, so run it on its own. Inspect the JPEGs under `dist/social/` at full
size and thumbnail size, then commit the WebPs and any timing changes.
The SEO check compares each diagram with its card and flags missing curated
stills, blank frames, duplicates and text outside the safe area.

## Where things are

| Change | Folder |
| --- | --- |
| Article text and sources | [`src/content/results/`](src/content/results/) |
| Review labels | [`src/content/review-status.ts`](src/content/review-status.ts) |
| A film | [`src/components/visuals/`](src/components/visuals/), registered in [`src/content/visuals.ts`](src/content/visuals.ts) |
| Film player and controls | [`src/components/plate/`](src/components/plate/) |
| Search and results list | [`src/components/menu/`](src/components/menu/), [`src/components/roll/`](src/components/roll/) |
| Pages and layout | [`src/layouts/`](src/layouts/), [`src/pages/`](src/pages/) |

Articles are drafts until their file sets `draft: false`; production builds
leave drafts out unless `URUK_DRAFTS=1` is set.

## Licences

Code: [Apache License 2.0](LICENSE). Article text and review data:
[CC BY 4.0](LICENSE-CONTENT.md). Artwork, typefaces and the Uruk name and
logo have their own terms; see [NOTICE](NOTICE).
