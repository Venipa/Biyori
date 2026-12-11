# Docs site

Fumadocs site for Biyori, on TanStack Start (Vite), prerendered to static files in `out/`.

## Env (build-time)

| Variable | Example | Notes |
| --- | --- | --- |
| `REPO_OWNER` | from Actions | GitHub owner |
| `REPO_NAME` | from Actions | Repository name |
| `REPO_URL` | `https://github.com/owner/repo` | Parsed if owner/name omitted |
| `REPO_TITLE` | `Biyori` | Display title |
| `REPO_BRANCH` | default branch | For blob/edit links |
| `REPO_STARS` | from Actions | Stargazer count for hero |
| `VITE_SITE_URL` | Pages base URL | Sets the base path (`NEXT_PUBLIC_URL` is still read) |
| `GITHUB_TOKEN` | Actions token | Higher GitHub API rate limit |

CI sets these in `.github/workflows/docs.yml`.

## Local

```bash
bun install
# optional: cp apps/docs/.env.docs.local.example apps/docs/.env.docs.local
bun run docs:dev
```

Open http://localhost:3000 (no basePath).

When `VITE_SITE_URL` is unset, OG/meta use `http://localhost:3000/...` instead of production Pages. Set `VITE_SITE_URL` (or `GITHUB_PAGES=true` via `build:pages`) to mirror the `/repo` deploy prefix.

Env file: `apps/docs/.env.docs.local` (gitignored). Loaded via `vite.config.ts` / `scripts/build.mjs`.

LAN preview: `bun run --cwd apps/docs dev -- --host`.

`bun run docs:build` writes the static site to `apps/docs/out/` (serve it with `bun run --cwd apps/docs start`).

## Static build (GitHub Pages)

```bash
REPO_OWNER=Venipa REPO_NAME=biyori REPO_TITLE=Biyori \
VITE_SITE_URL=https://venipa.github.io/biyori \
bun run docs:build:pages
```
