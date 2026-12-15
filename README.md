# Hermes Kanban Viewer

[![ci](https://github.com/kovashikawa/hermes-kanban-viewer/actions/workflows/ci.yml/badge.svg)](https://github.com/kovashikawa/hermes-kanban-viewer/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-black.svg)](LICENSE)

A read-only control room for [Hermes Agent](https://hermes-agent.nousresearch.com/) Kanban boards. Agents keep writing to `kanban.db`; this watches the board without ever holding a write handle.

It ships in two forms from one codebase:

- **Native Hermes Desktop plugin** (`plugin/`): a page at `/kanban-viewer` that follows the active gateway connection, backed by a GET-only API mounted beside the gateway. This is the primary form.
- **Standalone localhost server** (`kanban_viewer.py` + `static/`): a standard-library Python server for machines without the Desktop app, or for browsing a board over an SSH tunnel.

![Overview](docs/screenshots/overview.png)

## Install the Desktop plugin

```bash
hermes plugins install kovashikawa/hermes-kanban-viewer/plugin
hermes plugins enable kanban-viewer
```

The install places the package under `$HERMES_HOME/plugins/kanban-viewer/`. Hermes Desktop scans that folder for `desktop/plugin.js` and loads the page within a few seconds; if it does not appear, run **Reload desktop plugins** from the command palette.

Against a remote gateway, the backend half has to live on the gateway machine and the Desktop half on the machine running Hermes Desktop. [plugin/README.md](plugin/README.md) covers that split, the exact API routes, and the disclosures a reviewer would ask for.

Requires Hermes `>=1.0.0`. The plugin passes `hermes plugins validate` with one expected warning: it imports `hermes_cli.kanban_db` and `hermes_cli.kanban_db_boards` to resolve board paths, which the catalog flags as private core imports.

## Run the standalone server

```bash
python3 kanban_viewer.py
```

Defaults to `~/.hermes/kanban.db` (or `$HERMES_KANBAN_DB`, or `$HERMES_HOME/kanban.db`) and listens on `http://127.0.0.1:8787/`. Python 3.9 or newer, no dependencies.

```bash
python3 kanban_viewer.py --db /path/to/kanban.db --port 8787
python3 kanban_viewer.py --verbose
```

The server reads the database live on every request. The page polls `/api/snapshot` every five seconds and re-renders only when the board fingerprint changes, so search input and drawer scroll survive a refresh.

To browse a board on another machine, keep the server on loopback and tunnel:

```bash
ssh -N -L 127.0.0.1:8787:127.0.0.1:8787 <ssh-alias>
```

## Read-only guarantees

Both forms share the same engine and the same rules:

- SQLite is opened with URI `mode=ro`; `PRAGMA query_only = ON` is set and asserted before any query.
- Only `GET` and `HEAD` exist. `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS` return `405` with `Allow: GET, HEAD`.
- No endpoint accepts SQL, a filesystem path, or a write payload. Board slugs are validated; task ids are parameterized.
- The standalone server binds to `127.0.0.1` only and rejects non-loopback `Host` headers.
- Attachment bytes are never served; the drawer shows filename, size, content type, uploader, and timestamp.
- A missing database is an error, never created or initialized.

The test suite proves each of these, including that a write attempt through the engine raises and that the database digest is unchanged after a request storm.

## Views

| View | What it shows |
| --- | --- |
| Overview | Status counts, active runs with elapsed time and heartbeat, blocked and review tickets, status composition, recent activity |
| Board | Workflow columns with queue ordering; scroll controls appear when columns overflow |
| Tickets | Search, status and assignee filters, sorting, link counts, branch names |
| Dependencies | Left-to-right graph of `task_links` with parent/child layering, arrowheads, clickable nodes, and unlinked tickets |
| Agents | Per-profile task counts (Queued, Running, Blocked, Review, Done), run history, open tickets |
| Activity | Event timeline grouped by local day, filterable by event kind |

Any ticket opens a drawer with its markdown, properties, dependencies, runs, comments, attachment metadata, and raw event history. In the standalone UI the drawer is deep-linkable as `#/<view>/task/<id>`; `Esc` or a backdrop click closes it.

![Dependency graph](docs/screenshots/dependencies.png)

## API

```text
GET /api/health          server status, methods, read-only flag
GET /api/snapshot        coherent board snapshot inside one read transaction
GET /api/tasks/<id>      one ticket with links, comments, runs, events, attachments
```

The plugin exposes the same shape under `/api/plugins/kanban-viewer/` plus `GET /boards` for multi-board homes. The snapshot carries `meta.fingerprint`, a deterministic hash over tasks, links, active runs (heartbeat excluded), and row counters, so a monitor can tell whether the board changed without diffing rows.

## Demo data

`tests/fixture.py` builds a schema-compatible board that covers every workflow column, blocked and review tickets, active and crashed runs, links, comments, and attachments. It writes only to the path you pass.

```bash
python3 tests/fixture.py /tmp/kanban-demo.db
python3 kanban_viewer.py --db /tmp/kanban-demo.db --port 8788
```

The screenshots in `docs/screenshots/` were captured from this fixture.

## Tests

```bash
python3 -m unittest discover -s tests -v          # server + engine, stdlib only
hermes plugins validate plugin                     # the catalog admission gate
```

The plugin API tests need Hermes and FastAPI on the path; see [CONTRIBUTING.md](CONTRIBUTING.md) for the exact command. CI runs the standalone suite on Python 3.9, 3.12, and 3.14, and validates the plugin against a fresh checkout of Hermes core.

## Layout

```text
plugin/                    installable Hermes package (plugin.yaml, read-only engine, GET API, Desktop page)
kanban_viewer.py           stdlib HTTP server for the standalone form
static/                    standalone UI: vanilla JS views, markdown renderer, graph layout, polling
tests/fixture.py           demo board builder
tests/test_server.py       standalone server and read-only guarantee tests
tests/test_plugin_engine.py read-only engine tests
tests/test_plugin_api.py   FastAPI route tests (skipped without Hermes)
docs/screenshots/          captured views from the demo fixture
```

## Contributing and security

Small PRs with a self-written description are welcome; the process is in [CONTRIBUTING.md](CONTRIBUTING.md). Anything that lets the viewer write to a board is a security bug and goes through [SECURITY.md](SECURITY.md), not a public issue.

## License

[MIT](LICENSE)
