# @hust-open-atom-club/dsh-plugin-pinned-sessions

Pinned sessions as a **Pinned block at the top of the left sidebar**, next to
the workspace tree — the Codex-style layout.

- A pinned session shows up in the `Pinned` section **and** keeps its normal
  row inside its own workspace. The section is an alias: it never moves a
  session between workspaces, and it does not change workspace membership,
  order, or titles.
- Rows open the session in place (`uiWorkspace.openSession`), and the hover
  action unpins it.
- Nothing is stored twice: the section renders the existing registry-global pin
  set (`workspace.pinSession` / `workspace/unpinSession`), so pins made from
  the session row, the context menu, or a shortcut all appear here.
- Keyboard: a row is a tab stop, Enter/Space opens it, and Tab reaches its
  unpin action (Enter unpins).
- Collapsed rail renders no section; archived sessions and subagent children are
  filtered out; the current session is highlighted; disposing the plugin puts the
  core browser back exactly as it found it.

![Pinned section above the workspace tree](docs/pinned-section.png)

![The alias opens the session while it stays in its workspace](docs/pinned-alias-open.png)

The Plugins page lists it as **置顶会话 / Pinned sessions** with its own pin icon:
`locale/{zh,en}.json` carries the `meta.title`/`meta.description` pair, and
`exports["./icon"]` carries the 512×512 PNG the inventory serves.

## Requirements

- DeepSeek Harness client `0.2.2-rc.5` (the plugin wraps the `sidebar.workspaces`
  occupant registered by `@deepseek-ai/dsh-client-ui-workspace`).

## Install

From the npm registry into a DSH profile:

```bash
dsh plugin --profile desktop add @hust-open-atom-club/dsh-plugin-pinned-sessions
```

then add the package name to that profile's `dsh.profile.bundles` (the profile
`package.json` shown below). Restart DeepSeek Harness afterwards.

From a checkout (no registry), with the package's own linking script:

```bash
node install.mjs --dry-run          # print the plan for the desktop profile
node install.mjs                    # link the package, add the bundle layer
node install.mjs --uninstall        # remove the wiring again
node install.mjs --profile web      # a profile other than "desktop"
```

The script links this package into `$DSH_HOME/profiles/<profile>/node_modules`,
adds a `file:` dependency plus `dsh.profile.bundles` entry to the profile
`package.json` (keeping a `.bak-pinned-sessions` backup), and prints the restart
reminder. Restart DeepSeek Harness afterwards: profile bundles are read at Host
boot. The link means later edits to `lib/client.js` reach the page through the
client module graph without reinstalling.

Equivalent manual wiring:

```json
{
  "dependencies": { "@hust-open-atom-club/dsh-plugin-pinned-sessions": "file:/path/to/dsh-plugin-pinned-sessions" },
  "dsh": {
    "profile": {
      "bundles": [
        "@deepseek-ai/dsh-base",
        "@deepseek-ai/dsh-web-app",
        "@hust-open-atom-club/dsh-plugin-pinned-sessions"
      ]
    }
  }
}
```

## How it works

The host half (`lib/index.js`) has no behavior. The browser half
(`lib/client.js`) is a prebuilt client bundle in the DSH module-loader format:

1. It mounts the block beside the core browser inside the sidebar's browsing
   region, in its own React root, so the core browser keeps its search, tree,
   drag reorder, dialogs **and its state** untouched. Wrapping the registered
   occupant would be simpler, but replacing the component at that position makes
   React remount the browser — and the browser reads the shell-wide search
   request counter while mounting (`lastSearchRequest` starts at 0), so a
   remount after any search opened the search box by itself. The host renders
   only while the shell binds `data-sidebar-scrollport` (wide column) and is
   hidden on the 56px rail.
2. The block reads the Workspace snapshot (`pinnedSessionIds`,
   `archivedSessionIds`, workspace membership) and the Session list snapshot,
   both through `useSyncExternalStore`, and calls
   `uiWorkspace.openSession` / `uiWorkspace.unpinSession` for its actions.
3. All styles come from the sidebar's own design tokens
   (`--dsw-alias-*`, `--dsw-radius-*`, `--dsh-sidebar-*`), so the block follows
   the active theme and the collapsed rail.

## Limits

- The block is a browser-side host, not a new core slot: it anchors on the
  `data-sidebar-scrollport` / browsing-region structure of the sidebar shell, so
  a core release that renames either attribute or stops exposing `uiWorkspace`
  requires updating this plugin.

## Releasing

`.github/workflows/publish.yml` publishes over **npm trusted publishing**
(OIDC): the repository stores no npm token, and `npm publish` runs with
`--provenance` so the registry links every tarball to this workflow run.

One-time setup on npmjs.com — package settings → **Trusted Publisher** → GitHub
Actions:

| Field | Value |
|:--|:--|
| Organization or user | `hust-open-atom-club` |
| Repository | `dsh-plugin-pinned-sessions` |
| Workflow filename | `publish.yml` |
| Allowed actions | `npm publish` (direct) — stage publish is always allowed |

Equivalent CLI setup, with a locally authenticated npm:

```bash
npm trust github @hust-open-atom-club/dsh-plugin-pinned-sessions \
  --repo hust-open-atom-club/dsh-plugin-pinned-sessions --file publish.yml --allow-publish
```

The first successful publish has to happen within two days of creating the
configuration; that publish binds it to this repository's identity.

Then release with **Actions → publish → Run workflow**:

- `patch` / `minor` / `major` — the job runs `npm version`, pushes the release
  commit and tag to `main`, publishes, and creates the GitHub release. A
  version that is published, tagged *and* released counts as finished; anything
  else is an unfinished release, so a rerun continues it instead of bumping
  twice — and it publishes from the tagged commit, so the tarball always matches
  the release even when `main` has moved on.
- `none` — publishes the version already in `package.json` without bumping.

Pushing a `v*` tag yourself runs the same job, with a check that the tag matches
`package.json`; an already-published version is skipped so a failed release step
can be resumed. `main` must allow the bot commit: with branch protection enabled,
bump and merge a version PR first, then dispatch with `none`.

## License

MulanPSL-2.0 — see [LICENSE](LICENSE).

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)
