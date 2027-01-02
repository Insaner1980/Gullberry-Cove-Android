# Run in the Windows account that protects the Gullberry Cove upload key.
$ErrorActionPreference = 'Stop'
if ($args -cmatch '^(-[qiwdsSta]*[mxh?vV]|--(dry-run|task-graph|exclude-task|help|version)(=|$))') {
    throw 'Signing requires a real bundle build without excluded tasks.'
}
$keys = Join-Path $env:USERPROFILE '.android\GullberryCove'
$key = Join-Path $keys 'upload.p12'
$secret = Join-Path $keys 'upload.dpapi'
$bundle = Join-Path $PSScriptRoot 'app\build\outputs\bundle\release\app-release.aab'
$homeLine = & {
    # Windows PowerShell treats Java's settings on stderr as errors.
    $ErrorActionPreference = 'Continue'
    java -XshowSettings:properties -version 2>&1 | Select-String '^\s*java.home = '
    if ($LASTEXITCODE) { throw 'Java discovery failed' }
}
if (!$homeLine) { throw 'Cannot locate java.home' }
$signer = Join-Path ($homeLine.ToString().Split('=', 2)[1].Trim()) 'bin\jarsigner.exe'
if (!(Test-Path $signer) -or !(Test-Path $key) -or !(Test-Path $secret)) { throw 'Missing JDK or upload key' }

& "$PSScriptRoot\gradlew.bat" -p $PSScriptRoot --no-daemon :app:bundleRelease @args
if ($LASTEXITCODE) { throw 'Release build failed' }
$password = Get-Content -LiteralPath $secret -Raw | ConvertTo-SecureString
try {
    $env:COVE_SIGNING_SECRET = [System.Net.NetworkCredential]::new('', $password).Password
    & $signer -keystore $key -storepass:env COVE_SIGNING_SECRET $bundle gullberry-upload
    if ($LASTEXITCODE) { throw 'Bundle signing failed' }
    & $signer -verify -strict -keystore $key -storepass:env COVE_SIGNING_SECRET $bundle gullberry-upload
    if ($LASTEXITCODE) { throw 'Bundle verification failed' }
} finally {
    Remove-Item Env:COVE_SIGNING_SECRET -ErrorAction SilentlyContinue
    $password.Dispose()
}
Write-Output $bundle
