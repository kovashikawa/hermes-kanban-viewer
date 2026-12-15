# Security policy

## What this project promises

The viewer is read-only by construction. Specifically:

- SQLite is opened with the URI flag `mode=ro`, and `PRAGMA query_only = ON` is set and asserted on every connection.
- The standalone server implements only `GET` and `HEAD`, binds to `127.0.0.1`, and rejects non-loopback `Host` headers.
- The plugin API exposes only `GET` routes under `/api/plugins/kanban-viewer/`.
- No endpoint accepts SQL, a filesystem path, or a write payload. Board slugs are validated against the Kanban slug grammar; task ids are parameterized.
- Attachment bytes are never served; only metadata is shown.
- A missing database is reported as an error and never created.

Anything that breaks one of these is a security bug, even if no data is lost.

## Reporting a vulnerability

Please report privately. Use **Report a vulnerability** under the repository's Security tab, which opens a private advisory visible only to the maintainer. If that option is not available, open a GitHub issue titled `Security contact request` with no technical details and the maintainer will reach out through a private channel.

Include the Hermes version, whether the issue affects the standalone server or the Desktop plugin, and a reproduction against a fixture board (`python3 tests/fixture.py /tmp/demo.db`) rather than a real one.

## Response

This is a single-maintainer project. Expect an acknowledgement within a week and a fix or a documented mitigation as soon as one is confirmed. Fixes are released as a new commit on the default branch; if the plugin is listed in the Hermes plugin catalog at that time, a SHA-bump PR follows.

## Supported versions

Only the current default branch is supported. There are no backports.
