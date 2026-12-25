# tools/bridge/perf/meter.ps1 - runs meter.cs for the helper (2026-12-25, docs/current/sor/performance.md).
# Below normal priority: when the PC has other work, the meter waits, never the other way round.
param([Parameter(Mandatory = $true)][string]$Source)
$ErrorActionPreference = 'Stop'
[Diagnostics.Process]::GetCurrentProcess().PriorityClass = 'BelowNormal'
Add-Type -Path $Source
[IconSplitterMeter]::Serve()
