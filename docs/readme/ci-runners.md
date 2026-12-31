# CI runners

All workflows run on free GitHub-hosted standard runners: the repository is
public and the Enterprise plan allows 1,000 concurrent jobs (50 macOS).

PR checks, macOS/Linux/Windows release builds, template qualification, node-server lanes, and benchmarks run
entirely on GitHub-hosted `ubuntu-*`, `macos-15`, `macos-15-intel`, and
`windows-2022` runners.

Unit tests run as 12 shards on `ubuntu-24.04-arm`; `CERUDEN_UNIT_FULL_SHARD_COUNT`
tunes the count. Preflight (lint and typecheck) also runs on hosted ARM: shards,
packaging and the layout oracle do not wait for it, so its slower runner stays
off the gate's critical path. The layout oracle and advisory e2e lanes run on
`ubuntu-24.04`. Git compatibility runs one Git version per hosted job: three
lanes sharing one 4-vCPU runner pushed real-Git tests past their timeouts.

Keep matrix platform keys separate from runner labels: platform keys select
native slots, architectures, cache identities, and upload conditions.

## Cache stores

All jobs share GitHub's Actions cache store. Native module keys include the OS
image (and architecture for per-arch macOS packaging jobs), so a hosted
`ubuntu-22.04` consumer needs a hosted `ubuntu-22.04` warm leg.

GitHub's Actions cache is capped at 10 GB per repository and evicts the least
recently used entries first. Seed shared caches from `main`; avoid per-PR saves
of large or single-use artifacts, and prefer the lookup-only and restore-only
patterns in `.github/actions`.

## Platform exceptions

- Linux libc qualification keeps its pinned manylinux and Alpine containers.
