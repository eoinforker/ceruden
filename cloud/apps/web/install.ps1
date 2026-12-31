# Ceruden one-line installer for Windows (x64 / ARM64 via x64 emulation).
# Usage:
#   irm https://ceruden.com/install.ps1 | iex
# Optional environment variables:
#   $env:CERUDEN_VERSION           Pin a release tag (e.g. v1.4.226). Default: latest release.
#   $env:CERUDEN_SILENT            Set to "1" to pass /S to the NSIS installer.
#   $env:CERUDEN_DRY_RUN           Set to "1" to print the resolved release and URL without installing.
#   $env:CERUDEN_ALLOW_UNVERIFIED  Set to "1" to continue if SHA256SUMS.txt or Get-FileHash is unavailable (mismatch still aborts).

& {
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'

    $Repo = 'eoinforker/ceruden'
    $ApiLatestUrl = "https://api.github.com/repos/$Repo/releases/latest"
    $WebLatestUrl = "https://github.com/$Repo/releases/latest"
    $ReleasesBaseUrl = "https://github.com/$Repo/releases/download"
    $AssetName = 'ceruden-windows-setup.exe'
    $AllowUnverified = ($env:CERUDEN_ALLOW_UNVERIFIED -eq '1')

    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 -bor [Net.SecurityProtocolType]::Tls13
    } catch {
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    }

    function Write-Step {
        param([string]$Message)
        Write-Host "==> $Message" -ForegroundColor Cyan
    }

    function Resolve-CerudenArch {
        $arch = $null
        try {
            $arch = [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString()
        } catch {
            $arch = $env:PROCESSOR_ARCHITECTURE
        }

        switch -Regex ($arch) {
            '^(X64|AMD64)$' { return 'x64' }
            '^Arm64$' {
                Write-Warning 'Native Windows ARM64 builds are not published yet. Downloading the 64-bit Windows installer (runs via Windows ARM64 x64 emulation).'
                return 'arm64'
            }
            default {
                throw "Unsupported Windows architecture '$arch'. Ceruden requires 64-bit Windows (x64 or ARM64)."
            }
        }
    }

    function Format-CerudenVersion {
        param([string]$Raw)
        $trimmed = $Raw.Trim() -replace '^refs/tags/', ''
        if ($trimmed -notmatch '^v?[0-9]+\.[0-9]+\.[0-9]+([.-][0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$') {
            throw "Invalid CERUDEN_VERSION '$Raw'. Expected a tag like v1.4.226."
        }
        if (-not $trimmed.StartsWith('v')) {
            return "v$trimmed"
        }
        return $trimmed
    }

    function Resolve-LatestVersionFromRedirect {
        $resolvedUrl = $null

        try {
            $webReq = [System.Net.HttpWebRequest]::Create($WebLatestUrl)
            $webReq.Method = 'HEAD'
            $webReq.AllowAutoRedirect = $false
            $webReq.UserAgent = 'ceruden-installer'
            $webResp = $webReq.GetResponse()
            try {
                $resolvedUrl = $webResp.Headers['Location']
            } finally {
                $webResp.Close()
            }
        } catch {
            $resolvedUrl = $null
        }

        if (-not ($resolvedUrl -and $resolvedUrl -match '/releases/tag/')) {
            try {
                $resp = Invoke-WebRequest -Uri $WebLatestUrl -Method Head -Headers @{ 'User-Agent' = 'ceruden-installer' } -UseBasicParsing
                if ($resp.BaseResponse) {
                    if ($resp.BaseResponse.PSObject.Properties['ResponseUri'] -and $resp.BaseResponse.ResponseUri) {
                        $resolvedUrl = $resp.BaseResponse.ResponseUri.AbsoluteUri
                    } elseif ($resp.BaseResponse.PSObject.Properties['RequestMessage'] -and $resp.BaseResponse.RequestMessage -and $resp.BaseResponse.RequestMessage.RequestUri) {
                        $resolvedUrl = $resp.BaseResponse.RequestMessage.RequestUri.AbsoluteUri
                    }
                }
            } catch {
                $resolvedUrl = $null
            }
        }

        if ($resolvedUrl -and $resolvedUrl -match '/releases/tag/([^/?#]+)') {
            return Format-CerudenVersion -Raw $Matches[1]
        }
        return $null
    }

    function Resolve-CerudenVersion {
        if (-not [string]::IsNullOrWhiteSpace($env:CERUDEN_VERSION)) {
            return Format-CerudenVersion -Raw $env:CERUDEN_VERSION
        }

        $headers = @{
            'User-Agent' = 'ceruden-installer'
            'Accept'     = 'application/vnd.github+json'
        }

        $apiError = $null
        try {
            $release = Invoke-RestMethod -Uri $ApiLatestUrl -Headers $headers -Method Get
            if ($release -and $release.tag_name) {
                return Format-CerudenVersion -Raw $release.tag_name
            }
        } catch {
            $apiError = $_.Exception.Message
        }

        # Fallback to GitHub's /releases/latest redirect if the unauthenticated API rate-limits.
        $redirectTag = Resolve-LatestVersionFromRedirect
        if ($redirectTag) {
            return $redirectTag
        }

        if ($apiError) {
            throw "Could not fetch latest Ceruden release from GitHub ($apiError). Set `$env:CERUDEN_VERSION = 'v1.4.226' and retry."
        }
        throw "Could not determine the latest Ceruden release from GitHub. Set `$env:CERUDEN_VERSION = 'v1.4.226' and retry."
    }

    function Verify-CerudenChecksum {
        param(
            [string]$SumsPath,
            [string]$FilePath,
            [string]$Name
        )

        $expected = $null
        foreach ($line in Get-Content -Path $SumsPath) {
            if ($line -match '^\s*([a-fA-F0-9]{64})\s+\*?(.+?)\s*$') {
                if ($Matches[2] -eq $Name) {
                    $expected = $Matches[1].ToLowerInvariant()
                    break
                }
            }
        }

        if (-not $expected) {
            if ($AllowUnverified) {
                Write-Warning "No SHA-256 entry found for $Name in SHA256SUMS.txt; continuing without checksum verification (CERUDEN_ALLOW_UNVERIFIED=1)."
                return
            }
            throw "No SHA-256 entry found for $Name in SHA256SUMS.txt. Aborting installation. Set `$env:CERUDEN_ALLOW_UNVERIFIED = '1' to bypass checksum verification."
        }

        if (-not (Get-Command Get-FileHash -ErrorAction SilentlyContinue)) {
            if ($AllowUnverified) {
                Write-Warning 'Get-FileHash is unavailable; continuing without checksum verification (CERUDEN_ALLOW_UNVERIFIED=1).'
                return
            }
            throw "Get-FileHash is unavailable; cannot verify SHA-256 checksum. Set `$env:CERUDEN_ALLOW_UNVERIFIED = '1' to bypass checksum verification."
        }

        $actual = (Get-FileHash -Path $FilePath -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($actual -ne $expected) {
            throw "SHA-256 mismatch for $Name! Expected $expected, got $actual."
        }
        Write-Step "Verified SHA-256 checksum for $Name."
    }

    $arch = Resolve-CerudenArch
    $version = Resolve-CerudenVersion
    $assetUrl = "$ReleasesBaseUrl/$version/$AssetName"
    $sumsUrl = "$ReleasesBaseUrl/$version/SHA256SUMS.txt"

    if ($assetUrl -notlike 'https://*' -or $sumsUrl -notlike 'https://*') {
        throw 'Refusing non-HTTPS download URL.'
    }

    if ($env:CERUDEN_DRY_RUN -eq '1') {
        Write-Host 'Ceruden install dry-run:'
        Write-Host "  OS:       windows"
        Write-Host "  Arch:     $arch"
        Write-Host "  Version:  $version"
        Write-Host "  Asset:    $AssetName"
        Write-Host "  URL:      $assetUrl"
        Write-Host "  Sums URL: $sumsUrl"
        return
    }

    $tempDir = Join-Path ([System.IO.Path]::GetTempPath()) ("ceruden-install-" + [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $tempDir -Force | Out-Null

    try {
        $installerPath = Join-Path $tempDir $AssetName
        $sumsPath = Join-Path $tempDir 'SHA256SUMS.txt'
        $headers = @{ 'User-Agent' = 'ceruden-installer' }

        Write-Step "Downloading Ceruden $version ($AssetName)..."
        Invoke-WebRequest -Uri $assetUrl -OutFile $installerPath -Headers $headers -UseBasicParsing

        $sumsDownloaded = $false
        try {
            Invoke-WebRequest -Uri $sumsUrl -OutFile $sumsPath -Headers $headers -UseBasicParsing
            $sumsDownloaded = $true
        } catch {
            if ($AllowUnverified) {
                Write-Warning "Could not download SHA256SUMS.txt for $version; continuing without checksum verification (CERUDEN_ALLOW_UNVERIFIED=1)."
            } else {
                throw "Could not download SHA256SUMS.txt for $version ($($_.Exception.Message)). Aborting installation. Set `$env:CERUDEN_ALLOW_UNVERIFIED = '1' to bypass checksum verification."
            }
        }

        if ($sumsDownloaded) {
            Verify-CerudenChecksum -SumsPath $sumsPath -FilePath $installerPath -Name $AssetName
        }

        Write-Step 'Launching Ceruden installer...'
        $installArgs = @()
        if ($env:CERUDEN_SILENT -eq '1') {
            $installArgs += '/S'
        }

        $startParams = @{
            FilePath = $installerPath
            PassThru = $true
            Wait     = $true
        }
        if ($installArgs.Count -gt 0) {
            $startParams['ArgumentList'] = $installArgs
        }

        $process = Start-Process @startParams
        if ($process.ExitCode -ne 0) {
            throw "Ceruden installer exited with code $($process.ExitCode)."
        }

        Write-Host ''
        Write-Step "Ceruden $version installed."
        Write-Host 'Start free — no account or API key needed to try.'
        Write-Host 'First launch note: if Windows SmartScreen warns about an unrecognized preview build, click "More info" -> "Run anyway".'
    } finally {
        if (Test-Path -Path $tempDir) {
            Remove-Item -Path $tempDir -Recurse -Force -ErrorAction SilentlyContinue
        }
    }
}
