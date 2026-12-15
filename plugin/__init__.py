"""Kanban Viewer plugin package.

The product lives in two halves shipped from this one folder:

- ``dashboard/plugin_api.py`` serves the strictly read-only board API through
  the gateway at ``/api/plugins/kanban-viewer/``.
- ``desktop/plugin.js`` renders the native Hermes Desktop page at
  ``/kanban-viewer`` and calls that API with ``ctx.rest``.

There are no agent tools, hooks, middleware, or commands to register here.
"""


def register(ctx):
    """Nothing to register on the agent side."""
    return None
