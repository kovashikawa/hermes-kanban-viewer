# Contributing

Thanks for looking at this. It is a small project with one maintainer, so the process is light, but the read-only guarantee is non-negotiable and every change is checked against it.

## Ground rules

- **The viewer never writes.** Every SQLite connection opens with `mode=ro` and asserts `PRAGMA query_only = ON`. No route accepts SQL, a file path, or a write payload. A change that adds a write path, however small, will not be merged.
- **Public Hermes surfaces only.** The plugin extends Hermes through `dashboard/plugin_api.py` (an `APIRouter` with GET routes) and the Desktop plugin SDK. It must not patch Hermes code, Desktop markup, or browser prototypes at runtime. The two private core imports in `plugin_api.py` (`hermes_cli.kanban_db`, `hermes_cli.kanban_db_boards`) are a known, disclosed exception; do not add more without discussing it in an issue first.
- **No build step, no dependencies.** The standalone server is standard-library Python; the Desktop half is one plain ESM file that imports only `@hermes/plugin-sdk`, `react`, and `react/jsx-runtime`. Keep it that way.
- **Disclose behaviour.** If a change adds network access, reads outside the board database, shell commands, background work, or stored state, update the Disclosures section in `plugin/README.md` in the same PR.

## Before opening a PR

Run the three checks CI runs:

```bash
# 1. Standalone server and engine tests (stdlib only, Python 3.9+)
python3 -m unittest discover -s tests -v

# 2. Strict catalog validation
hermes plugins validate plugin --require-sdk

# 3. Desktop half parses as ESM
cp plugin/desktop/plugin.js "$TMPDIR/plugin.mjs" && node --check "$TMPDIR/plugin.mjs"
```

If you have a Hermes checkout, also run the API tests against it:

```bash
PYTHONPATH="$HOME/.hermes/hermes-agent" \
  "$HOME/.hermes/hermes-agent/venv/bin/python" \
  tests/run_plugin_api_tests.py
```

The required API runner fails if it discovers no tests or any are skipped. The standalone suite still skips API tests when Hermes or FastAPI is absent.

`hermes plugins validate` prints one warning about private core imports. That warning is expected and documented; any other warning or failure needs fixing.

## Pull requests

- Branch from the default branch. Use `feat/`, `fix/`, `docs/`, `ci/` prefixes.
- Keep PRs small and mergeable. Split exploratory work into a follow-up.
- Write the description yourself: what was wrong, what changed, how you verified it. Link an issue if one exists.
- Do not commit `__pycache__/`, `.pyc`, screenshots of real boards, or any `kanban.db`.

## Reporting bugs

Use the bug report template. Include the Hermes version (`hermes --version`), whether you are using the standalone server or the Desktop plugin, and the smallest board that reproduces it. `tests/fixture.py` builds a demo board you can share safely.

## Security

See [SECURITY.md](SECURITY.md). Do not file read-only bypasses as public issues.
