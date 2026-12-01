# doctolib-checker

Periodically poll [Doctolib](https://www.doctolib.fr) for open appointment slots
and notify when availability appears.

Designed to be driven by a scheduler (GitHub Actions cron by default): each
invocation runs a **single check pass** and exits. Provider details are supplied
via secrets / environment variables, so nothing provider-specific lives in the repo.

## Requirements

- Node.js **>= 22.18** (native TypeScript type-stripping, no build step)
- npm (for dev tooling only — the runtime has **zero runtime dependencies**)

## Quickstart

Install dev tooling and run all checks:

```bash
make install
make all          # typecheck + lint + test
```

Run a single check against the live provider (via secrets/env):

```bash
export DOCTOLIB_PRACTICE_ID=practice-804808
export DOCTOLIB_MOTIVE_ID=16044984
node --experimental-strip-types ./src/index.ts
```

## Configuration

Provider and notification settings come from environment variables (typically
GitHub secrets) and override anything in `doctolib-checker.json`.

| Variable | Required | Description |
|---|---|---|
| `DOCTOLIB_PRACTICE_ID` | **yes** | Doctolib practice id, e.g. `practice-804808` |
| `DOCTOLIB_MOTIVE_ID` | no | Visit motive id to filter slots |
| `DOCTOLIB_NAME` | no | Display name for the provider |
| `DOCTOLIB_PROFILE_SLUG` | no | Profile slug, e.g. `joyeuse/eva-charpentier` |
| `DOCTOLIB_LOOKAHEAD_DAYS` | no | Lookahead window in days (default `7`) |
| `DOCTOLIB_WEBHOOK_URL` | no | When set, POST slot events here (overrides console notifier) |

When `DOCTOLIB_PRACTICE_ID` is set, it **overrides** the committed `providers`
array in `doctolib-checker.json`.

### Notifiers

- **console** (default) — logs a formatted summary.
- **webhook** — `POST` a `SlotEvent` JSON payload to the URL. Set
  `DOCTOLIB_WEBHOOK_URL` to activate.
- **file** — appends JSON lines to a path (configured in
  `doctolib-checker.json` only).

`$VAR` / `${VAR}` in `doctolib-checker.json` `url`/`path` values are expanded from
the environment.

## GitHub Actions

`.github/workflows/check.yml` schedules a run every 5 minutes (`*/5 * * * *`).
Provider details are passed as secrets (`DOCTOLIB_PRACTICE_ID`,
`DOCTOLIB_MOTIVE_ID`, `DOCTOLIB_NAME`, `DOCTOLIB_PROFILE_SLUG`). Set
`DOCTOLIB_WEBHOOK_URL` as a secret to enable notifications.

Trigger the workflow manually via the **Run workflow** button
(`workflow_dispatch`) to test without waiting for the schedule.

> **Note:** Doctolib has no public appointment API; this polls their public
> booking JSON endpoint with a browser user-agent. Use it responsibly and at a
> low cadence (the 5-minute default is fine). Respect Doctolib's terms of
> service.

## Project layout

```
src/
  index.ts               CLI entry
  config.ts              Config loading (file + env/secrets)
  checker.ts             Single-pass check orchestration
  notify.ts              Console / webhook / file notifiers
  providers/doctolib.ts  Doctolib provider (stateless fetch)
test/
  config.test.ts         Config + env-override tests
  doctolib.test.ts       Provider parsing tests
```

## Development

```bash
make install     # npm install
make typecheck   # tsc --noEmit
make lint        # eslint src test
make test        # node --test (built-in runner)
make all         # typecheck + lint + test
```