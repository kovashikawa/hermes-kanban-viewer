#!/usr/bin/env python3
"""Tests that the plugin's version and compatibility metadata agree.

The plugin ships its identity in several places: the plugin manifest, the
dashboard manifest, the backend API module, the desktop bundle, and the
README. These tests keep those copies in sync so the plugin catalog never
sees an entry whose declared version or capabilities have drifted.

Everything here is standard library only, so the tests run under a bare
system interpreter with no PyYAML and no Hermes installed.
"""

from __future__ import annotations

import json
import re
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

PLUGIN_DIR = ROOT / "plugin"
PLUGIN_YAML = PLUGIN_DIR / "plugin.yaml"
DASHBOARD_MANIFEST = PLUGIN_DIR / "dashboard" / "manifest.json"
PLUGIN_API = PLUGIN_DIR / "dashboard" / "plugin_api.py"
DESKTOP_PLUGIN = PLUGIN_DIR / "desktop" / "plugin.js"
README = ROOT / "README.md"

EXPECTED_NAME = "kanban-viewer"


def _strip_quotes(value):
    """Remove one matching pair of surrounding quotes."""
    if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
        return value[1:-1]
    return value


def _coerce(value):
    """Turn a scalar or inline list into a Python value."""
    if value.startswith("[") and value.endswith("]"):
        inner = value[1:-1].strip()
        if not inner:
            return []
        return [_strip_quotes(item.strip()) for item in inner.split(",")]
    return _strip_quotes(value)


def parse_flat_yaml(path):
    """Parse a flat 'key: value' YAML file without PyYAML.

    The plugin manifest is intentionally flat, so a line parser is enough.
    Only the first colon splits a line, which keeps colons inside quoted
    descriptions intact.
    """
    data = {}
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or ":" not in line:
            continue
        key, _, value = line.partition(":")
        data[key.strip()] = _coerce(value.strip())
    return data


class PluginMetadataTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.manifest = parse_flat_yaml(PLUGIN_YAML)
        cls.dashboard = json.loads(DASHBOARD_MANIFEST.read_text(encoding="utf-8"))
        cls.api_text = PLUGIN_API.read_text(encoding="utf-8")
        cls.desktop_text = DESKTOP_PLUGIN.read_text(encoding="utf-8")
        cls.readme_text = README.read_text(encoding="utf-8")

    def api_app_version(self) -> str:
        """Read APP_VERSION by regex.

        The module imports fastapi and hermes_cli, which are not available
        on a bare system interpreter, so it must not be imported here.
        """
        match = re.search(
            r"^APP_VERSION\s*=\s*[\"']([^\"']+)[\"']",
            self.api_text,
            re.MULTILINE,
        )
        if match is None:
            self.fail("APP_VERSION not found in plugin_api.py")
        return match.group(1)

    def desktop_plugin_id(self) -> str:
        """Read the desktop plugin id from the exported plugin object."""
        match = re.search(
            r"const\s+plugin\s*=\s*\{\s*id\s*:\s*[\"']([^\"']+)[\"']",
            self.desktop_text,
        )
        if match is None:
            self.fail("plugin id not found in desktop/plugin.js")
        return match.group(1)

    def test_version_agrees_across_files(self):
        version = self.manifest["version"]
        self.assertRegex(version, r"^\d+\.\d+\.\d+$")
        self.assertEqual(version, self.dashboard["version"])
        self.assertEqual(version, self.api_app_version())

    def test_plugin_name_agrees_across_files(self):
        self.assertEqual(self.manifest["name"], EXPECTED_NAME)
        self.assertEqual(self.dashboard["name"], EXPECTED_NAME)
        self.assertEqual(self.desktop_plugin_id(), EXPECTED_NAME)

    def test_requires_hermes_is_documented_verbatim(self):
        requires = self.manifest["requires_hermes"]
        self.assertTrue(requires, "requires_hermes is missing from plugin.yaml")
        self.assertIn(
            requires,
            self.readme_text,
            "README.md does not state the requires_hermes range verbatim",
        )

    def test_plugin_declares_no_tools_or_hooks(self):
        # The viewer registers nothing on the Python side. The catalog fails
        # an entry whose declared capabilities drift from what it provides.
        self.assertEqual(self.manifest["provides_tools"], [])
        self.assertEqual(self.manifest["provides_hooks"], [])

    def test_no_compiled_python_is_tracked(self):
        # Catalog rule 17 rejects committed bytecode. Importing plugin_api.py
        # during the API tests legitimately writes __pycache__ into the working
        # tree, so the check is against what git tracks, not what exists.
        try:
            out = subprocess.run(
                ["git", "ls-files", "--", "plugin"],
                cwd=str(ROOT),
                check=True,
                capture_output=True,
                text=True,
            ).stdout
        except (OSError, subprocess.CalledProcessError):
            self.skipTest("git is not available or this is not a checkout")
        tracked = [line for line in out.splitlines() if line.endswith((".pyc", ".pyo"))]
        self.assertEqual(tracked, [], "compiled Python is tracked under plugin/")


if __name__ == "__main__":
    unittest.main()
