#!/usr/bin/env python3
"""Build a realistic Hermes Kanban fixture database for tests and screenshots.

Usage:
    python3 tests/fixture.py /tmp/kanban-demo.db
"""

from __future__ import annotations

import json
import sqlite3
import sys
import time
from pathlib import Path

SCHEMA = """
CREATE TABLE tasks (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    body TEXT,
    assignee TEXT,
    status TEXT NOT NULL,
    priority INTEGER DEFAULT 0,
    created_by TEXT,
    created_at INTEGER NOT NULL,
    started_at INTEGER,
    completed_at INTEGER,
    workspace_kind TEXT NOT NULL DEFAULT 'scratch',
    workspace_path TEXT,
    branch_name TEXT,
    project_id TEXT,
    claim_lock TEXT,
    claim_expires INTEGER,
    tenant TEXT,
    result TEXT,
    idempotency_key TEXT,
    consecutive_failures INTEGER NOT NULL DEFAULT 0,
    worker_pid INTEGER,
    last_failure_error TEXT,
    max_runtime_seconds INTEGER,
    last_heartbeat_at INTEGER,
    current_run_id INTEGER,
    workflow_template_id TEXT,
    current_step_key TEXT,
    skills TEXT,
    model_override TEXT,
    max_retries INTEGER,
    goal_mode INTEGER NOT NULL DEFAULT 0,
    goal_max_turns INTEGER,
    session_id TEXT,
    block_kind TEXT,
    block_recurrences INTEGER NOT NULL DEFAULT 0,
    provider_override TEXT,
    reasoning_effort TEXT,
    completion_contract TEXT,
    worker_started_at INTEGER,
    scheduled_until INTEGER
);

CREATE TABLE task_links (
    parent_id TEXT NOT NULL,
    child_id TEXT NOT NULL,
    PRIMARY KEY (parent_id, child_id)
);

CREATE TABLE task_comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id TEXT NOT NULL,
    author TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE TABLE task_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id TEXT NOT NULL,
    profile TEXT,
    step_key TEXT,
    status TEXT NOT NULL,
    claim_lock TEXT,
    claim_expires INTEGER,
    worker_pid INTEGER,
    max_runtime_seconds INTEGER,
    last_heartbeat_at INTEGER,
    started_at INTEGER NOT NULL,
    ended_at INTEGER,
    outcome TEXT,
    summary TEXT,
    metadata TEXT,
    error TEXT,
    worker_started_at INTEGER
);

CREATE TABLE task_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id TEXT NOT NULL,
    run_id INTEGER,
    kind TEXT NOT NULL,
    payload TEXT,
    created_at INTEGER NOT NULL
);

CREATE TABLE task_attachments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id TEXT NOT NULL,
    filename TEXT NOT NULL,
    stored_path TEXT NOT NULL,
    content_type TEXT,
    size INTEGER NOT NULL DEFAULT 0,
    uploaded_by TEXT,
    created_at INTEGER NOT NULL
);

CREATE TABLE kanban_notify_subs (
    task_id TEXT NOT NULL,
    platform TEXT NOT NULL,
    chat_id TEXT NOT NULL,
    thread_id TEXT NOT NULL DEFAULT '',
    user_id TEXT,
    notifier_profile TEXT,
    created_at INTEGER NOT NULL,
    last_event_id INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (task_id, platform, chat_id, thread_id)
);
"""

TASK_COLUMNS = [
    "id", "title", "body", "assignee", "status", "priority", "created_by",
    "created_at", "started_at", "completed_at", "workspace_kind", "workspace_path",
    "branch_name", "project_id", "claim_lock", "claim_expires", "tenant", "result",
    "idempotency_key", "consecutive_failures", "worker_pid", "last_failure_error",
    "max_runtime_seconds", "last_heartbeat_at", "current_run_id", "skills",
    "model_override", "max_retries", "goal_mode", "goal_max_turns", "session_id",
    "block_kind", "block_recurrences", "provider_override", "reasoning_effort",
    "completion_contract", "worker_started_at", "scheduled_until",
]


