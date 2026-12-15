#!/usr/bin/env python3
"""Tests for the Kanban Viewer plugin's read-only query engine."""

from __future__ import annotations

import hashlib
import importlib.util
import sys
import tempfile
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TESTS = Path(__file__).resolve().parent
sys.path.insert(0, str(TESTS))

import fixture  # noqa: E402

_ENGINE_PATH = ROOT / "plugin" / "kanban_readonly.py"
_spec = importlib.util.spec_from_file_location("kanban_readonly_engine_test", str(_ENGINE_PATH))
engine = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(engine)


class PluginEngineTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.db = Path(cls.tmp.name) / "kanban.db"
        fixture.build_fixture(cls.db, now=int(time.time()))

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def digest(self) -> str:
        digest = hashlib.sha256()
        for suffix in ("", "-wal"):
            path = Path(str(self.db) + suffix)
            if path.exists():
                digest.update(path.read_bytes())
        return digest.hexdigest()

    def test_snapshot_is_coherent_and_lightweight(self):
        snap = engine.build_snapshot(self.db)
        self.assertEqual(snap["counts"]["total"], 11)
        self.assertTrue(snap["meta"]["read_only"])
        self.assertTrue(snap["meta"]["query_only"])
        self.assertEqual(snap["counts"]["by_status"]["done"], 3)
        self.assertEqual(len(snap["links"]), 10)
        self.assertEqual(len(snap["active_runs"]), 2)
        for task in snap["tasks"]:
            self.assertNotIn("body", task)
            self.assertNotIn("result", task)
            self.assertNotIn("workspace_path", task)

    def test_detail_returns_full_ticket_without_attachment_bytes(self):
        snap = engine.build_snapshot(self.db)
        task_id = next(t["id"] for t in snap["tasks"] if t["comment_count"] > 0)
        detail = engine.build_task_detail(self.db, task_id)
        self.assertEqual(detail["task"]["id"], task_id)
        self.assertIn("body", detail["task"])
        self.assertGreaterEqual(len(detail["comments"]), 1)
        for attachment in detail["attachments"]:
            self.assertNotIn("stored_path", attachment)

    def test_reads_never_change_board_digest(self):
        before = self.digest()
        engine.build_snapshot(self.db)
        task_id = engine.build_snapshot(self.db)["tasks"][0]["id"]
        engine.build_task_detail(self.db, task_id)
        self.assertEqual(before, self.digest())

    def test_missing_task_raises(self):
        with self.assertRaises(engine.TaskNotFound):
            engine.build_task_detail(self.db, "does-not-exist")

    def test_missing_database_is_not_created(self):
        missing = Path(self.tmp.name) / "missing.db"
        with self.assertRaises(engine.ViewerError):
            engine.build_snapshot(missing)
        self.assertFalse(missing.exists())


if __name__ == "__main__":
    unittest.main()
