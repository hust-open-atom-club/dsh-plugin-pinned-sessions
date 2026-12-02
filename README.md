# dsh-plugin-pinned-sessions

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

## Requirements

- DeepSeek Harness client `0.2.2-rc.5` (the plugin wraps the `sidebar.workspaces`
  occupant registered by `@deepseek-ai/dsh-client-ui-workspace`).

## Install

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
  "dependencies": { "dsh-plugin-pinned-sessions": "file:/path/to/dsh-plugin-pinned-sessions" },
  "dsh": {
    "profile": {
      "bundles": ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app", "dsh-plugin-pinned-sessions"]
    }
  }
}
```

## How it works

The host half (`lib/index.js`) has no behavior. The browser half
(`lib/client.js`) is a prebuilt client bundle in the DSH module-loader format:

1. It subscribes to `ctx.slots` for the `sidebar.workspaces` slot and wraps the
   registered occupant component (`WorkspaceBrowser`) so the `Pinned` block
   renders above it. The core browser keeps its search, tree, drag reorder and
   dialogs untouched.
2. The block reads the Workspace snapshot (`pinnedSessionIds`,
   `archivedSessionIds`, workspace membership) and the Session list snapshot,
   both through `useSyncExternalStore`, and calls
   `uiWorkspace.openSession` / `uiWorkspace.unpinSession` for its actions.
3. All styles come from the sidebar's own design tokens
   (`--dsw-alias-*`, `--dsw-radius-*`, `--dsh-sidebar-*`), so the block follows
   the active theme and the collapsed rail.

## Limits

- The block is a browser-side seat, not a new core slot: a future core release
  that renames `sidebar.workspaces` or stops exposing `uiWorkspace` requires
  updating this plugin.

## License

MulanPSL-2.0 — see [LICENSE](LICENSE).

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)
