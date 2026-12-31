#!/usr/bin/env python3
"""Tests for the Kanban Viewer backend plugin API.

These tests require Hermes and FastAPI, so they are skipped when the test
suite runs under a bare standard-library interpreter. Run them with the
Hermes interpreter from the hermes-agent checkout, for example:

    ~/.hermes/hermes-agent/venv/bin/python tests/run_plugin_api_tests.py
"""

from __future__ import annotations

import importlib.util
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TESTS = Path(__file__).resolve().parent
sys.path.insert(0, str(TESTS))

import fixture  # noqa: E402

try:
    from fastapi import FastAPI  # noqa: E402
    from fastapi.testclient import TestClient  # noqa: E402
    from hermes_cli import kanban_db  # noqa: E402
except ModuleNotFoundError as exc:  # optional in the standalone suite
    if exc.name not in {"fastapi", "hermes_cli"}:
        raise
    _AVAILABLE = False
else:
    _API_PATH = ROOT / "plugin" / "dashboard" / "plugin_api.py"
    _spec = importlib.util.spec_from_file_location("kanban_viewer_plugin_api_test", str(_API_PATH))
    _api = importlib.util.module_from_spec(_spec)
    _spec.loader.exec_module(_api)
    _AVAILABLE = True


@unittest.skipUnless(_AVAILABLE, "Hermes and FastAPI are required for plugin API tests")
class PluginApiTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.previous_home = os.environ.get("HERMES_KANBAN_HOME")
        os.environ["HERMES_KANBAN_HOME"] = cls.tmp.name
        fixture.build_fixture(Path(cls.tmp.name) / "kanban.db", now=int(time.time()))
        app = FastAPI()
        app.include_router(_api.router, prefix="/api/plugins/kanban-viewer")
        cls.client = TestClient(app)

    @classmethod
    def tearDownClass(cls):
        if cls.previous_home is None:
            os.environ.pop("HERMES_KANBAN_HOME", None)
        else:
            os.environ["HERMES_KANBAN_HOME"] = cls.previous_home
        cls.tmp.cleanup()

    def test_health_reports_read_only(self):
        response = self.client.get("/api/plugins/kanban-viewer/health")
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["ok"])
        self.assertTrue(body["read_only"])
        self.assertEqual(body["methods"], ["GET", "HEAD"])

    def test_boards_and_snapshot(self):
        boards = self.client.get("/api/plugins/kanban-viewer/boards").json()
        self.assertEqual(boards["current"], "default")
        self.assertEqual(boards["boards"][0]["slug"], "default")
        response = self.client.get("/api/plugins/kanban-viewer/snapshot")
        self.assertEqual(response.status_code, 200)
        snap = response.json()
        self.assertEqual(snap["counts"]["total"], 11)
        self.assertEqual(snap["meta"]["board"], "default")
        self.assertEqual(snap["meta"]["board_name"], "Default")

    def test_detail_and_errors(self):
        snap = self.client.get("/api/plugins/kanban-viewer/snapshot").json()
        task_id = snap["tasks"][0]["id"]
        response = self.client.get("/api/plugins/kanban-viewer/tasks/" + task_id)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["task"]["id"], task_id)
        self.assertEqual(self.client.get("/api/plugins/kanban-viewer/tasks/missing").status_code, 404)
        self.assertEqual(self.client.get("/api/plugins/kanban-viewer/snapshot?board=../x").status_code, 400)
        self.assertEqual(self.client.get("/api/plugins/kanban-viewer/snapshot?board=missing").status_code, 404)

    def test_only_get_routes_exist(self):
        self.assertEqual(self.client.post("/api/plugins/kanban-viewer/snapshot", json={}).status_code, 405)
        self.assertEqual(self.client.delete("/api/plugins/kanban-viewer/snapshot").status_code, 405)
        self.assertEqual(self.client.patch("/api/plugins/kanban-viewer/tasks/t-001", json={}).status_code, 405)


if __name__ == "__main__":
    unittest.main()
