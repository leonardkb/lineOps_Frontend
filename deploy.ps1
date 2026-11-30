# deploy.ps1 — build + deploy a Vite frontend to S3/CloudFront with correct cache headers
#
# Usage (run from the project folder that contains package.json and produces ./dist):
#   .\deploy.ps1 lineops
#   .\deploy.ps1 skyrina
#   .\deploy.ps1 lineops -AwsProfile some-other-profile   # optional override
#   .\deploy.ps1 lineops -Roles fabric_warehouse           # "nueva versión" bar only for these roles
#   .\deploy.ps1 lineops -Roles fabric_warehouse,planner   # several roles, comma separated
#   (no -Roles = the update is for everyone)
#
# What it does, in order:
#   1. npm run build
#   2. upload hashed assets  -> cache forever (immutable)
#   3. upload index.html     -> no-cache (always revalidate)  <-- this is what kills the "Monday error"
#   4. upload version.json   -> no-store (read by UpdateBanner to detect new deployments)
#   5. invalidate /index.html, / and /version.json at the CloudFront edge
#
# AWS credentials:
#   Uses the named CLI profile "frontend-deploy" by default, so deploying never
#   depends on whichever credentials happen to be the laptop's default
#   (e.g. the db-admin tunnel user). Set it up once with:
#     aws configure --profile frontend-deploy
#
# Each step is checked: if a build, upload or invalidation fails, the script
# stops immediately instead of continuing and printing "Done".

param(
    [Parameter(Mandatory = $true)]
    [ValidateSet("lineops", "skyrina")]
    [string]$Target,

    [string]$AwsProfile = "frontend-deploy",

    # Roles that should see the "nueva versión" bar for this deployment. Empty = everyone.
    [string[]]$Roles = @()
)

$ErrorActionPreference = "Stop"

# Don't open the AWS CLI pager ("-- More --"), so the script finishes on its own.
$env:AWS_PAGER = ""

# Stop the script if the last external command (npm / aws) failed.
function Assert-LastCommand([string]$Step) {
    if ($LASTEXITCODE -ne 0) {
        throw "$Step failed (exit code $LASTEXITCODE). Deployment stopped; nothing after this step was run."
    }
}

# --- per-frontend settings -------------------------------------------------
$config = @{
    lineops = @{
        Bucket         = "lineops-frontend"
        DistributionId = "E30TTE0NUFZOVJ"
        Dist           = "./dist"
    }
    skyrina = @{
        Bucket         = "skyrina-frontend-app-2026"
        DistributionId = "E3B5K3N56MP55P"
        Dist           = "./dist"   # adjust if the skyrina project builds elsewhere
    }
}

$c = $config[$Target]
$bucket = $c.Bucket
$distId = $c.DistributionId
$distDir = $c.Dist

Write-Host "==> Deploying '$Target' to s3://$bucket (CloudFront $distId) using AWS profile '$AwsProfile'" -ForegroundColor Cyan

# --- 0. check credentials before building ---------------------------------
Write-Host "==> Checking AWS credentials" -ForegroundColor Cyan
aws sts get-caller-identity --profile $AwsProfile --query Arn --output text
Assert-LastCommand "AWS credential check (is the '$AwsProfile' profile configured?)"

# --- 1. build --------------------------------------------------------------
if ($Roles.Count -gt 0) {
    Write-Host "==> Update bar will show only for roles: $($Roles -join ', ')" -ForegroundColor Cyan
} else {
    Write-Host "==> Update bar will show for everyone" -ForegroundColor Cyan
}

Write-Host "==> npm run build" -ForegroundColor Cyan
$env:UPDATE_ROLES = ($Roles -join ",")   # read by the appVersion plugin in vite.config.js
try {
    npm run build
    Assert-LastCommand "npm run build"
} finally {
    Remove-Item Env:UPDATE_ROLES -ErrorAction SilentlyContinue
}

if (-not (Test-Path $distDir)) {
    throw "Build folder '$distDir' not found. Are you in the right project directory?"
}

# --- 2. hashed assets: cache forever --------------------------------------
Write-Host "==> Uploading assets (immutable, cache-forever)" -ForegroundColor Cyan
aws s3 sync $distDir "s3://$bucket" --exclude "*.html" --exclude "version.json" `
    --cache-control "public, max-age=31536000, immutable" `
    --profile $AwsProfile
Assert-LastCommand "Uploading assets"

# --- 3. index.html: never browser-cached ----------------------------------
Write-Host "==> Uploading index.html (no-cache)" -ForegroundColor Cyan
aws s3 sync $distDir "s3://$bucket" --exclude "*" --include "*.html" `
    --cache-control "no-cache, must-revalidate" `
    --profile $AwsProfile
Assert-LastCommand "Uploading index.html"

# --- 4. version.json: never cached -----------------------------------------
# Must NOT be cached: UpdateBanner compares it with the version built into the app.
# A cached copy makes the "nueva versión" bar come back after every reload.
$versionFile = Join-Path $distDir "version.json"
if (Test-Path $versionFile) {
    Write-Host "==> Uploading version.json (no-store)" -ForegroundColor Cyan
    aws s3 cp $versionFile "s3://$bucket/version.json" `
        --cache-control "no-cache, no-store, must-revalidate" `
        --content-type "application/json" `
        --profile $AwsProfile
    Assert-LastCommand "Uploading version.json"
} else {
    Write-Host "==> No version.json in the build (appVersion plugin not in vite.config.js); skipping" -ForegroundColor Yellow
}

# --- 5. invalidate the edge ------------------------------------------------
Write-Host "==> Invalidating CloudFront (/index.html, / and /version.json)" -ForegroundColor Cyan
aws cloudfront create-invalidation --distribution-id $distId --paths "/index.html" "/" "/version.json" `
    --profile $AwsProfile
Assert-LastCommand "CloudFront invalidation"

Write-Host "==> Done. index.html will now always revalidate; hashed assets cache forever." -ForegroundColor Green