param(
  [switch]$SkipDocker,
  [switch]$SkipSeed
)

$ErrorActionPreference = "Stop"

Write-Host "Installing workspace dependencies..."
pnpm install

if (-not $SkipDocker) {
  Write-Host "Starting local infrastructure..."
  docker compose up -d
}

Write-Host "Generating Prisma client..."
pnpm db:generate

Write-Host "Applying database migrations..."
pnpm db:migrate

if (-not $SkipSeed) {
  Write-Host "Seeding local data..."
  pnpm db:seed
}

Write-Host "Running workspace verification..."
pnpm -r typecheck
pnpm -r test

Write-Host "Bootstrap complete. Start the apps with 'pnpm dev'."