def build_fixture(db_path, now=None) -> Path:
    """Create (or overwrite) ``db_path`` and return it."""
    path = Path(db_path).expanduser()
    path.parent.mkdir(parents=True, exist_ok=True)
    for suffix in ("", "-wal", "-shm"):
        candidate = Path(str(path) + suffix)
        if candidate.exists():
            candidate.unlink()

    now = int(time.time()) if now is None else int(now)

    def ago(days=0, hours=0, minutes=0, seconds=0):
        return now - int(days * 86400 + hours * 3600 + minutes * 60 + seconds)

    attachments_dir = path.parent / "attachments"
    attachments_dir.mkdir(parents=True, exist_ok=True)

    conn = sqlite3.connect(str(path))
    conn.row_factory = sqlite3.Row
    conn.executescript(SCHEMA)

    def add_task(task_id, title, body, assignee, status, *, priority=0, created_at,
                 started_at=None, completed_at=None, result=None, workspace_kind="scratch",
                 workspace_path=None, branch_name=None, block_kind=None,
                 last_failure_error=None, consecutive_failures=0, max_runtime_seconds=None,
                 last_heartbeat_at=None, current_run_id=None, max_retries=None,
                 model_override=None, scheduled_until=None, worker_pid=None,
                 created_by="user"):
        row = {col: None for col in TASK_COLUMNS}
        row.update(
            id=task_id,
            title=title,
            body=body.strip(),
            assignee=assignee,
            status=status,
            priority=priority,
            created_by=created_by,
            created_at=created_at,
            started_at=started_at,
            completed_at=completed_at,
            workspace_kind=workspace_kind,
            workspace_path=workspace_path
            or (str(Path("/tmp") / ("kanban-" + task_id.lower())) if workspace_kind == "scratch" else None),
            branch_name=branch_name,
            result=result,
            block_kind=block_kind,
            last_failure_error=last_failure_error,
            consecutive_failures=consecutive_failures,
            max_runtime_seconds=max_runtime_seconds,
            last_heartbeat_at=last_heartbeat_at,
            current_run_id=current_run_id,
            max_retries=max_retries,
            model_override=model_override,
            scheduled_until=scheduled_until,
            worker_pid=worker_pid,
            goal_mode=0,
            block_recurrences=0,
        )
        placeholders = ",".join("?" for _ in TASK_COLUMNS)
        conn.execute(
            "INSERT INTO tasks (%s) VALUES (%s)" % (",".join(TASK_COLUMNS), placeholders),
            [row[col] for col in TASK_COLUMNS],
        )

    def link(parent_id, child_id, at):
        conn.execute(
            "INSERT INTO task_links (parent_id, child_id) VALUES (?, ?)",
            (parent_id, child_id),
        )
        add_event(child_id, "linked", at, {"parent": parent_id, "child": child_id})

    events = []

    def add_event(task_id, kind, at, payload=None, run_id=None):
        events.append(
            {
                "task_id": task_id,
                "run_id": run_id,
                "kind": kind,
                "payload": json.dumps(payload, ensure_ascii=False) if payload is not None else None,
                "created_at": int(at),
            }
        )

    t1_created = ago(days=10)
    t1_started = t1_created + 300
    t1_completed = t1_created + 2880

    add_task(
        "t-001",
        "Audit kanban schema and write boundaries",
        """
# Scope

Inventory every table in the board database and confirm which fields a read-only viewer needs.

## Questions

- Which columns change while a worker is running?
- How are parent/child links stored?
- Can a WAL database be opened with SQLite `mode=ro`?

## Outcome

Confirmed **tasks, task_links, task_comments, task_runs, task_events and task_attachments** cover every screen we need. A single `BEGIN` transaction gives a coherent snapshot.
        """,
        "researcher",
        "done",
        priority=1,
        created_at=t1_created,
        started_at=t1_started,
        completed_at=t1_completed,
        result=(
            "Schema map completed. Every read works under `mode=ro` with "
            "`PRAGMA query_only = ON`; no table needs a write during inspection."
        ),
        branch_name=None,
    )
    add_event("t-001", "created", t1_created, {"title": "Audit kanban schema and write boundaries", "assignee": "researcher"})
    add_event("t-001", "claimed", t1_started, {"profile": "researcher"}, run_id=1)
    add_event("t-001", "completed", t1_completed, {"summary": "Schema map complete."}, run_id=1)

    t2_created = ago(days=9)
    t2_started = t2_created + 720
    t2_completed = t2_created + 7800
    add_task(
        "t-002",
        "Build the read-only SQLite access layer",
        """
Implement the only module that touches `kanban.db`.

## Requirements

- Open with `mode=ro` in the SQLite URI.
- Guard every connection with `PRAGMA query_only = ON`.
- Wrap the board snapshot in one read transaction.
- Never initialize or create the database file.

The viewer must remain useful while workers are writing. If the database is in WAL mode it still has to read the latest committed state, not a frozen copy.
        """,
        "engineer",
        "done",
        priority=2,
        created_at=t2_created,
        started_at=t2_started,
        completed_at=t2_completed,
        workspace_kind="worktree",
        branch_name="wt/t-002-ro-access",
        result=(
            "Added `open_read_only()` with URI `mode=ro` and a `PRAGMA query_only` "
            "assertion. Snapshot reads run inside one `BEGIN` transaction. "
            "Write attempts raise `OperationalError` as expected."
        ),
        max_retries=2,
    )
    add_event("t-002", "created", t2_created, {"title": "Build the read-only SQLite access layer", "assignee": "engineer"})
    link("t-001", "t-002", t2_created + 180)
    add_event("t-002", "claimed", t2_started, {"profile": "engineer"}, run_id=2)
    add_event("t-002", "completed", t2_completed, {"summary": "Read-only access layer implemented."}, run_id=2)

    t3_created = ago(days=8, hours=20)
    t3_started = t3_created + 240
    t3_completed = t3_created + 5400
    add_task(
        "t-003",
        "Define snapshot and task-detail API contracts",
        """
Write the two JSON contracts the frontend depends on.

## Endpoints

1. `GET /api/snapshot` returns counts, tasks, links, active runs, run stats and recent events.
2. `GET /api/tasks/<id>` returns the full ticket with comments, runs, events, attachments and linked tickets.

Everything is read-only. There is no endpoint that accepts SQL, a file path or a write payload.
        """,
        "architect",
        "done",
        priority=1,
        created_at=t3_created,
        started_at=t3_started,
        completed_at=t3_completed,
        result=(
            "Contracts agreed. Snapshot is one coherent read; detail adds the body, "
            "result, comments, runs, attachments and event history for one ticket."
        ),
    )
    add_event("t-003", "created", t3_created, {"title": "Define snapshot and task-detail API contracts", "assignee": "architect"})
    link("t-001", "t-003", t3_created + 200)
    add_event("t-003", "claimed", t3_started, {"profile": "architect"}, run_id=3)
    add_event("t-003", "completed", t3_completed, {"summary": "API contracts written."}, run_id=3)

    t4_created = ago(days=3)
    t4_prior_start = t4_created + 600
    t4_prior_end = t4_prior_start + 1500
    t4_active_start = ago(minutes=7, seconds=20)
    add_task(
        "t-004",
        "Implement board, tickets and ticket detail views",
        """
Build the first three screens on top of the snapshot contract.

## Objective

Make the board readable at a glance, then let a click carry you into the ticket.

## Acceptance criteria

- [x] Board columns follow the Hermes workflow order
- [x] Ticket drawer opens over the current view
- [x] Empty states work on an empty board
- [ ] Dependency edges tested on a cyclic fixture
- [ ] Dark mode contrast checked across every view

## Notes

Every ticket keeps a stable hash route, so a refresh reopens the same drawer. Live refresh should not fight a search input while the user is typing.
        """,
        "engineer",
        "running",
        priority=2,
        created_at=t4_created,
        started_at=t4_active_start,
        workspace_kind="worktree",
        branch_name="wt/t-004-board-views",
        max_runtime_seconds=3600,
        last_heartbeat_at=ago(seconds=12),
        current_run_id=5,
        worker_pid=42424,
        model_override="deepseek/deepseek-v4.1-flash-1214",
        consecutive_failures=0,
    )
    add_event("t-004", "created", t4_created, {"title": "Implement board, tickets and ticket detail views", "assignee": "engineer"})
    link("t-003", "t-004", t4_created + 240)
    add_event("t-004", "claimed", t4_prior_start, {"profile": "engineer"}, run_id=4)
    add_event(
        "t-004",
        "reclaimed",
        t4_prior_end,
        {"reason": "worker exited without a terminal kanban call"},
        run_id=4,
    )
    add_event("t-004", "claimed", t4_active_start, {"profile": "engineer"}, run_id=5)

    t5_created = ago(days=2, hours=23)
    add_task(
        "t-005",
        "Render interactive dependency graph",
        """
Turn `task_links` into a readable left-to-right graph.

## Details

- Layered columns by longest parent chain.
- Edges curve from parent to child and carry an arrowhead.
- Clicking a node opens that ticket.
- Unlinked tickets stay in a compact list below the graph.
        """,
        "engineer",
        "ready",
        priority=1,
        created_at=t5_created,
        branch_name=None,
    )
    add_event("t-005", "created", t5_created, {"title": "Render interactive dependency graph", "assignee": "engineer"})
    link("t-003", "t-005", t5_created + 150)

    t6_created = ago(days=2, hours=6)
    t6_started = ago(minutes=42)
    add_task(
        "t-006",
        "Generate realistic demo fixture board",
        """
Build a fixture covering every workflow column and at least two in-flight runs.

## Checklist

- [x] All eight active columns have at least one ticket
- [x] At least one blocked ticket explains what a person needs to decide
- [x] Runs include completed, crashed, blocked and running states
- [x] Dependencies form a graph with an isolated ticket
        """,
        "qa",
        "running",
        created_at=t6_created,
        started_at=t6_started,
        max_runtime_seconds=3600,
        last_heartbeat_at=ago(seconds=18),
        current_run_id=6,
        worker_pid=42425,
    )
    add_event("t-006", "created", t6_created, {"title": "Generate realistic demo fixture board", "assignee": "qa"})
    link("t-002", "t-006", t6_created + 180)
    add_event("t-006", "claimed", t6_started, {"profile": "qa"}, run_id=6)

    t7_created = ago(days=2, hours=5)
    t7_started = ago(hours=2)
    t7_ended = ago(hours=1, minutes=41)
    add_task(
        "t-007",
        "Write API contract tests",
        """
Cover the snapshot and detail endpoints without touching the board database.

## Cases

- Snapshot carries counts plus all tasks and links.
- Detail returns comments, runs, events and attachments.
- A missing ticket returns 404.
- Every write method returns 405 and leaves the database unchanged.
        """,
        "reviewer",
        "review",
        priority=1,
        created_at=t7_created,
        started_at=t7_started,
        completed_at=None,
        result=None,
        workspace_kind="worktree",
        branch_name="wt/t-007-contract-tests",
    )
    add_event("t-007", "created", t7_created, {"title": "Write API contract tests", "assignee": "reviewer"})
    link("t-002", "t-007", t7_created + 180)
    add_event("t-007", "claimed", t7_started, {"profile": "reviewer"}, run_id=7)
    add_event("t-007", "review_requested", t7_ended + 90, {"reviewer": "reviewer"}, run_id=7)

    t8_created = ago(days=1, hours=4)
    t8_started = ago(hours=3)
    t8_ended = ago(hours=2, minutes=58)
    add_task(
        "t-008",
        "Decide attachment preview policy",
        """
## Decision needed

Attachments currently show metadata only: filename, size, uploader and time.

Should the local viewer also serve the file bytes inline?

## Options

1. **Metadata only (recommended).** Keeps the server strictly a JSON read path.
2. **Inline preview.** Adds a file-streaming route and a content-type allowlist.

Reply with a preference and the ticket can move to ready.
        """,
        "architect",
        "blocked",
        priority=1,
        created_at=t8_created,
        started_at=t8_started,
        block_kind="needs_input",
        last_failure_error="needs_input: awaiting Rafael on attachment preview policy",
        consecutive_failures=1,
        max_retries=1,
    )
    add_event("t-008", "created", t8_created, {"title": "Decide attachment preview policy", "assignee": "architect"})
    link("t-004", "t-008", t8_created + 120)
    add_event("t-008", "claimed", t8_started, {"profile": "architect"}, run_id=8)
    add_event(
        "t-008",
        "blocked",
        t8_ended,
        {"kind": "needs_input", "reason": "Attachment preview policy needs a decision"},
        run_id=8,
    )

    t9_created = ago(hours=6)
    add_task(
        "t-009",
        "Add screenshot capture script",
        """
Capture a static PNG of each view from the demo fixture using headless Chrome.

Keep the script independent of the viewer server so it can run in CI or by hand.
        """,
        "engineer",
        "scheduled",
        created_at=t9_created,
        scheduled_until=now + 4 * 3600,
    )
    add_event("t-009", "created", t9_created, {"title": "Add screenshot capture script", "assignee": "engineer"})
    link("t-003", "t-009", t9_created + 120)
    add_event("t-009", "scheduled", t9_created + 180, {"until": now + 4 * 3600})

    t10_created = ago(hours=5)
    add_task(
        "t-010",
        "Document local launch and read-only guarantees",
        """
Write the short README: how to launch, what `mode=ro` and `query_only` mean, and what the UI deliberately cannot do.

Could fold into Obsidian once findings settle, but the README stays the source of truth for the tool itself.
        """,
        "writer",
        "todo",
        created_at=t10_created,
    )
    add_event("t-010", "created", t10_created, {"title": "Document local launch and read-only guarantees", "assignee": "writer"})
    link("t-004", "t-010", t10_created + 100)
    link("t-005", "t-010", t10_created + 160)

    t11_created = ago(hours=4)
    add_task(
        "t-011",
        "Consider Obsidian vault mirror for findings",
        """
Rough idea parked in triage.

A nightly job could export linked tickets, decisions and findings into a Markdown vault. The viewer itself would remain read-only and never touch the vault.
        """,
        "researcher",
        "triage",
        created_at=t11_created,
    )
    add_event("t-011", "created", t11_created, {"title": "Consider Obsidian vault mirror for findings", "assignee": "researcher"})

    # Runs -----------------------------------------------------------------
    runs = [
        (1, "t-001", "researcher", "done", None, None, None, None, t1_started, t1_completed,
         "completed", "Mapped all board tables and confirmed read-only access requirements.",
         {"turns": 6}, None, t1_started + 1),
        (2, "t-002", "engineer", "done", None, None, None, None, t2_started, t2_completed,
         "completed", "Added the mode=ro connection, query_only guard and single-transaction snapshot.",
         {"turns": 11, "tests_passed": 8}, None, t2_started + 1),
        (3, "t-003", "architect", "done", None, None, None, None, t3_started, t3_completed,
         "completed", "Documented two GET endpoints and the visible fields.",
         {"turns": 5}, None, t3_started + 1),
        (4, "t-004", "engineer", "crashed", None, 41000, 3600, None, t4_prior_start, t4_prior_end,
         "crashed", "Partial board layout committed before crash.",
         {"turns": 9}, "Worker exited without calling kanban_complete; reclaimed by dispatcher.",
         t4_prior_start + 1),
        (5, "t-004", "engineer", "running", None, 42424, 3600, ago(seconds=12), t4_active_start, None,
         None, None, {"model": "deepseek/deepseek-v4.1-flash-1214"}, None, t4_active_start + 1),
        (6, "t-006", "qa", "running", None, 42425, 3600, ago(seconds=18), t6_started, None,
         None, None, {"model": "deepseek/deepseek-v4.1-flash-1214"}, None, t6_started + 1),
        (7, "t-007", "reviewer", "done", None, None, None, None, t7_started, t7_ended,
         "completed", "14 contract tests pass. One compatibility note added for older boards.",
         {"turns": 8, "tests_passed": 14}, None, t7_started + 1),
        (8, "t-008", "architect", "blocked", None, None, None, None, t8_started, t8_ended,
         "blocked", "Stopped at a product decision: inline attachment previews vs metadata only.",
         {"turns": 4}, "needs_input: awaiting Rafael", t8_started + 1),
    ]
    for run in runs:
        conn.execute(
            "INSERT INTO task_runs (id, task_id, profile, status, claim_lock, worker_pid, "
            "max_runtime_seconds, last_heartbeat_at, started_at, ended_at, outcome, summary, "
            "metadata, error, worker_started_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (run[0], run[1], run[2], run[3], run[4], run[5], run[6], run[7], run[8],
             run[9], run[10], run[11], json.dumps(run[12]) if run[12] is not None else None,
             run[13], run[14]),
        )

    # Comments -------------------------------------------------------------
    comments = [
        ("t-001", "researcher", t1_completed + 120,
         "WAL mode opens fine read-only as long as the `-shm` file is present. No need for `immutable=1`; we want fresh reads."),
        ("t-001", "researcher", t1_completed + 200,
         "One caution: older boards may lack `scheduled_until`. Treat missing fields as null rather than failing the snapshot."),
        ("t-002", "engineer", t2_started + 1000,
         "Opened the board with `mode=ro` and set `PRAGMA query_only = ON`. A write attempt raises `OperationalError: attempt to write a readonly database`, as expected."),
        ("t-002", "engineer", t2_completed - 300,
         "Added a single-transaction snapshot so counts and cards cannot disagree mid-refresh."),
        ("t-003", "architect", t3_completed - 400,
         "Circular links should simply stop at the visited node in the graph layout instead of crashing the view."),
        ("t-004", "engineer", ago(minutes=4),
         "Board columns now follow the Hermes workflow order: triage, todo, scheduled, ready, running, blocked, review, done. Still polishing the empty states for dark mode."),
        ("t-006", "qa", ago(minutes=20),
         "Fixture covers all eight columns and two in-flight runs. A five-second poll is plenty for the demo."),
        ("t-007", "reviewer", t7_ended + 60,
         "Contract tests pass (14). Noted one assumption: older boards may lack `scheduled_until`; the detail view treats missing fields as null."),
        ("t-008", "architect", t8_ended - 180,
         "Blocked on one product decision: should attachments be previewable inline or listed as metadata only? Leaning metadata-only for v1."),
        ("t-011", "researcher", t11_created + 240,
         "Idea: export linked tickets and findings into a Markdown vault nightly. No writes needed from the viewer itself."),
    ]
    for task_id, author, at, body in comments:
        conn.execute(
            "INSERT INTO task_comments (task_id, author, body, created_at) VALUES (?, ?, ?, ?)",
            (task_id, author, body, at),
        )
        add_event(task_id, "commented", at, {"author": author, "len": len(body)})

    # Attachments ----------------------------------------------------------
    att1 = attachments_dir / "schema-map.txt"
    att1.write_text(
        "Hermes Kanban schema map (fixture)\n"
        "tables: tasks, task_links, task_comments, task_runs, task_events, task_attachments\n"
        "read strategy: mode=ro + PRAGMA query_only=ON, one BEGIN transaction\n",
        encoding="utf-8",
    )
    att2 = attachments_dir / "board-layout-notes.md"
    att2.write_text(
        "# Board layout notes\n\n"
        "- Columns follow workflow order.\n"
        "- Cards show id, title, assignee and dependency counts.\n"
        "- Drawer opens over the current view with a stable hash route.\n",
        encoding="utf-8",
    )
    for task_id, filename, stored_path, content_type, uploaded_by, at in [
        ("t-001", "schema-map.txt", att1, "text/plain", "researcher", t1_completed - 60),
        ("t-004", "board-layout-notes.md", att2, "text/markdown", "engineer", ago(minutes=50)),
    ]:
        size = stored_path.stat().st_size
        conn.execute(
            "INSERT INTO task_attachments (task_id, filename, stored_path, content_type, size, uploaded_by, created_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            (task_id, filename, str(stored_path), content_type, size, uploaded_by, at),
        )
        add_event(task_id, "attached", at, {"filename": filename, "size": size})

    # Events are inserted in chronological order so ids increase with time.
    for event in sorted(events, key=lambda e: (e["created_at"], e["task_id"], e["kind"])):
        conn.execute(
            "INSERT INTO task_events (task_id, run_id, kind, payload, created_at) VALUES (?, ?, ?, ?, ?)",
            (event["task_id"], event["run_id"], event["kind"], event["payload"], event["created_at"]),
        )

    conn.commit()
    conn.close()
    return path


if __name__ == "__main__":
    target = sys.argv[1] if len(sys.argv) > 1 else "/tmp/kanban-demo.db"
    out = build_fixture(target)
    print(out)
