"""Read-only Kanban Viewer backend API, mounted at /api/plugins/kanban-viewer/.

Only GET routes exist here. The SQLite engine in ``kanban_readonly.py`` opens
every board with ``mode=ro`` and ``PRAGMA query_only = ON``; this module only
resolves board slugs through Hermes's own board-path helpers and never calls a
write or migration path.
"""

from __future__ import annotations

import importlib.util
import re
import sqlite3
import sys
from pathlib import Path

from fastapi import APIRouter, HTTPException, Query

from hermes_cli import kanban_db
from hermes_cli import kanban_db_boards

APP_VERSION = "0.1.0"
_SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,63}$")

router = APIRouter()


def _load_engine():
    """Load the read-only query engine shipped beside this package."""
    name = "kanban_viewer_readonly_engine"
    loaded = sys.modules.get(name)
    if loaded is not None:
        return loaded
    path = Path(__file__).resolve().parent.parent / "kanban_readonly.py"
    spec = importlib.util.spec_from_file_location(name, str(path))
    if spec is None or spec.loader is None:
        raise RuntimeError("kanban_readonly.py was not found beside the plugin package")
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


_engine = _load_engine()


def _resolve_board(board: str | None) -> tuple[str, Path, dict]:
    """Return ``(slug, db_path, metadata)`` for an explicit or active board."""
    if board is None or not str(board).strip():
        slug = kanban_db.get_current_board()
    else:
        slug = str(board).strip().lower()
        if not _SLUG_RE.match(slug):
            raise HTTPException(status_code=400, detail="Invalid board slug")
        if slug != "default" and not kanban_db.board_exists(slug):
            raise HTTPException(status_code=404, detail="Board not found: %s" % slug)
    meta = kanban_db_boards.read_board_metadata(slug)
    return slug, kanban_db.kanban_db_path(slug), meta


def _raise_http(exc: Exception) -> None:
    if isinstance(exc, _engine.TaskNotFound):
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    if isinstance(exc, _engine.ViewerError):
        message = str(exc)
        status_code = 503 if "SQLite read failed" in message else 404
        raise HTTPException(status_code=status_code, detail=message) from exc
    if isinstance(exc, sqlite3.Error):
        raise HTTPException(status_code=503, detail="SQLite read failed") from exc
    raise exc


@router.get("/health")
def health():
    slug = kanban_db.get_current_board()
    return {
        "ok": True,
        "app_version": APP_VERSION,
        "read_only": True,
        "methods": ["GET", "HEAD"],
        "sqlite_version": sqlite3.sqlite_version,
        "board": slug,
    }


@router.get("/boards")
def list_boards():
    current = kanban_db.get_current_board()
    entries = kanban_db_boards.list_boards(include_archived=False)
    boards = []
    seen = set()
    for meta in entries:
        slug = str(meta.get("slug") or "default")
        if slug in seen:
            continue
        seen.add(slug)
        boards.append(
            {
                "slug": slug,
                "name": str(meta.get("name") or slug),
                "description": str(meta.get("description") or ""),
                "icon": str(meta.get("icon") or ""),
                "archived": bool(meta.get("archived")),
            }
        )
    return {"current": current, "boards": boards}


@router.get("/snapshot")
def snapshot(board: str | None = Query(None, description="Board slug (omit for active)")):
    slug, db_path, meta = _resolve_board(board)
    try:
        payload = _engine.build_snapshot(db_path)
    except Exception as exc:
        _raise_http(exc)
    payload["meta"]["board"] = slug
    payload["meta"]["board_name"] = str(meta.get("name") or slug)
    payload["meta"]["board_description"] = str(meta.get("description") or "")
    payload["meta"]["board_icon"] = str(meta.get("icon") or "")
    return payload


@router.get("/tasks/{task_id}")
def task_detail(task_id: str, board: str | None = Query(None, description="Board slug (omit for active)")):
    if not task_id or len(task_id) > 128 or "\x00" in task_id:
        raise HTTPException(status_code=400, detail="Invalid task id")
    slug, db_path, meta = _resolve_board(board)
    try:
        payload = _engine.build_task_detail(db_path, task_id)
    except Exception as exc:
        _raise_http(exc)
    payload["board"] = slug
    payload["board_name"] = str(meta.get("name") or slug)
    return payload
