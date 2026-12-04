param(
  [Parameter(Mandatory = $true)][string]$ExecutablePath,
  [Parameter(Mandatory = $true)][ValidateSet("Install", "Uninstall", "Stop")][string]$Mode,
  [string]$UserId,
  [string]$ElevationResultPath
)

$ErrorActionPreference = "Stop"
$taskName = "AnxOSAgent"
$legacyTaskNames = @("AnxOS Agent")
$healthDeadlineSeconds = 150
$healthRequestTimeoutSeconds = 5
$healthPollIntervalMs = 750

function Test-IsAdministrator {
  $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
  $principal = [Security.Principal.WindowsPrincipal]::new($identity)
  return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Write-ElevationResult {
  param([int]$ExitCode)
  if (-not $ElevationResultPath) { return }
  try {
    Set-Content -LiteralPath $ElevationResultPath -Value $ExitCode -Encoding ASCII -ErrorAction Stop
  } catch {}
}

function Stop-OwnedAgentProcess {
  param([string]$ExpectedExecutable)
  $normalizedExecutable = [IO.Path]::GetFullPath($ExpectedExecutable)
  Get-CimInstance Win32_Process -Filter "Name = 'AnxOS Control Center.exe'" -ErrorAction SilentlyContinue |
    Where-Object {
      $_.ExecutablePath -and
      [IO.Path]::GetFullPath($_.ExecutablePath) -eq $normalizedExecutable -and
      ($_.CommandLine -match '(?i)(?:^|\s)--agent(?:\s|$)' -or $_.CommandLine -match '(?i)local-agent-runtime.+agent[\\/]src[\\/]server\.js')
    } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}

function Test-OwnedAgentProcess {
  param([string]$ExpectedExecutable)
  $normalizedExecutable = [IO.Path]::GetFullPath($ExpectedExecutable)
  return [bool](Get-CimInstance Win32_Process -Filter "Name = 'AnxOS Control Center.exe'" -ErrorAction SilentlyContinue |
    Where-Object {
      $_.ExecutablePath -and
      [IO.Path]::GetFullPath($_.ExecutablePath) -eq $normalizedExecutable -and
      $_.CommandLine -match '(?i)(?:^|\s)--agent(?:\s|$)'
    } | Select-Object -First 1)
}

# The Helper's config folder for the signed-in user. An administrator prompt can
# be answered with another account, so a given user's profile is looked up.
function Get-AgentConfigDirectory {
  param([string]$ForUser)
  if ($ForUser) {
    try {
      $sid = ([Security.Principal.NTAccount]::new($ForUser.TrimStart("\"))).Translate([Security.Principal.SecurityIdentifier]).Value
      if ($sid -ne [Security.Principal.WindowsIdentity]::GetCurrent().User.Value) {
        $userProfile = (Get-ItemProperty -LiteralPath "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList\$sid" -ErrorAction Stop).ProfileImagePath
        return Join-Path $userProfile "AppData\Roaming\AnxHub\config"
      }
    } catch {}
  }
  return Join-Path $env:APPDATA "AnxHub\config"
}

# Asks the running Helper to save and stop its servers and then exit, the same
# way the app does (src/shared/agentStopRequest.js). Windows has no signal for
# that: ending the task or the process ends the servers at once, unsaved.
# Returns "none" (no Helper that can be asked is running), "failed" (asked, but
# it did not stop) or "graceful servers=<n> failed=<n>".
function Request-AgentStop {
  param(
    [string]$ConfigDirectory,
    [string]$ExpectedExecutable,
    [int]$AcknowledgeSeconds = 10,
    [int]$StopSeconds = 90
  )
  $recordPath = Join-Path $ConfigDirectory "agent-process.json"
  $requestPath = Join-Path $ConfigDirectory "agent-stop-request.json"
  try {
    $record = Get-Content -LiteralPath $recordPath -Raw -Encoding UTF8 -ErrorAction Stop | ConvertFrom-Json
    $agentPid = [int]$record.pid
    if ($agentPid -le 0 -or $record.stopped -eq $true) { return "none" }
    if ([IO.Path]::GetFullPath([string]$record.executable) -ne [IO.Path]::GetFullPath($ExpectedExecutable)) { return "none" }
    if ($null -eq (Get-Process -Id $agentPid -ErrorAction SilentlyContinue)) { return "none" }
    $temporary = "$requestPath.$PID.tmp"
    [IO.File]::WriteAllText($temporary, (@{ pid = $agentPid; requestedAt = [DateTime]::UtcNow.ToString("o") } | ConvertTo-Json -Compress))
    Move-Item -LiteralPath $temporary -Destination $requestPath -Force
  } catch { return "none" }
  $deadline = (Get-Date).AddSeconds($AcknowledgeSeconds)
  while ((Test-Path -LiteralPath $requestPath) -and $null -ne (Get-Process -Id $agentPid -ErrorAction SilentlyContinue)) {
    if ((Get-Date) -ge $deadline) {
      Remove-Item -LiteralPath $requestPath -Force -ErrorAction SilentlyContinue
      return "failed"
    }
    Start-Sleep -Milliseconds 250
  }
  $deadline = (Get-Date).AddSeconds($StopSeconds)
  while ($null -ne (Get-Process -Id $agentPid -ErrorAction SilentlyContinue)) {
    if ((Get-Date) -ge $deadline) { return "failed" }
    Start-Sleep -Milliseconds 250
  }
  Remove-Item -LiteralPath $requestPath -Force -ErrorAction SilentlyContinue
  try {
    $outcome = Get-Content -LiteralPath $recordPath -Raw -Encoding UTF8 -ErrorAction Stop | ConvertFrom-Json
    if ($outcome.stopped -eq $true -and [int]$outcome.pid -eq $agentPid) {
      return "graceful servers=$([int]$outcome.servers) failed=$([int]$outcome.failed)"
    }
  } catch {}
  return "graceful servers=0 failed=0"
}

# Starts this script again as administrator. Start-Process hides the reason a
# declined prompt gives (Windows PowerShell rethrows it without the error code),
# so the process is started directly and 1223 (cancelled) is read from Windows.
function Start-ElevatedScript {
  param([string]$ArgumentLine)
  $startInfo = [Diagnostics.ProcessStartInfo]::new("powershell.exe", $ArgumentLine)
  $startInfo.UseShellExecute = $true
  $startInfo.Verb = "runas"
  return [Diagnostics.Process]::Start($startInfo)
}

# $ElevationResultPath is set in the elevated copy, which its caller already asked for.
if ($Mode -eq "Stop" -and -not $ElevationResultPath) {
  # The Helper stops itself when asked, so a normal update needs no
  # administrator prompt to stop it. Neither does a Helper that isn't running.
  $stopResult = Request-AgentStop -ConfigDirectory (Get-AgentConfigDirectory -ForUser $UserId) -ExpectedExecutable $ExecutablePath
  Write-Output "anx-helper-stop: $stopResult"
  $runningTasks = @(@($taskName) + $legacyTaskNames | Where-Object { [string](Get-ScheduledTask -TaskName $_ -ErrorAction SilentlyContinue).State -eq "Running" })
  if ($runningTasks.Count -eq 0) {
    Stop-OwnedAgentProcess -ExpectedExecutable $ExecutablePath
    exit 0
  }
}

if (-not (Test-IsAdministrator)) {
  if (-not $ElevationResultPath) {
    $ElevationResultPath = Join-Path $env:TEMP ("anxos-agent-task-" + [Guid]::NewGuid().ToString("N") + ".exit")
  }
  $argumentLine = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -ExecutablePath `"$ExecutablePath`" -Mode $Mode -ElevationResultPath `"$ElevationResultPath`""
  if ($UserId) { $argumentLine += " -UserId `"$UserId`"" }
  $elevated = $null
  try {
    $elevated = Start-ElevatedScript -ArgumentLine $argumentLine
  } catch {
    $baseError = $_.Exception.GetBaseException()
    if ($baseError -and $baseError.NativeErrorCode -eq 1223) { exit 1223 }
    exit 1
  }
  if ($null -eq $elevated) { exit 1223 }
  while ($null -ne (Get-Process -Id $elevated.Id -ErrorAction SilentlyContinue)) {
    Start-Sleep -Milliseconds 250
  }
  $childExitCode = $null
  try {
    if (Test-Path -LiteralPath $ElevationResultPath -PathType Leaf) {
      $rawResult = [string](Get-Content -LiteralPath $ElevationResultPath -Raw -ErrorAction Stop)
      $parsedResult = 0
      if ([int]::TryParse($rawResult.Trim(), [ref]$parsedResult)) { $childExitCode = $parsedResult }
    }
  } catch {}
  Remove-Item -LiteralPath $ElevationResultPath -Force -ErrorAction SilentlyContinue
  if ($null -eq $childExitCode) {
    try {
      $reportedExitCode = $elevated.ExitCode
      if ($null -ne $reportedExitCode -and $reportedExitCode -ne 0) { $childExitCode = [int]$reportedExitCode }
    } catch {}
    if ($null -eq $childExitCode) { $childExitCode = 1 }
  }
  exit $childExitCode
}

# Approved: let a running Helper save and stop its servers before it is replaced
# or removed. (-Mode Stop already asked, above.)
if ($Mode -ne "Stop") {
  Write-Output "anx-helper-stop: $(Request-AgentStop -ConfigDirectory (Get-AgentConfigDirectory -ForUser $UserId) -ExpectedExecutable $ExecutablePath)"
}
$existing = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
if ($existing) {
  Stop-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
}
$legacyTaskNames | ForEach-Object { Stop-ScheduledTask -TaskName $_ -ErrorAction SilentlyContinue }
Stop-OwnedAgentProcess -ExpectedExecutable $ExecutablePath

# An update stops the Helper so its files can be replaced, but keeps the
# task registered: the new install starts it again, and a declined prompt or
# /NOHELPER during the update must not remove a Helper that worked before.
if ($Mode -eq "Stop") {
  Write-ElevationResult -ExitCode 0
  exit 0
}

if ($Mode -eq "Uninstall") {
  if ($existing) { Unregister-ScheduledTask -TaskName $taskName -Confirm:$false }
  $legacyTaskNames | ForEach-Object { Unregister-ScheduledTask -TaskName $_ -Confirm:$false -ErrorAction SilentlyContinue }
  Write-ElevationResult -ExitCode 0
  exit 0
}

if (-not (Test-Path -LiteralPath $ExecutablePath -PathType Leaf)) {
  Write-ElevationResult -ExitCode 20
  exit 20
}
if ($UserId -and $UserId.StartsWith("\")) { $UserId = $UserId.TrimStart("\") }
if (-not $UserId) { $UserId = [Security.Principal.WindowsIdentity]::GetCurrent().Name }
$legacyTaskNames | ForEach-Object { Unregister-ScheduledTask -TaskName $_ -Confirm:$false -ErrorAction SilentlyContinue }
$workingDirectory = Split-Path -Parent $ExecutablePath
$action = New-ScheduledTaskAction -Execute $ExecutablePath -Argument "--agent" -WorkingDirectory $workingDirectory
$principal = New-ScheduledTaskPrincipal -UserId $UserId -LogonType Interactive -RunLevel Highest
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $UserId
# No execution time limit: the default PT72H ends the Agent after 3 days.
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName $taskName -Action $action -Principal $principal -Trigger $trigger -Settings $settings -Force | Out-Null
Start-ScheduledTask -TaskName $taskName

$healthDeadline = (Get-Date).AddSeconds($healthDeadlineSeconds)
$healthy = $false
while ((Get-Date) -lt $healthDeadline) {
  try {
    $response = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:47131/api/v1/health" -TimeoutSec $healthRequestTimeoutSeconds
    if ($response.StatusCode -eq 200 -and (Test-OwnedAgentProcess -ExpectedExecutable $ExecutablePath)) { $healthy = $true; break }
  } catch {}
  Start-Sleep -Milliseconds $healthPollIntervalMs
}
if (-not $healthy) {
  Write-ElevationResult -ExitCode 24
  exit 24
}
Write-ElevationResult -ExitCode 0
exit 0
