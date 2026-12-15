#!/usr/bin/env python3
"""Tests for the read-only Hermes Kanban viewer."""

from __future__ import annotations

import hashlib
import http.client
import json
import sqlite3
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TESTS = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(TESTS))

import fixture  # noqa: E402
import kanban_viewer as kv  # noqa: E402


class ViewerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.db = Path(cls.tmp.name) / "kanban.db"
        fixture.build_fixture(cls.db, now=int(time.time()))
        cls.server = kv.make_server(cls.db, port=0, verbose=False)
        cls.port = cls.server.server_address[1]
        cls.base = "http://127.0.0.1:%d" % cls.port
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=5)
        cls.tmp.cleanup()

    # -- helpers -----------------------------------------------------------
    def get(self, path, headers=None):
        req = urllib.request.Request(self.base + path, headers=headers or {})
        with urllib.request.urlopen(req, timeout=8) as resp:
            return resp.status, dict(resp.headers), resp.read()

    def get_json(self, path):
        status, headers, body = self.get(path)
        return status, headers, json.loads(body.decode("utf-8"))

    def request_method(self, method, path, data=b""):
        req = urllib.request.Request(
            self.base + path, method=method, data=data or None,
            headers={"Content-Type": "application/json"},
        )
        try:
            with urllib.request.urlopen(req, timeout=8) as resp:
                return resp.status, dict(resp.headers), resp.read()
        except urllib.error.HTTPError as exc:
            return exc.code, dict(exc.headers), exc.read()

    def db_digest(self):
        digest = hashlib.sha256()
        for suffix in ("", "-wal"):
            p = Path(str(self.db) + suffix)
            if p.exists():
                digest.update(p.read_bytes())
        return digest.hexdigest()

    # -- UI and static -----------------------------------------------------
    def test_index_is_served_with_security_headers(self):
        status, headers, body = self.get("/")
        self.assertEqual(status, 200)
        text = body.decode("utf-8")
        self.assertIn("Hermes Kanban", text)
        self.assertIn("Content-Security-Policy", headers)
        self.assertIn("default-src 'self'", headers["Content-Security-Policy"])
        self.assertEqual(headers.get("X-Frame-Options"), "DENY")

    def test_static_files_are_served(self):
        for name, content_type in (("app.js", "javascript"), ("style.css", "text/css")):
            status, headers, body = self.get("/static/" + name)
            self.assertEqual(status, 200)
            self.assertIn(content_type, headers["Content-Type"])
            self.assertGreater(len(body), 100)

    def test_static_path_traversal_is_rejected(self):
        for path in (
            "/static/../kanban_viewer.py",
            "/static/%2e%2e/kanban_viewer.py",
            "/static/..%2fkanban_viewer.py",
            "/static/missing.js",
        ):
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                self.get(path)
            self.assertEqual(ctx.exception.code, 404)

    def test_favicon_has_no_content(self):
        status, _headers, body = self.get("/favicon.ico")
        self.assertEqual(status, 204)
        self.assertEqual(body, b"")

    # -- API ---------------------------------------------------------------
    def test_health_reports_read_only(self):
        status, _headers, payload = self.get_json("/api/health")
        self.assertEqual(status, 200)
        self.assertTrue(payload["ok"])
        self.assertTrue(payload["read_only"])
        self.assertEqual(payload["methods"], ["GET", "HEAD"])

    def test_snapshot_shape_and_counts(self):
        status, _headers, snap = self.get_json("/api/snapshot")
        self.assertEqual(status, 200)
        self.assertTrue(snap["meta"]["read_only"])
        self.assertTrue(snap["meta"]["query_only"])
        self.assertTrue(snap["meta"]["db_path"].endswith("kanban.db"))
        self.assertEqual(snap["counts"]["total"], 11)
        expected = {
            "triage": 1, "todo": 1, "scheduled": 1, "ready": 1,
            "running": 2, "blocked": 1, "review": 1, "done": 3,
        }
        self.assertEqual(snap["counts"]["by_status"], expected)
        self.assertEqual(len(snap["tasks"]), 11)
        self.assertEqual(len(snap["links"]), 10)
        self.assertEqual(len(snap["active_runs"]), 2)
        self.assertEqual(snap["counts"]["active_runs"], 2)

        by_id = {t["id"]: t for t in snap["tasks"]}
        self.assertEqual(by_id["t-004"]["status"], "running")
        self.assertEqual(by_id["t-004"]["parent_ids"], ["t-003"])
        self.assertEqual(sorted(by_id["t-004"]["child_ids"]), ["t-008", "t-010"])
        self.assertGreaterEqual(by_id["t-004"]["comment_count"], 1)
        self.assertEqual(by_id["t-004"]["active_run_count"], 1)
        self.assertEqual(by_id["t-008"]["block_kind"], "needs_input")
        self.assertNotIn("body", by_id["t-004"])  # card payload stays light
        self.assertNotIn("result", by_id["t-004"])

        profiles = set(snap["run_stats"].keys())
        self.assertTrue({"engineer", "researcher", "architect", "reviewer", "qa"} <= profiles)
        self.assertEqual(snap["run_stats"]["engineer"]["total"], 3)
        self.assertEqual(snap["run_stats"]["engineer"]["active"], 1)
        self.assertEqual(snap["run_stats"]["engineer"]["failed"], 1)
        self.assertGreaterEqual(len(snap["recent_events"]), 30)
        self.assertEqual(snap["recent_events"], sorted(snap["recent_events"], key=lambda e: e["id"], reverse=True))

    def test_task_detail_returns_related_rows(self):
        status, _headers, detail = self.get_json("/api/tasks/t-004")
        self.assertEqual(status, 200)
        task = detail["task"]
        self.assertEqual(task["id"], "t-004")
        self.assertIn("Acceptance criteria", task["body"])
        self.assertEqual(task["branch_name"], "wt/t-004-board-views")
        self.assertEqual(task["current_run_id"], 5)
        self.assertEqual([p["id"] for p in detail["links"]["parents"]], ["t-003"])
        self.assertEqual([c["id"] for c in detail["links"]["children"]], ["t-008", "t-010"])
        self.assertGreaterEqual(len(detail["comments"]), 1)
        self.assertTrue(any("Board columns" in c["body"] for c in detail["comments"]))
        self.assertEqual(len(detail["runs"]), 2)
        self.assertEqual(detail["runs"][0]["status"], "running")
        self.assertEqual(detail["runs"][1]["outcome"], "crashed")
        self.assertTrue(isinstance(detail["runs"][0]["metadata"], dict))
        self.assertEqual(len(detail["attachments"]), 1)
        self.assertEqual(detail["attachments"][0]["filename"], "board-layout-notes.md")
        self.assertNotIn("stored_path", detail["attachments"][0])
        self.assertGreaterEqual(len(detail["events"]), 3)
        self.assertTrue(all(isinstance(e["payload"], (dict, list, str, type(None))) for e in detail["events"]))

    def test_snapshot_payloads_are_parsed(self):
        _status, _headers, snap = self.get_json("/api/snapshot")
        event = next(e for e in snap["recent_events"] if e["kind"] == "blocked")
        self.assertIsInstance(event["payload"], dict)
        self.assertEqual(event["task_id"], "t-008")
        self.assertEqual(event["payload"].get("kind"), "needs_input")

    def test_missing_ticket_is_404(self):
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            self.get("/api/tasks/t-nope")
        self.assertEqual(ctx.exception.code, 404)
        payload = json.loads(ctx.exception.read().decode("utf-8"))
        self.assertIn("not found", payload["error"].lower())

    def test_unknown_api_route_is_404(self):
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            self.get("/api/query")
        self.assertEqual(ctx.exception.code, 404)

    def test_head_has_no_body(self):
        req = urllib.request.Request(self.base + "/api/health", method="HEAD")
        with urllib.request.urlopen(req, timeout=8) as resp:
            body = resp.read()
            self.assertEqual(resp.status, 200)
            self.assertEqual(body, b"")
            self.assertTrue(int(resp.headers["Content-Length"]) > 0)

    # -- read-only guarantees ----------------------------------------------
    def test_all_write_methods_are_rejected_and_database_unchanged(self):
        before = self.db_digest()
        for method in ("POST", "PUT", "PATCH", "DELETE", "OPTIONS"):
            for path in ("/api/snapshot", "/api/tasks/t-004", "/api/health"):
                status, headers, body = self.request_method(method, path, data=b'{"title":"hacked"}')
                self.assertEqual(status, 405, "%s %s" % (method, path))
                self.assertEqual(headers.get("Allow"), "GET, HEAD")
                self.assertIn("read-only", json.loads(body.decode("utf-8"))["error"].lower())
        self.assertEqual(before, self.db_digest())
        conn, _path = kv.open_read_only(self.db)
        try:
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM tasks").fetchone()[0], 11)
        finally:
            conn.close()

    def test_connection_refuses_sql_writes(self):
        conn, _path = kv.open_read_only(self.db)
        try:
            self.assertEqual(conn.execute("PRAGMA query_only").fetchone()[0], 1)
            with self.assertRaises(sqlite3.OperationalError):
                conn.execute("UPDATE tasks SET title = 'changed' WHERE id = 't-001'")
            with self.assertRaises(sqlite3.OperationalError):
                conn.execute("INSERT INTO tasks (id, title, status, created_at) VALUES ('x','x','todo',0)")
            with self.assertRaises(sqlite3.OperationalError):
                conn.execute("DELETE FROM tasks WHERE id = 't-001'")
        finally:
            conn.close()
        check, _path = kv.open_read_only(self.db)
        try:
            row = check.execute("SELECT title FROM tasks WHERE id='t-001'").fetchone()
            self.assertEqual(row[0], "Audit kanban schema and write boundaries")
        finally:
            check.close()

    def test_non_loopback_host_header_is_rejected(self):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=8)
        try:
            conn.putrequest("GET", "/api/health", skip_host=True)
            conn.putheader("Host", "evil.example")
            conn.endheaders()
            resp = conn.getresponse()
            body = resp.read()
            self.assertEqual(resp.status, 403)
            self.assertIn(b"Loopback", body)
        finally:
            conn.close()

    def test_missing_database_is_reported(self):
        missing = Path(self.tmp.name) / "does-not-exist.db"
        with self.assertRaises(kv.ViewerError):
            kv.build_snapshot(missing)
        self.assertFalse(missing.exists())

        server = kv.make_server(missing, port=0)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            url = "http://127.0.0.1:%d/api/snapshot" % server.server_address[1]
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                urllib.request.urlopen(url, timeout=8)
            self.assertEqual(ctx.exception.code, 503)
            payload = json.loads(ctx.exception.read().decode("utf-8"))
            self.assertIn("not found", payload["error"].lower())
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=5)

    def test_fingerprint_changes_after_external_commit(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            db = Path(tmpdir) / "live.db"
            fixture.build_fixture(db, now=int(time.time()))
            first = kv.build_snapshot(db)["meta"]["fingerprint"]
            again = kv.build_snapshot(db)["meta"]["fingerprint"]
            self.assertEqual(first, again)

            import json as _json
            wconn = sqlite3.connect(str(db))
            wconn.execute(
                "INSERT INTO tasks (id, title, status, created_at) VALUES (?, ?, ?, ?)",
                ("t-new", "Fresh task", "todo", int(time.time())),
            )
            wconn.execute(
                "INSERT INTO task_events (task_id, kind, payload, created_at) VALUES (?, ?, ?, ?)",
                ("t-new", "created", _json.dumps({"title": "Fresh task"}), int(time.time())),
            )
            wconn.commit()
            wconn.close()

            second_snapshot = kv.build_snapshot(db)
            self.assertNotEqual(first, second_snapshot["meta"]["fingerprint"])
            self.assertEqual(second_snapshot["counts"]["total"], 12)
            self.assertTrue(any(t["id"] == "t-new" for t in second_snapshot["tasks"]))


if __name__ == "__main__":
    unittest.main(verbosity=2)
