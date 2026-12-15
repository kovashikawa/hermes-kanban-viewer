# Hermes Kanban read-only viewer

A native **Hermes Desktop plugin** now ships from `plugin/`. It contains a strictly read-only gateway API and a native page at `/kanban-viewer` that follows the active gateway connection. See [plugin/README.md](plugin/README.md) for installation and guarantees.

The original standalone localhost viewer remains here as a browser fallback.

## Run it

```bash
python3 kanban_viewer.py
```

Defaults to `~/.hermes/kanban.db` (or `$HERMES_KANBAN_DB`, or `$HERMES_HOME/kanban.db`) and listens on `http://127.0.0.1:8787/`.

```bash
python3 kanban_viewer.py --db /path/to/kanban.db --port 8787
python3 kanban_viewer.py --verbose
```

Python 3.9 or newer. The server reads the database live on every request, so workers can keep writing while you browse. The page polls `/api/snapshot` every five seconds and refreshes only when the board fingerprint changes.

## Access from another Mac

The server stays on loopback. To use it from a laptop that can SSH to the machine running the viewer, forward a local port:

```bash
ssh -N -L 127.0.0.1:8787:127.0.0.1:8787 <ssh-alias-for-the-mini>
```

Leave that terminal open, then browse `http://127.0.0.1:8787/` on the laptop. Use `-fN` to put the tunnel in the background. The tunnel encrypts everything between the two machines and keeps the viewer unreachable from the network directly.

## Read-only guarantees

- The database is opened with SQLite URI `mode=ro`.
- `PRAGMA query_only = ON` is set and asserted before serving.
- The HTTP server implements only `GET` and `HEAD`; `POST`, `PUT`, `PATCH`, `DELETE` and `OPTIONS` return `405` with `Allow: GET, HEAD`.
- There are no endpoints that accept SQL, a file path or a write payload.
- The server binds to `127.0.0.1` only and rejects non-loopback `Host` headers.
- Attachment bytes are never served. The ticket drawer shows filename, size, content type, uploader and timestamp only.
- A missing database is reported as an error; it is never created or initialized.

## Views

| View | What it shows |
| --- | --- |
| Overview | Status counts, active runs with elapsed time and heartbeat, blocked/review tickets, status composition, recent activity |
| Board | Workflow columns with drag-order sorting for queues; scroll controls when columns overflow |
| Tickets | Search, status/assignee filters, sorting, link counts and branch names |
| Dependencies | Left-to-right graph of `task_links` with parent/child layering, arrowheads, clickable nodes and unlinked tickets |
| Agents | Per-profile task counts (Queued/Running/Blocked/Review/Done), run history, open tickets |
| Activity | Event timeline grouped by local day, filterable by event kind |

Click any ticket anywhere to open its drawer (`#/view/task/<id>` is deep-linkable). The drawer renders ticket markdown, properties, dependencies, runs, comments, attachments and the raw event history. `Esc` or a backdrop click closes it.

![Overview](docs/screenshots/overview.png)

![Dependency graph](docs/screenshots/dependencies.png)

## API

Everything the UI uses is available as JSON:

```text
GET /api/health          server status, methods, read-only flag
GET /api/snapshot        coherent board snapshot inside one read transaction
GET /api/tasks/<id>      one ticket with links, comments, runs, events, attachments
GET /static/*            index.html, app.js, style.css
```

The snapshot carries `meta.fingerprint` (a deterministic hash of tasks, links, active runs and row counters) so external monitors can tell whether the board changed without diffing every row.

## Demo data

A realistic fixture covering every workflow column and run state lives in `tests/fixture.py`:

```bash
python3 tests/fixture.py /tmp/kanban-demo.db
python3 kanban_viewer.py --db /tmp/kanban-demo.db --port 8788
```

It writes only to the path you pass and creates its attachment fixtures beside it.

## Tests

```bash
python3 -m unittest discover -s tests -v
```

The suite covers snapshot/detail shape, read-only method refusals, SQLite write refusal, path traversal, host validation, missing databases, fingerprint changes after an external commit and static asset serving.

## Project layout

```text
kanban_viewer.py       stdlib HTTP server, read-only SQLite reads, API routes
static/index.html      app shell
static/style.css       monochrome light/dark theme
static/app.js          vanilla JS views, markdown renderer, graph layout, polling
tests/fixture.py       schema-compatible demo board builder
tests/test_server.py   server and read-only guarantee tests
docs/screenshots/      captured views from the demo fixture
```
