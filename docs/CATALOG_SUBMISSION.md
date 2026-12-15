# Catalog submission draft: kanban-viewer

Working notes for listing this plugin in `NousResearch/hermes-agent/plugin-catalog/`.
Nothing here is submitted yet. The catalog entry draft lives at `catalog/kanban-viewer.yaml`.

## Before submitting

1. **Replace the screenshots with Desktop captures.** The seven images in
   `docs/screenshots/` were captured from the standalone localhost UI, not from the
   Hermes Desktop page at `/kanban-viewer`. They show the same views, but a catalog
   reviewer will reasonably read them as Desktop screenshots. Recapture them from the
   Desktop surface and commit before choosing the pin.
2. **Re-pin the SHA.** `catalog/kanban-viewer.yaml` currently pins
   `0d247b80eac63d0c8cc527f233adbcd7f335c833`, which is the base commit of this
   worktree. It must be re-pinned to the final reviewed commit, and `docs_url` plus all
   six screenshot URLs must carry that same SHA.
3. **Push the pinned commit to the public repo** so the raw URLs resolve. Verify each of
   the six screenshot URLs returns 200.
4. **Validate the package at the pinned commit:**
   ```bash
   hermes plugins validate /path/to/checkout/plugin --install-deps
   ```

The catalog caps `screenshots` at six, so `drawer.png` (the ticket detail drawer) is left
out of the entry. The drawer is still shown in the repo README.

## Submission steps

```bash
# Fork of NousResearch/hermes-agent, branch off current main
git checkout -b catalog/kanban-viewer-v0.1.0

# Add exactly one file
cp catalog/kanban-viewer.yaml plugin-catalog/kanban-viewer.yaml
git add plugin-catalog/kanban-viewer.yaml
git commit -m "plugin-catalog: add kanban-viewer"

# Open against NousResearch/hermes-agent:main
```

One YAML file per PR, nothing else in the diff.

## Draft PR body

> Title: `plugin-catalog: add kanban-viewer`

---

This adds a catalog entry for `kanban-viewer`, a read-only viewer for Hermes Kanban
boards. I maintain the repo.

The plugin gives Hermes Desktop a `/kanban-viewer` page with seven views over an existing
board: overview, board, tickets, dependencies, agents, activity, and a ticket detail
drawer. It is a viewer only. Nothing in it writes to a board, creates one, or changes a
ticket.

It uses two Hermes surfaces. The dashboard half registers a FastAPI `APIRouter` mounted at
`/api/plugins/kanban-viewer/` with four GET routes and no other verbs: `/health`,
`/boards`, `/snapshot`, and `/tasks/{task_id}`. The Desktop half is a plugin SDK page that
adds a sidebar nav item and one command palette entry, and imports only
`@hermes/plugin-sdk`, `react`, and `react/jsx-runtime`.

Disclosures under admission rule 13:

- **Network calls:** none.
- **Reads outside plugin data:** it reads `kanban.db` files under the active
  `HERMES_HOME`. Every connection is opened with the SQLite URI flag `mode=ro` and then
  sets `PRAGMA query_only = ON`, so the connection cannot write even if a query tried to.
- **Shell commands:** none.
- **Background processes:** none. The only recurring work is React Query polling while the
  page is open, which stops when the page closes.
- **Stored credentials or state:** none. No config schema, no `requires_env`, no OAuth, no
  files written.

Two more things worth flagging:

`hermes plugins validate plugin` passes with one warning. The warning is catalog rule 9,
private core imports: `dashboard/plugin_api.py` imports `hermes_cli.kanban_db` and
`hermes_cli.kanban_db_boards`. I use them only to resolve board paths and board metadata,
so that the viewer finds the same boards the CLI does instead of guessing at paths. I do
not call `init_db` or any write path. I understand these can break on any release, and I am
happy to move to a public surface if there is one, or to open an issue for the seam if
there is not.

The screenshots in the entry currently come from the standalone localhost UI rather than
the Desktop page. The views are identical, but I will replace them with Desktop captures
and re-pin before this leaves draft.

`capabilities` is empty across all four lists, which matches the package:
`provides_tools` and `provides_hooks` are empty in `plugin.yaml`, and the plugin registers
no middleware and needs no environment variables.
