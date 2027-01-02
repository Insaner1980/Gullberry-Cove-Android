#Requires -Version 7.0
[CmdletBinding(PositionalBinding = $false)]
param(
    [switch]$PlanOnly,
    [switch]$AllowExternalUpload,

    [ValidateRange(1, 86400)][int]$GradleTimeoutSeconds = 3600
)

$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$gradleArguments = @(
    '--no-daemon', '--no-configuration-cache', '--console=plain',
    'sonar', '-Dsonar.qualitygate.wait=true'
)
if ($PlanOnly) {

    Write-Output @(
        'sonar',
        "  - root: $projectRoot",
        '  - project: Insaner1980_Gullberry-Cove-Android (organization: insaner1980)',
        '  - server: https://sonarcloud.io',
        '  - local working tree -> SonarCloud project main branch',
        '  - debug build and Android Lint report',
        '  - Android unit tests and bundled game sources',
        "  - Gradle: $($gradleArguments -join ' ')",
        '  - uploads source and analysis metadata; waits for the quality gate',
        '  - report: reports/sonar.txt',
        '  - actual execution requires -AllowExternalUpload and SONAR_TOKEN'
    )
    exit 0
}
if (-not $AllowExternalUpload) {
    Write-Error 'EXTERNAL_UPLOAD_APPROVAL_REQUIRED: use -AllowExternalUpload after reviewing sonar -PlanOnly.' -ErrorAction Continue
    exit 2
}
if ([string]::IsNullOrWhiteSpace($env:SONAR_TOKEN)) {
    if (Get-Command Set-SonarTokenFromCliCredential -ErrorAction SilentlyContinue) {
        Set-SonarTokenFromCliCredential | Out-Null
    }
}
if ([string]::IsNullOrWhiteSpace($env:SONAR_TOKEN)) {
    Write-Error 'SONAR_TOKEN_MISSING: run sonar through the configured PowerShell profile.' -ErrorAction Continue
    exit 2
}

$reportPath = Join-Path $projectRoot 'reports/sonar.txt'
try {
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $reportPath) | Out-Null
    Set-Content -LiteralPath $reportPath -Encoding utf8 -Value @(
        'sonar', "Root: $projectRoot", 'Project: Insaner1980_Gullberry-Cove-Android', "Started: $(Get-Date -Format o)"
    )
    $key = 'Insaner1980_Gullberry-Cove-Android'
    $auth = @{ Authentication = 'Bearer'; Token = ConvertTo-SecureString $env:SONAR_TOKEN -AsPlainText -Force }
    $api = 'https://sonarcloud.io/api'
    $project = Invoke-RestMethod "$api/components/show?component=$key" @auth
    if ($project.component.key -ne $key -or $project.component.qualifier -ne 'TRK') {
        throw "No accessible SonarCloud project for $key. Create or connect the Android project first."
    }
    $installationRoot = if ([string]::IsNullOrWhiteSpace($env:ANDROID_CHECK_HOME)) { Join-Path $projectRoot '../Android-check' } else { $env:ANDROID_CHECK_HOME }
    $runtime = Join-Path $installationRoot 'tools/CheckRuntime.psm1'
    Import-Module $runtime -Force -ErrorAction Stop
    $result = Invoke-ManagedProcess -Executable (Join-Path $projectRoot 'gradlew.bat') `
        -Arguments $gradleArguments -WorkingDirectory $projectRoot -TimeoutSeconds $GradleTimeoutSeconds
    foreach ($stream in @($result.StandardOutput, $result.StandardError)) {
        if (-not [string]::IsNullOrWhiteSpace($stream)) {
            $safeOutput = $stream.Replace($env:SONAR_TOKEN, '[REDACTED_SECRET]')
            Add-Content -LiteralPath $reportPath -Encoding utf8 -Value $safeOutput
            Write-Output $safeOutput
        }
    }
    if ($result.TimedOut) {
        throw "Sonar analysis timed out after $GradleTimeoutSeconds seconds."
    }
    if ($result.ExitCode -ne 0) {
        if (($result.StandardOutput + "`n" + $result.StandardError) -match '(?m)^\s*(?:>\s*)?QUALITY GATE STATUS: FAILED\b') {
            $summary = 'sonar: FINDINGS - analysis completed, but the SonarCloud quality gate failed.'
            Add-Content -LiteralPath $reportPath -Encoding utf8 -Value $summary
            Write-Output $summary
            exit 1
        }
        throw "Sonar analysis failed (exit $($result.ExitCode))."
    }
    $issues = Invoke-RestMethod "$api/issues/search?componentKeys=$key&statuses=OPEN,CONFIRMED&ps=1" @auth
    if ($null -eq $issues.paging.total) { throw 'SonarCloud issue count unavailable.' }
    $summary = "Quality Gate passed. Open or confirmed issues in overall code: $($issues.paging.total)"
    Add-Content -LiteralPath $reportPath -Value $summary
    Write-Output $summary
    if ($issues.paging.total -gt 0) { exit 1 }
    exit 0
} catch {
    $message = $_.Exception.Message.Replace($env:SONAR_TOKEN, '[REDACTED_SECRET]')
    Add-Content -LiteralPath $reportPath -Encoding utf8 -Value "ERROR: $message" -ErrorAction SilentlyContinue
    Write-Error $message -ErrorAction Continue
    exit 2
}
