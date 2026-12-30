$ErrorActionPreference = 'Stop'
$repo = 'RJL816/NexusOS'
$version = (Get-Content -Raw package.json | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') {throw 'Use a stable version'}
$tag = "v$version"
$commit = git rev-parse HEAD
if ($LASTEXITCODE -or !$commit -or (git status --porcelain)) {throw 'Commit your changes first'}
$remote = gh api "repos/$repo/commits/main" --jq .sha
if ($LASTEXITCODE -or $remote -ne $commit) {throw 'Check main before publishing'}
npm run verify:release
if ($LASTEXITCODE) {throw 'Verification failed'}
$files = @("release/NexusOS-Setup-$version.exe", "release/NexusOS-Setup-$version.exe.blockmap", "release/latest.yml")
$notes = @('--generate-notes')
if (Test-Path -LiteralPath "docs/$tag.md") { $notes = @('--notes-file',"docs/$tag.md") }
gh release create $tag --repo $repo --target $commit --draft --title "Nexus OS $version" @notes @files
if ($LASTEXITCODE) {throw 'Release not published. Check GitHub drafts.'}
$assets = (gh release view $tag --repo $repo --json assets | ConvertFrom-Json).assets
if ($LASTEXITCODE -or $assets.Count -ne 3) {throw 'Missing assets'}
foreach ($f in $files) {
  $file = Get-Item -LiteralPath $f
  $asset = $assets | Where-Object { $_.name -eq $file.Name }
  if ($asset.size -ne $file.Length) {throw "Size mismatch for $f"}
  if ($asset.digest -and $asset.digest -ne ('sha256:' + (Get-FileHash -LiteralPath $f -Algorithm SHA256).Hash)) {throw "Checksum mismatch for $f"}
}
gh release edit $tag --repo $repo --draft=false --latest
if ($LASTEXITCODE) {throw 'Unable to publish verified draft'}
