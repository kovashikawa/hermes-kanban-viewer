"""Run the required API suite, failing if any tests are missing or skipped."""

import sys
import unittest
from pathlib import Path


if __name__ == "__main__":
    suite = unittest.defaultTestLoader.discover(
        str(Path(__file__).resolve().parent), pattern="test_plugin_api.py"
    )
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    if not result.testsRun or result.skipped:
        sys.exit("The plugin API suite must run at least one test and skip none.")
    sys.exit(0 if result.wasSuccessful() else 1)