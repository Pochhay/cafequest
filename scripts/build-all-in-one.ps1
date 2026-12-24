# Concatenates every migration (in filename order) plus seed.sql into
# supabase/ALL_IN_ONE.sql — the paste-into-the-SQL-editor bootstrap for a fresh
# project when the Supabase CLI isn't available.
#
# Run after adding or editing a migration:  pwsh scripts/build-all-in-one.ps1

$root = Split-Path $PSScriptRoot -Parent
$out = Join-Path $root 'supabase/ALL_IN_ONE.sql'

$parts = @(
  '-- GENERATED FILE - do not edit. Regenerate with scripts/build-all-in-one.ps1',
  '-- All migrations in order, followed by seed data.',
  ''
)

foreach ($f in Get-ChildItem (Join-Path $root 'supabase/migrations/*.sql') | Sort-Object Name) {
  $parts += "-- ============ $($f.Name) ============"
  $parts += (Get-Content $f.FullName -Raw)
}

$parts += '-- ============ seed.sql ============'
$parts += (Get-Content (Join-Path $root 'supabase/seed.sql') -Raw)

($parts -join "`n`n") | Set-Content $out -Encoding utf8NoBOM
Write-Host "Wrote $out"
