<p align="center">
  <a href="https://biyori.moe"><img src=".github/readme/banner.webp" alt="Biyori. Watch it. Biyori logs it." width="100%" /></a>
</p>

<p align="center">
  <a href="https://github.com/Venipa/Biyori/releases/latest"><img src="https://img.shields.io/github/v/release/Venipa/Biyori?style=flat-square&label=release&labelColor=0e0c0c&color=ea3a2f" alt="Latest release" /></a>
  <img src="https://img.shields.io/badge/Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-0e0c0c?style=flat-square" alt="Windows, macOS, Linux" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-0e0c0c?style=flat-square&labelColor=0e0c0c" alt="License: Apache-2.0" /></a>
</p>

<p align="center">
  <a href="https://github.com/Venipa/Biyori/releases/latest"><b>Download</b></a> ·
  <a href="https://biyori.moe/docs/">Docs</a> ·
  <a href="https://biyori.moe/changelog/">Changelog</a>
</p>

Biyori is a desktop anime tracker. It notices what you are watching and updates your AniList, MyAnimeList or Kitsu list, so you don't have to.

![Biyori list as a poster wall](.github/readme/list.webp)

## What it does

| | | |
| :---: | --- | --- |
| **一** | **[Recognition](https://biyori.moe/docs/now-playing/)** | Reads your media player or streaming site and logs the episode |
| **二** | **[Accounts](https://biyori.moe/docs/anilist/)** | AniList, MyAnimeList (beta) and Kitsu (beta), with a separate history for each |
| **三** | **[Library](https://biyori.moe/docs/library/)** | Scans your folders, matches them to your list and plays the next episode |
| **四** | **[Torrents](https://biyori.moe/docs/torrents/)** | Follows RSS feeds, filters releases and hands them to your torrent client |
| **五** | **[Sharing](https://biyori.moe/docs/sharing/)** | Discord presence, webhooks and a local now-playing endpoint |

### [Statistics](https://biyori.moe/docs/statistics/)

Time watched, scores, genres, a watch calendar, and how your taste compares with the community.

![Biyori statistics page](.github/readme/statistics.webp)

### [Year recap](https://biyori.moe/docs/recap/)

Your year as story cards. Copy or save any card as an image, up to 4K.

![Biyori year recap story](.github/readme/recap.webp)

### [Skip openings and endings](https://biyori.moe/docs/now-playing/#skip-openings-and-endings) (experimental)

Shows a "Skip opening" button in mpv and mpv.net, or skips by itself. Biyori finds openings and endings from chapter names, or by comparing the sound of your episodes (MKV with AAC, two or more episodes of a show). Off by default: **Settings → Playback**.

### Seasons

See what is airing, what comes next and what is already on your list.

![Biyori seasons page](.github/readme/seasons.webp)

## Install

Get the latest build from [Releases](https://github.com/Venipa/Biyori/releases/latest). Biyori updates itself from there.

| Platform | File |
| --- | --- |
| Windows (x64) | `Biyori-<version>-setup.exe` |
| macOS (Apple silicon) | `Biyori-<version>-mac-arm64.dmg` |
| Linux (x64) | `Biyori-<version>-linux-x64.AppImage` |

The [install guide](https://biyori.moe/docs/install/) covers the first launch.

## Build from source

You need [Bun](https://bun.sh/) 1.4.4+, Node.js 24.22.1+ and [Rust](https://rustup.rs/).

```bash
bun install
bun run dev
```

Signing in to AniList or MyAnimeList needs your own client ids, see the [build guide](https://biyori.moe/docs/build/).

<details>
<summary><b>Scripts</b></summary>

| Command | What it does |
| --- | --- |
| `bun run dev` | Start the app in development (builds the Rust core first) |
| `bun run dev:fast` | Same, without the library scan at startup |
| `bun run build` | Typecheck and production build |
| `bun run typecheck` | Typecheck the app and packages |
| `bun run lint` | Biome check |
| `bun test` | Run the tests |
| `bun run docs:dev` | Docs site on http://localhost:3000 |
| `bun run --cwd apps/biyori build:win` | Windows installer (`build:mac` and `build:linux` for the others) |

</details>

<details>
<summary><b>Workspace</b></summary>

| Path | What it is |
| --- | --- |
| `apps/biyori` | Electron app (React, tRPC, SQLite) |
| `apps/docs` | Website and docs |
| `packages/hana` | Rust core: file names, matching, player detection |
| `packages/recognition` | Title matching |
| `packages/parser` | Video extensions and player markers, shared with hana |
| `packages/translations` | UI text |
| `packages/electron-trpc` | tRPC over Electron IPC |
| `packages/logger` | Logging |

</details>

## Thanks

[Taiga](https://taiga.moe/) ([source](https://github.com/erengy/taiga)) inspired the app layout. Thank you for existing; I have been using it for decades.

## License

[Apache-2.0](LICENSE)
