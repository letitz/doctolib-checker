# doctolib-checker

Periodically poll [Doctolib](https://www.doctolib.fr) for open appointment slots
and notify when availability appears.

Each invocation runs a **single check pass** and exits, so it can be driven by
any scheduler (cron, systemd timer, etc.). Provider details live in a local
JSON config that stays **out of the repository**; a sample config with a harmless
placeholder provider is committed.

## Requirements

- Node.js **>= 22.18** (native TypeScript type-stripping, no build step)
- npm (for dev tooling only — the runtime has **zero runtime dependencies**)

## Quickstart

Install dev tooling and run all checks:

```bash
make install
make all          # typecheck + lint + test
```

Run a single check against the provider from `doctolib-checker.json`:

```bash
node --experimental-strip-types ./src/index.ts
```

With a specific config file:

```bash
node --experimental-strip-types ./src/index.ts --config doctolib-checker.sample.json
```

## Configuration

Providers and notifiers are read from a JSON config file. By default it loads
`./doctolib-checker.json` (override with `--config`).

Because the config may contain your real provider details, the default
`doctolib-checker.json` is **gitignored** — it will never be committed. Use
`doctolib-checker.sample.json` (committed) as a copyable template.

### Provider fields

| Field | Description |
|---|---|
| `type` | `"doctolib"` |
| `name` | Display name for the provider |
| `practiceId` | Doctolib practice id, e.g. `practice-51554` |
| `motiveId` | (optional) Visit motive id to filter slots |
| `profileSlug` | (optional) Profile slug on doctolib.fr |
| `lookaheadDays` | (optional) Lookahead window in days (default `7`) |

### Notifiers

- **console** (default) — logs a formatted summary.
- **webhook** — `POST` a `SlotEvent` JSON payload to `url`.
- **file** — appends JSON lines to `path`.

## Scheduling

Each run is a single pass, so a scheduler drives the cadence.
Example cron entry (every 5 minutes):

```cron
*/5 * * * *  cd /path/to/doctolib-checker && node --experimental-strip-types ./src/index.ts >> doctolib-checker.log 2>&1
```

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