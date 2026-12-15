#!/usr/bin/env python3
"""Read-only localhost viewer for Hermes Kanban SQLite boards.

The board database is opened with SQLite URI ``mode=ro`` and guarded with
``PRAGMA query_only = ON``. The HTTP server exposes only GET/HEAD routes,
never accepts SQL from clients, binds to loopback, and has no write endpoints.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import mimetypes
import os
import sqlite3
import sys
import time
import urllib.parse
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

APP_VERSION = "0.1.0"
ROOT = Path(__file__).resolve().parent
STATIC_DIR = ROOT / "static"
DEFAULT_PORT = 8787
LOOPBACK_HOSTS = {"127.0.0.1", "localhost", "::1"}

CSP = (
    "default-src 'self'; "
    "script-src 'self'; "
    "style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data:; "
    "connect-src 'self'; "
    "font-src 'self'; "
    "base-uri 'none'; "
    "form-action 'none'; "
    "frame-ancestors 'none'"
)

STATUS_ORDER = (
    "triage",
    "todo",
    "scheduled",
    "ready",
    "running",
    "blocked",
    "review",
    "done",
    "archived",
)


class ViewerError(Exception):
    """Expected, user-facing viewer error."""


class TaskNotFound(ViewerError):
    """The requested ticket id does not exist."""


def default_db_path() -> Path:
    env_db = os.environ.get("HERMES_KANBAN_DB")
    if env_db:
        return Path(env_db).expanduser()
    hermes_home = os.environ.get("HERMES_HOME")
    if hermes_home:
        return Path(hermes_home).expanduser() / "kanban.db"
    return Path.home() / ".hermes" / "kanban.db"


def display_path(db_path: Path) -> str:
    try:
        home = Path.home().resolve()
        resolved = db_path.expanduser().resolve()
        rel = resolved.relative_to(home)
        return "~/" + rel.as_posix()
    except Exception:
        return str(db_path)


def open_read_only(db_path) -> tuple[sqlite3.Connection, Path]:
    """Open ``db_path`` in strict SQLite read-only mode.

    Returns ``(connection, resolved_path)``. Raises :class:`ViewerError` when
    the file is missing, is not a database, or cannot be opened read-only.
    """
    raw = Path(db_path).expanduser()
    try:
        resolved = raw.resolve(strict=True)
    except FileNotFoundError as exc:
        raise ViewerError("Board database not found: %s" % raw) from exc
    if not resolved.is_file():
        raise ViewerError("Board path is not a file: %s" % raw)

    uri = resolved.as_uri() + "?mode=ro"
    try:
        conn = sqlite3.connect(uri, uri=True, timeout=2.0)
    except sqlite3.Error as exc:
        raise ViewerError("Could not open board database read-only: %s" % exc) from exc

    conn.row_factory = sqlite3.Row
    try:
        conn.isolation_level = None
        conn.execute("PRAGMA query_only = ON")
        guard = conn.execute("PRAGMA query_only").fetchone()[0]
        if int(guard) != 1:
            raise ViewerError("SQLite did not confirm query_only=ON")
    except Exception:
        conn.close()
        raise
    return conn, resolved


def _tables(conn: sqlite3.Connection) -> set[str]:
    rows = conn.execute(
        "SELECT name FROM sqlite_master WHERE type IN ('table', 'view')"
    ).fetchall()
    return {str(r["name"]) for r in rows}


def _parse_jsonish(value):
    if value is None:
        return None
    if isinstance(value, (dict, list, int, float, bool)):
        return value
    if isinstance(value, str):
        text = value.strip()
        if not text:
            return value
        try:
            return json.loads(text)
        except Exception:
            return value
    return value


def _row_dict(row: sqlite3.Row) -> dict:
    return {key: row[key] for key in row.keys()}


def _to_int(value, default=0):
    try:
        return int(value)
    except Exception:
        return default


def build_snapshot(db_path) -> dict:
    """Read a coherent board snapshot inside one read-only transaction."""
    conn, path = open_read_only(db_path)
    try:
        conn.execute("BEGIN")
        tables = _tables(conn)
        if "tasks" not in tables:
            raise ViewerError(
                "This database has no tasks table. Is it a Hermes kanban.db?"
            )

        tasks = [_row_dict(r) for r in conn.execute("SELECT * FROM tasks")]

        links: list[list[str]] = []
        if "task_links" in tables:
            try:
                links = [
                    [str(r["parent_id"]), str(r["child_id"])]
                    for r in conn.execute("SELECT parent_id, child_id FROM task_links")
                ]
            except sqlite3.Error:
                links = []
        links = sorted({(p, c) for p, c in links if p and c})
        links = [[p, c] for p, c in links]

        comment_counts: dict[str, int] = {}
        comment_max_id = 0
        if "task_comments" in tables:
            try:
                for r in conn.execute(
                    "SELECT task_id, COUNT(*) AS n, MAX(id) AS max_id "
                    "FROM task_comments GROUP BY task_id"
                ):
                    comment_counts[str(r["task_id"])] = int(r["n"] or 0)
                    comment_max_id = max(comment_max_id, int(r["max_id"] or 0))
            except sqlite3.Error:
                pass

        attachment_counts: dict[str, int] = {}
        attachment_max_id = 0
        if "task_attachments" in tables:
            try:
                for r in conn.execute(
                    "SELECT task_id, COUNT(*) AS n, MAX(id) AS max_id "
                    "FROM task_attachments GROUP BY task_id"
                ):
                    attachment_counts[str(r["task_id"])] = int(r["n"] or 0)
                    attachment_max_id = max(
                        attachment_max_id, int(r["max_id"] or 0)
                    )
            except sqlite3.Error:
                pass

        all_runs: list[dict] = []
        if "task_runs" in tables:
            try:
                all_runs = [_row_dict(r) for r in conn.execute("SELECT * FROM task_runs")]
            except sqlite3.Error:
                all_runs = []

        run_counts: dict[str, dict] = {}
        run_stats_by_profile: dict[str, dict] = {}
        run_max_id = 0
        for run in all_runs:
            run_id = _to_int(run.get("id"))
            run_max_id = max(run_max_id, run_id)
            task_id = str(run.get("task_id") or "")
            entry = run_counts.setdefault(task_id, {"count": 0, "active": 0})
            entry["count"] += 1
            status = str(run.get("status") or "")
            if status == "running":
                entry["active"] += 1

            profile = str(run.get("profile") or "unassigned")
            stats = run_stats_by_profile.setdefault(
                profile,
                {
                    "total": 0,
                    "completed": 0,
                    "failed": 0,
                    "active": 0,
                    "blocked": 0,
                    "last_started_at": None,
                },
            )
            stats["total"] += 1
            outcome = str(run.get("outcome") or "")
            if status == "running":
                stats["active"] += 1
            elif outcome == "completed" or status == "done":
                stats["completed"] += 1
            elif outcome in ("crashed", "timed_out", "spawn_failed") or status in (
                "crashed",
                "failed",
                "timed_out",
            ):
                stats["failed"] += 1
            else:
                stats["blocked"] += 1
            started_at = _to_int(run.get("started_at"), 0)
            if started_at:
                last = stats.get("last_started_at") or 0
                stats["last_started_at"] = max(last, started_at)

        # Active runs, newest first, annotated with their task summary.
        task_titles = {str(t.get("id")): t.get("title") for t in tasks}
        active_runs = []
        for run in all_runs:
            if str(run.get("status") or "") != "running":
                continue
            task_id = str(run.get("task_id") or "")
            active_runs.append(
                {
                    "id": _to_int(run.get("id")),
                    "task_id": task_id,
                    "task_title": task_titles.get(task_id),
                    "profile": run.get("profile"),
                    "status": run.get("status"),
                    "started_at": _to_int(run.get("started_at"), 0),
                    "last_heartbeat_at": (
                        _to_int(run.get("last_heartbeat_at"), 0) or None
                    ),
                    "worker_pid": run.get("worker_pid"),
                    "max_runtime_seconds": run.get("max_runtime_seconds"),
                    "summary": run.get("summary"),
                    "outcome": run.get("outcome"),
                }
            )
        active_runs.sort(
            key=lambda r: (r.get("started_at") or 0, r.get("id") or 0), reverse=True
        )

        last_events: dict[str, int] = {}
        event_count = 0
        max_event_id = 0
        recent_events: list[dict] = []
        if "task_events" in tables:
            try:
                for r in conn.execute(
                    "SELECT task_id, COUNT(*) AS n, MAX(created_at) AS last_at, "
                    "MAX(id) AS max_id FROM task_events GROUP BY task_id"
                ):
                    tid = str(r["task_id"])
                    last_events[tid] = _to_int(r["last_at"], 0)
                    event_count += int(r["n"] or 0)
                    max_event_id = max(max_event_id, _to_int(r["max_id"], 0))
                for r in conn.execute(
                    "SELECT id, task_id, run_id, kind, payload, created_at "
                    "FROM task_events ORDER BY id DESC LIMIT 250"
                ):
                    event = _row_dict(r)
                    event["payload"] = _parse_jsonish(event.get("payload"))
                    event["task_title"] = task_titles.get(str(event.get("task_id")))
                    recent_events.append(event)
            except sqlite3.Error:
                recent_events = []

        by_status: dict[str, int] = {}
        for task in tasks:
            status = str(task.get("status") or "unknown")
            by_status[status] = by_status.get(status, 0) + 1

        # Annotate task rows for cards and tables.
        parent_map: dict[str, list[str]] = {}
        child_map: dict[str, list[str]] = {}
        for parent_id, child_id in links:
            child_map.setdefault(parent_id, []).append(child_id)
            parent_map.setdefault(child_id, []).append(parent_id)

        for task in tasks:
            tid = str(task.get("id"))
            task["parent_ids"] = sorted(parent_map.get(tid, []))
            task["child_ids"] = sorted(child_map.get(tid, []))
            task["comment_count"] = int(comment_counts.get(tid, 0))
            task["attachment_count"] = int(attachment_counts.get(tid, 0))
            rc = run_counts.get(tid, {"count": 0, "active": 0})
            task["run_count"] = int(rc["count"])
            task["active_run_count"] = int(rc["active"])
            last_event_at = last_events.get(tid)
            task["last_event_at"] = last_event_at
            activity_times = [
                _to_int(task.get("created_at"), 0),
                _to_int(task.get("started_at"), 0),
                _to_int(task.get("completed_at"), 0),
                _to_int(last_event_at, 0),
            ]
            task["last_activity_at"] = max(activity_times) if activity_times else 0
            # Keep board cards light; full fields come from the detail endpoint.
            for heavy in ("body", "result", "skills", "workspace_path", "claim_lock"):
                task.pop(heavy, None)

        tasks.sort(
            key=lambda t: (
                _to_int(t.get("created_at"), 0),
                str(t.get("id") or ""),
            ),
            reverse=True,
        )

        stat_now = path.stat()
        signature_payload = {
            "tasks": tasks,
            "links": links,
            "active_runs": [
                {k: v for k, v in r.items() if k != "last_heartbeat_at"}
                for r in active_runs
            ],
            "event_max_id": max_event_id,
            "event_count": event_count,
            "comment_max_id": comment_max_id,
            "attachment_max_id": attachment_max_id,
            "run_max_id": run_max_id,
        }
        fingerprint = hashlib.sha1(
            json.dumps(signature_payload, sort_keys=True, default=str).encode("utf-8")
        ).hexdigest()[:16]

        now = int(time.time())
        return {
            "meta": {
                "app_version": APP_VERSION,
                "generated_at": now,
                "db_path": display_path(path),
                "db_size": stat_now.st_size,
                "db_mtime": int(stat_now.st_mtime),
                "read_only": True,
                "query_only": True,
                "sqlite_version": sqlite3.sqlite_version,
                "fingerprint": fingerprint,
                "status_order": list(STATUS_ORDER),
            },
            "counts": {
                "total": len(tasks),
                "by_status": by_status,
                "active_runs": len(active_runs),
                "events": event_count,
            },
            "tasks": tasks,
            "links": links,
            "active_runs": active_runs,
            "run_stats": run_stats_by_profile,
            "recent_events": recent_events,
        }
    except sqlite3.Error as exc:
        raise ViewerError("SQLite read failed: %s" % exc) from exc
    finally:
        try:
            conn.rollback()
        except Exception:
            pass
        conn.close()


def build_task_detail(db_path, task_id: str) -> dict:
    """Read one task with all related rows inside a read-only transaction."""
    conn, _path = open_read_only(db_path)
    try:
        conn.execute("BEGIN")
        tables = _tables(conn)
        if "tasks" not in tables:
            raise ViewerError(
                "This database has no tasks table. Is it a Hermes kanban.db?"
            )

        row = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
        if row is None:
            raise TaskNotFound("Ticket not found: %s" % task_id)
        task = _row_dict(row)
        for key in ("skills",):
            if key in task and isinstance(task.get(key), str):
                task[key] = _parse_jsonish(task[key])

        parents = []
        children = []
        if "task_links" in tables:
            try:
                for r in conn.execute(
                    "SELECT l.parent_id AS id, t.title AS title, t.status AS status, "
                    "t.assignee AS assignee FROM task_links l "
                    "LEFT JOIN tasks t ON t.id = l.parent_id "
                    "WHERE l.child_id = ? ORDER BY l.parent_id",
                    (task_id,),
                ):
                    parents.append(_row_dict(r))
                for r in conn.execute(
                    "SELECT l.child_id AS id, t.title AS title, t.status AS status, "
                    "t.assignee AS assignee FROM task_links l "
                    "LEFT JOIN tasks t ON t.id = l.child_id "
                    "WHERE l.parent_id = ? ORDER BY l.child_id",
                    (task_id,),
                ):
                    children.append(_row_dict(r))
            except sqlite3.Error:
                pass

        comments = []
        if "task_comments" in tables:
            try:
                comments = [
                    _row_dict(r)
                    for r in conn.execute(
                        "SELECT id, task_id, author, body, created_at FROM task_comments "
                        "WHERE task_id = ? ORDER BY created_at ASC, id ASC",
                        (task_id,),
                    )
                ]
            except sqlite3.Error:
                comments = []

        runs = []
        if "task_runs" in tables:
            try:
                for r in conn.execute(
                    "SELECT * FROM task_runs WHERE task_id = ? ORDER BY id DESC",
                    (task_id,),
                ):
                    run = _row_dict(r)
                    if isinstance(run.get("metadata"), str):
                        run["metadata"] = _parse_jsonish(run.get("metadata"))
                    runs.append(run)
            except sqlite3.Error:
                runs = []

        events = []
        if "task_events" in tables:
            try:
                for r in conn.execute(
                    "SELECT id, task_id, run_id, kind, payload, created_at "
                    "FROM task_events WHERE task_id = ? ORDER BY id DESC LIMIT 500",
                    (task_id,),
                ):
                    event = _row_dict(r)
                    event["payload"] = _parse_jsonish(event.get("payload"))
                    events.append(event)
            except sqlite3.Error:
                events = []

        attachments = []
        if "task_attachments" in tables:
            try:
                for r in conn.execute(
                    "SELECT id, filename, content_type, size, uploaded_by, created_at "
                    "FROM task_attachments WHERE task_id = ? ORDER BY created_at DESC, id DESC",
                    (task_id,),
                ):
                    attachments.append(_row_dict(r))
            except sqlite3.Error:
                attachments = []

        return {
            "task": task,
            "links": {"parents": parents, "children": children},
            "comments": comments,
            "runs": runs,
            "events": events,
            "attachments": attachments,
        }
    except sqlite3.Error as exc:
        raise ViewerError("SQLite read failed: %s" % exc) from exc
    finally:
        try:
            conn.rollback()
        except Exception:
            pass
        conn.close()


def _safe_static_path(relative: str):
    raw = urllib.parse.unquote(relative)
    if not raw or raw.startswith("/") or "\\" in raw or "\x00" in raw:
        return None
    candidate = (STATIC_DIR / raw).resolve()
    static_root = STATIC_DIR.resolve()
    if candidate == static_root or static_root not in candidate.parents:
        return None
    if not candidate.is_file():
        return None
    return candidate


class ViewerHTTPServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, address, handler, db_path: str, verbose: bool = False):
        self.db_path = str(db_path)
        self.verbose = verbose
        super().__init__(address, handler)


class ViewerHandler(BaseHTTPRequestHandler):
    server_version = "HermesKanbanViewer/" + APP_VERSION
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        if getattr(self.server, "verbose", False):
            super().log_message(fmt, *args)

    # -- helpers -----------------------------------------------------------
    def _host_allowed(self) -> bool:
        host_header = self.headers.get("Host", "")
        if not host_header:
            return False
        try:
            hostname = urllib.parse.urlsplit("//" + host_header).hostname
        except Exception:
            return False
        return hostname in LOOPBACK_HOSTS

    def _send_bytes(
        self,
        status: int,
        body: bytes,
        content_type: str,
        *,
        extra_headers=None,
        head: bool = False,
    ):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Cache-Control", "no-store")
        for key, value in (extra_headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        if not head:
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass

    def _json(
        self,
        status: int,
        payload: dict,
        *,
        extra_headers=None,
        head: bool = False,
    ):
        body = json.dumps(payload, ensure_ascii=False, default=str).encode("utf-8")
        self._send_bytes(
            status,
            body,
            "application/json; charset=utf-8",
            extra_headers=extra_headers,
            head=head,
        )

    def _serve_static(self, file_path: Path, head: bool):
        try:
            data = file_path.read_bytes()
        except OSError:
            self._json(HTTPStatus.NOT_FOUND, {"error": "Static file not found"}, head=head)
            return
        content_type = mimetypes.guess_type(str(file_path))[0] or "application/octet-stream"
        if content_type.startswith("text/") or content_type in (
            "application/javascript",
            "application/json",
            "image/svg+xml",
        ):
            content_type += "; charset=utf-8"
        headers = {}
        if file_path.suffix == ".html":
            headers["Content-Security-Policy"] = CSP
        self._send_bytes(
            HTTPStatus.OK, data, content_type, extra_headers=headers, head=head
        )

    # -- routing -----------------------------------------------------------
    def _handle_read(self, head: bool):
        if not self._host_allowed():
            self._json(HTTPStatus.FORBIDDEN, {"error": "Loopback host required"}, head=head)
            return

        parsed = urllib.parse.urlsplit(self.path)
        path = parsed.path

        try:
            if path == "/api/health":
                self._json(
                    HTTPStatus.OK,
                    {
                        "ok": True,
                        "app_version": APP_VERSION,
                        "read_only": True,
                        "methods": ["GET", "HEAD"],
                        "sqlite_version": sqlite3.sqlite_version,
                    },
                    head=head,
                )
                return

            if path == "/api/snapshot":
                snapshot = build_snapshot(self.server.db_path)
                self._json(HTTPStatus.OK, snapshot, head=head)
                return

            if path.startswith("/api/tasks/"):
                raw_id = path[len("/api/tasks/"):]
                task_id = urllib.parse.unquote(raw_id)
                if not task_id or "/" in task_id:
                    self._json(HTTPStatus.NOT_FOUND, {"error": "Ticket not found"}, head=head)
                    return
                detail = build_task_detail(self.server.db_path, task_id)
                self._json(HTTPStatus.OK, detail, head=head)
                return

            if path in ("/", "/index.html"):
                self._serve_static(STATIC_DIR / "index.html", head)
                return

            if path.startswith("/static/"):
                rel = path[len("/static/"):]
                file_path = _safe_static_path(rel)
                if file_path is None:
                    self._json(HTTPStatus.NOT_FOUND, {"error": "Static file not found"}, head=head)
                    return
                self._serve_static(file_path, head)
                return

            if path == "/favicon.ico":
                self._send_bytes(HTTPStatus.NO_CONTENT, b"", "image/x-icon", head=head)
                return

            if path.startswith("/api/"):
                self._json(HTTPStatus.NOT_FOUND, {"error": "Unknown API route"}, head=head)
                return

            self._json(HTTPStatus.NOT_FOUND, {"error": "Not found"}, head=head)

        except TaskNotFound as exc:
            self._json(HTTPStatus.NOT_FOUND, {"error": str(exc)}, head=head)
        except ViewerError as exc:
            self._json(HTTPStatus.SERVICE_UNAVAILABLE, {"error": str(exc)}, head=head)
        except Exception as exc:  # pragma: no cover - defensive boundary
            self._json(
                HTTPStatus.INTERNAL_SERVER_ERROR,
                {"error": "Viewer error: %s" % exc},
                head=head,
            )

    def do_GET(self):  # noqa: N802
        self._handle_read(head=False)

    def do_HEAD(self):  # noqa: N802
        self._handle_read(head=True)

    def _read_only_refusal(self):
        self._json(
            HTTPStatus.METHOD_NOT_ALLOWED,
            {"error": "Read-only viewer: only GET and HEAD are supported."},
            extra_headers={"Allow": "GET, HEAD"},
        )

    def do_POST(self):  # noqa: N802
        self._read_only_refusal()

    def do_PUT(self):  # noqa: N802
        self._read_only_refusal()

    def do_PATCH(self):  # noqa: N802
        self._read_only_refusal()

    def do_DELETE(self):  # noqa: N802
        self._read_only_refusal()

    def do_OPTIONS(self):  # noqa: N802
        self._read_only_refusal()


def make_server(db_path, port: int = DEFAULT_PORT, verbose: bool = False) -> ViewerHTTPServer:
    db = Path(db_path).expanduser()
    return ViewerHTTPServer(("127.0.0.1", int(port)), ViewerHandler, str(db), verbose=verbose)


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(
        description="Read-only localhost viewer for a Hermes Kanban board database."
    )
    parser.add_argument(
        "--db",
        default=str(default_db_path()),
        help="Path to kanban.db (default: $HERMES_KANBAN_DB or ~/.hermes/kanban.db)",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=DEFAULT_PORT,
        help="Loopback port to listen on (default: %d; use 0 for any free port)" % DEFAULT_PORT,
    )
    parser.add_argument("--verbose", action="store_true", help="Log HTTP requests")
    parser.add_argument("--version", action="version", version="%(prog)s " + APP_VERSION)
    args = parser.parse_args(argv)

    db = Path(args.db).expanduser()
    try:
        server = make_server(db, port=args.port, verbose=args.verbose)
    except OSError as exc:
        print(
            "Could not bind 127.0.0.1:%d (%s). Is another server already running?"
            % (args.port, exc),
            file=sys.stderr,
        )
        return 2

    actual_port = server.server_address[1]
    print("Hermes Kanban read-only viewer")
    print("  database : %s (mode=ro, query_only=ON)" % display_path(db))
    print("  url      : http://127.0.0.1:%d/" % actual_port)
    print("  writes   : disabled (GET/HEAD only; no write endpoints)")
    print("Press Ctrl+C to stop.")
    sys.stdout.flush()

    try:
        server.serve_forever(poll_interval=0.25)
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
