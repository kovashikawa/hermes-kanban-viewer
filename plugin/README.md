# Kanban Viewer for Hermes

A read-only, native Hermes Desktop view of a Hermes Kanban board. One package ships both halves: a strictly read-only SQLite backend that runs beside the gateway, and a Desktop page that follows the active gateway connection.

## What it shows

- **Overview**: ticket counts, status composition, active runs, blocked and review items, recent activity.
- **Board**: workflow columns with clickable cards.
- **Tickets**: search, status and assignee filters, sorting, and a detail drawer.
- **Dependencies**: parent to child links and unlinked tickets; each node opens the ticket drawer.
- **Agents**: per-profile task counts by stage, run totals, and open tickets.
- **Activity**: recent events, filterable by kind.

The ticket drawer shows description, properties, result, dependencies, runs, comments, attachment metadata, and event history. It has no edit, move, comment, create, delete, or upload controls.

## Layout

```text
plugin/
├── plugin.yaml
├── __init__.py
├── kanban_readonly.py       # SQLite mode=ro engine, shared read helpers
├── dashboard/
│   ├── manifest.json        # API-only dashboard manifest
│   └── plugin_api.py        # GET /api/plugins/kanban-viewer/*
└── desktop/
    └── plugin.js            # native Desktop page, nav row and palette command
```

## Installing

The backend half must live on each gateway whose board you want to read. The Desktop half lives once on the machine running Hermes Desktop. The page uses `ctx.rest`, so it always calls the gateway of the active connection, whether that is local, SSH, or another server.

### Local development install

From the repository root:

```bash
ln -s "$PWD/plugin" "$HOME/.hermes/plugins/kanban-viewer"
hermes plugins enable kanban-viewer
```

Then place the Desktop half in the Desktop app's plugin folder:

```bash
mkdir -p "$HOME/.hermes/desktop-plugins/kanban-viewer"
cp plugin/desktop/plugin.js "$HOME/.hermes/desktop-plugins/kanban-viewer/plugin.js"
```

The Desktop app normally picks up a new plugin folder within a few seconds. If it does not appear, use the command palette and run **Reload desktop plugins**. It ships with `defaultEnabled: true`, so it loads as soon as it is seen.

### Remote gateway

Against a remote gateway the desktop app's machine and the gateway's machine are separate filesystems. Install or symlink the package on the gateway so its `dashboard/plugin_api.py` route is mounted and enabled. Put `desktop/plugin.js` on the Desktop machine under its own `desktop-plugins/kanban-viewer/` directory. The Desktop page then follows whichever connection is active. If another gateway has no `kanban-viewer` package enabled, the page shows a clear error instead of falling back to another host.

## Read-only guarantees

- Every SQLite connection uses the URI `mode=ro` and sets `PRAGMA query_only = ON`, then asserts the setting.
- Board resolution only reads Hermes's board metadata and path helpers. The plugin never calls `init_db`, migrations, readiness recomputation, or any write method.
- The API defines only `GET` routes: `/health`, `/boards`, `/snapshot`, and `/tasks/{task_id}`. Other HTTP methods return `405`.
- The board slug is validated against the Kanban slug grammar before use, and task ids are parameterized. There is no arbitrary SQL or filesystem path input.
- The Desktop plugin only calls its own `/api/plugins/kanban-viewer` namespace through `ctx.rest`.
- Attachment metadata is shown; file bytes are never served.

## Gateway-agnostic behavior

The Desktop half has no host, port, tunnel, or URL baked in. Query keys and the selected board are scoped by `host.state.connectionId`. Changing connections gives a fresh cache scope and follows the active gateway, matching the bundled Kanban plugin's pattern.

Each board is still owned by one gateway. This plugin reads the board of the gateway currently selected. To see the same board from another Hermes server, connect Desktop to the gateway that owns it, or share the board database deliberately using Hermes's documented shared-home caveats.

## Disclosures

- **Local reads**: opens `kanban.db` files under the active Hermes root (default board, or named boards selected from `/boards`) in SQLite read-only mode.
- **Network**: none. No telemetry.
- **Storage**: no files, cookies, or plugin state are written by this plugin.
- **Credentials**: none.
- **Background work**: none beyond React Query polling while the page is open.
- **Core imports**: `dashboard/plugin_api.py` imports `hermes_cli.kanban_db` and `hermes_cli.kanban_db_boards` for board path and metadata resolution. This is flagged by `hermes plugins validate` as a private-core-import warning, not a failure.

## Tests

From the repository root:

```bash
python3 -m unittest discover -s tests -v
```

The plugin engine tests use only the standard library and a fixture database. To run the API tests under Hermes and FastAPI:

```bash
PYTHONPATH="$HOME/.hermes/hermes-agent" \
  "$HOME/.hermes/hermes-agent/venv/bin/python" \
  -m unittest discover -s tests -p test_plugin_api.py -v
```

## License

MIT
