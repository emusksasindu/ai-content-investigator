# Content Investigator v2

Universal Facebook content investigator — marketplace, posts, groups, or any URL.  
Run investigations from the **dashboard** or CLI. Dynamic attributes, relational SQLite, image downloads.

## Quick start

```bash
npm install
npx playwright install chromium
npm run cursor-login
npm run login          # Facebook session

npm run dev            # API :3001 + Dashboard :5173
```

Open http://localhost:5173 → use **Start investigation** form (no terminal needed).

## Dashboard features

- Run investigations (platform, query, location, max items)
- Live progress polling while agent runs
- Dynamic finding cards (renders all extracted JSON attributes)
- Proper date/time formatting
- Investigation history with status badges

## Platforms

| ID | Target |
|----|--------|
| `facebook_marketplace` | Marketplace search |
| `facebook_posts` | Post search |
| `facebook_groups` | Group search |
| `custom_url` | Any Facebook URL |

## CLI (optional)

```bash
npm run investigate -- -q "iPhone" -p facebook_marketplace -l Colombo -m 5
npm run investigations
npm run findings
npm run reset-db       # wipe all data
```

## Architecture

```
Dashboard → POST /api/investigations → Investigation Runner
                                              ↓
                                    Cursor SDK + custom tools
                                              ↓
                              SQLite v3 (findings + attributes_json)
```

### Schema (v3)

- `investigations` — run metadata + status + progress
- `content_items` — canonical items (any platform)
- `investigation_findings` — snapshots with `attributes_json` (dynamic)
- `publishers`, `contacts`, `finding_media`

### Agent tools

`navigate_to`, `search_content`, `extract_feed_items`, `open_item`, `extract_item_detail`, `save_finding`, `get_baseline_attributes`, `finish`

Baseline attributes are defined in `src/domain/attributes.js`. The agent adds extra keys to `attributes_json` as it discovers them.

## Environment

```env
CURSOR_MODEL=composer-2.5
API_PORT=3001
HEADLESS=false
```
