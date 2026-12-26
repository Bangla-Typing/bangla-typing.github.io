# Lite Palo

Mobile-first reader for Prothom Alo. Plain HTML/CSS/JS, no build step.

## Setup

1. Back up your current site (or work on a new branch), then copy all these files into the repo, **including the `.github` folder**.
2. Repo → **Settings → Pages → Source → GitHub Actions**.
3. Repo → **Actions → Collect news and publish site → Run workflow**.
4. Open the site, then **Menu → Data source → Test connection**.

If the upload skips `.github`, use **Add file → Create new file**, name it `.github/workflows/collect.yml`, and paste the contents.

## Reading the test results

| Result | Meaning |
|---|---|
| Live list ✓ | The browser can call Prothom Alo directly. "got N" shows the page size it allows. |
| Live list ✗ "Failed to fetch" | Likely CORS. The saved archive still works. For live news and full articles, deploy `proxy/worker.js`. |
| Saved archive ✗ | The workflow has not run yet, or failed. Check the Actions log. |

Full article text always comes from the live API (directly or through the proxy). The archive stores headlines only.

## How the news is collected

- Every 20 minutes GitHub Actions reads `/api/v1/stories` page by page until it reaches news it already has.
- Stories are merged by id into one file per day; 7 days are kept (`KEEP_DAYS` in `scripts/collect.mjs`).
- They are saved on a `data` branch as a single commit, so the repo does not grow.

GitHub may delay or drop scheduled runs, and in public repos switches schedules off after 60 days without repository activity. If news stops updating, check the Actions tab and re-enable the workflow.

## Endpoints (unofficial use of Prothom Alo's Quintype API)

| Endpoint | Use |
|---|---|
| `/api/v1/stories?limit=&offset=&fields=` | Latest stories, paginated (default page is only 20) |
| `/api/v1/stories-by-slug?slug=` | Full article |
| `/api/v1/search?q=&limit=` | Search |
| `/api/v1/config` | Section list and ids |
| `/api/v1/stories?section-id=` | One section (documented by Quintype; check it on this site) |
| `/api/v1/collections/{slug}` | Editors' curated lists, not a complete feed |
| `/api/v1/advanced-search` | Archive search, not sorted by newest |

## Notes

- The online voice is an unofficial Google Translate endpoint. It can stop working, and article text is sent to Google.
- The content belongs to Prothom Alo. Keep this a personal reader, link to the originals, and check their terms before sharing it widely.
