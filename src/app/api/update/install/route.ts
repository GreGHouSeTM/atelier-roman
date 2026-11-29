import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import JSZip from "jszip";
import { NextResponse } from "next/server";
import {
  assertLocalRequest,
  getUpdateStatus,
  githubHeaders,
  readUpdateConfig,
  UPDATE_REPOSITORY,
} from "@/lib/updater";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

function psQuote(value: string): string {
  return "'" + value.replace(/'/g, "''") + "'";
}

function safeArchivePath(value: string): boolean {
  const normalized = value.replace(/\\/g, "/");
  return !normalized.startsWith("/")
    && !normalized.split("/").some((part) => part === ".." || part === ".git" || part === "node_modules" || part === ".next")
    && !normalized.split("/").some((part) => part.toLowerCase() === ".env.local");
}

function makeInstallScript(root: string, stage: string, tempDirectory: string, latestSha: string): string {
  const configPath = path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "AtelierRoman", "update-config.json");
  const logDirectory = path.join(path.dirname(configPath), "Logs");
  const logPath = path.join(logDirectory, "update-latest.log");
  const backup = path.join(tempDirectory, "backup");
  return [
    "$ErrorActionPreference = 'Stop'",
    "$root = " + psQuote(root),
    "$stage = " + psQuote(stage),
    "$tempDirectory = " + psQuote(tempDirectory),
    "$backup = " + psQuote(backup),
    "$log = " + psQuote(logPath),
    "$configPath = " + psQuote(configPath),
    "$logDirectory = " + psQuote(logDirectory),
    "$latestSha = " + psQuote(latestSha),
    "$preserve = @('.env.local', 'node_modules', '.git')",
    "function Remove-UpdatePath([string]$target) {",
    "  if ([IO.Directory]::Exists($target)) {",
    "    $quotedTarget = [char]34 + $target + [char]34",
    "    & $env:ComSpec /d /c ('rd /s /q ' + $quotedTarget) 2>&1 | Out-File -Append -FilePath $log -Encoding UTF8",
    "  } elseif ([IO.File]::Exists($target)) { [IO.File]::Delete($target) }",
    "  if (Test-Path -LiteralPath $target) { throw ('PATH_REMOVE_FAILED: ' + $target) }",
    "}",
    "$backupReady = $false",
    "$replacementStarted = $false",
    "function Write-UpdateLog([string]$message) { $message | Out-File -Append -FilePath $log -Encoding UTF8 }",
    "function Stop-AtelierServer {",
    "  $owners = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique",
    "  foreach ($owner in $owners) { if ($owner -and [int]$owner -ne $PID) { & taskkill.exe /PID $owner /T /F 2>&1 | Out-File -Append -FilePath $log -Encoding UTF8 } }",
    "  for ($i = 0; $i -lt 40; $i++) {",
    "    if (-not (Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue)) { return }",
    "    Start-Sleep -Milliseconds 500",
    "  }",
    "  if (Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue) { throw 'APPLICATION_SERVER_COULD_NOT_STOP' }",
    "}",
    "function Start-AtelierServer {",
    "  $launcher = Join-Path $root 'START-WINDOWS.bat'",
    "  $startupLog = Join-Path $logDirectory 'startup-latest.log'",
    "  $startupErrorLog = Join-Path $logDirectory 'startup-error-latest.log'",
    "  if (-not (Test-Path -LiteralPath $launcher)) { throw 'START_WINDOWS_BAT_NOT_FOUND' }",
    "  Remove-Item -LiteralPath $startupLog, $startupErrorLog -Force -ErrorAction SilentlyContinue",
    "  # Unattended start: the launcher must neither wait for a key press nor open a new browser tab.",
    "  $env:ATELIER_UNATTENDED = '1'",
    "  $process = Start-Process -FilePath $env:ComSpec -ArgumentList '/d /c START-WINDOWS.bat' -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput $startupLog -RedirectStandardError $startupErrorLog -PassThru",
    "  Write-UpdateLog ('Launcher process started with PID ' + $process.Id)",
    "}",
    "New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null",
    "'Atelier Roman update started: ' + (Get-Date) | Set-Content -LiteralPath $log -Encoding UTF8",
    "Write-UpdateLog ('Application folder: ' + $root)",
    "Write-UpdateLog ('Target commit: ' + $latestSha)",
    "try {",
    "  Start-Sleep -Seconds 3",
    "  Write-UpdateLog 'Stopping the previous server...'",
    "  Stop-AtelierServer",
    "  Write-UpdateLog 'Previous server stopped. Creating a rollback copy...'",
    "  New-Item -ItemType Directory -Path $backup -Force | Out-Null",
    "  Get-ChildItem -LiteralPath $root -Force | Where-Object { $preserve -notcontains $_.Name -and $_.Name -notlike '.next*' } | ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination $backup -Recurse -Force }",
    "  if (-not (Test-Path -LiteralPath (Join-Path $backup 'package.json'))) { throw 'UPDATE_BACKUP_FAILED' }",
    "  $backupReady = $true",
    "  $oldPackage = Get-Content -LiteralPath (Join-Path $backup 'package.json') -Raw | ConvertFrom-Json",
    "  $newPackage = Get-Content -LiteralPath (Join-Path $stage 'package.json') -Raw | ConvertFrom-Json",
    "  $oldDependencySpec = ConvertTo-Json -InputObject @($oldPackage.dependencies, $oldPackage.devDependencies, $oldPackage.engines) -Depth 20 -Compress",
    "  $newDependencySpec = ConvertTo-Json -InputObject @($newPackage.dependencies, $newPackage.devDependencies, $newPackage.engines) -Depth 20 -Compress",
    "  $oldPackageHash = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($oldDependencySpec))",
    "  $newPackageHash = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($newDependencySpec))",
    "  $replacementStarted = $true",
    "  Write-UpdateLog 'Replacing application files...'",
    "  Get-ChildItem -LiteralPath $root -Force | Where-Object { $preserve -notcontains $_.Name } | ForEach-Object { Remove-UpdatePath $_.FullName }",
    "  Get-ChildItem -LiteralPath $stage -Force | ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination $root -Recurse -Force }",
    "  # Windows scripts need CRLF line endings (labels and goto break with LF only), whatever the archive contained.",
    "  Get-ChildItem -LiteralPath $root -File | Where-Object { $_.Extension -eq '.bat' -or $_.Extension -eq '.vbs' } | ForEach-Object { $text = [IO.File]::ReadAllText($_.FullName); [IO.File]::WriteAllText($_.FullName, ($text -replace '\\r?\\n', \"`r`n\")) }",
    "  $nextPackagePath = Join-Path $root 'node_modules\\next\\package.json'",
    "  $reactPackagePath = Join-Path $root 'node_modules\\react\\package.json'",
    "  if (-not (Test-Path -LiteralPath $nextPackagePath) -or -not (Test-Path -LiteralPath $reactPackagePath) -or $oldPackageHash -ne $newPackageHash) {",
    "    Write-UpdateLog 'Installing updated dependencies with npm...'",
    "    Push-Location $root",
    "    & npm.cmd install --no-audit --no-fund --prefer-offline 2>&1 | Out-File -Append -FilePath $log -Encoding UTF8",
    "    $npmExit = $LASTEXITCODE",
    "    Pop-Location",
    "    if ($npmExit -ne 0) { throw ('DEPENDENCY_INSTALL_FAILED: npm exit code ' + $npmExit) }",
    "    if (-not (Test-Path -LiteralPath $nextPackagePath)) { throw 'NEXT_PACKAGE_STILL_MISSING_AFTER_NPM_INSTALL' }",
    "    if (-not (Test-Path -LiteralPath $reactPackagePath)) { throw 'REACT_PACKAGE_STILL_MISSING_AFTER_NPM_INSTALL' }",
    "  }",
    "  Write-UpdateLog 'Files installed. Starting START-WINDOWS.bat...'",
    "  Start-AtelierServer",
    "  Write-UpdateLog 'Checking that the new application answers HTTP requests...'",
    "  $ready = $false",
    "  for ($i = 0; $i -lt 300; $i++) {",
    "    try {",
    "      $response = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:3000/' -TimeoutSec 5",
    "      if ($response.StatusCode -eq 200) { $ready = $true; break }",
    "    } catch { }",
    "    Start-Sleep -Seconds 2",
    "  }",
    "  $startupLog = Join-Path $logDirectory 'startup-latest.log'",
    "  $startupErrorLog = Join-Path $logDirectory 'startup-error-latest.log'",
    "  if (Test-Path -LiteralPath $startupLog) { Write-UpdateLog '--- STARTUP OUTPUT ---'; Get-Content -LiteralPath $startupLog | Out-File -Append -FilePath $log -Encoding UTF8 }",
    "  if (Test-Path -LiteralPath $startupErrorLog) { Write-UpdateLog '--- STARTUP ERRORS ---'; Get-Content -LiteralPath $startupErrorLog | Out-File -Append -FilePath $log -Encoding UTF8 }",
    "  if (-not $ready) { throw 'APPLICATION_RESTART_FAILED: HTTP request to port 3000 did not return 200 within 10 minutes (dependencies + production build)' }",
    "  Write-UpdateLog 'New server is responding on port 3000.'",
    "  if (Test-Path -LiteralPath $configPath) {",
    "    $configText = Get-Content -LiteralPath $configPath -Raw",
    "    $config = $configText | ConvertFrom-Json",
    "    $config | Add-Member -NotePropertyName installedSha -NotePropertyValue $latestSha -Force",
    "    $config | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $configPath -Encoding UTF8",
    "  }",
    "  Write-UpdateLog ('Update completed successfully: ' + (Get-Date))",
    "} catch {",
    "  Write-UpdateLog ('UPDATE FAILED: ' + $_.Exception.Message)",
    "  Write-UpdateLog ('PowerShell details: ' + ($_ | Out-String))",
    "  if ($replacementStarted -and $backupReady) {",
    "    try {",
    "      Write-UpdateLog 'Rolling back to the previous application files...'",
    "      Stop-AtelierServer",
    "      Get-ChildItem -LiteralPath $root -Force | Where-Object { $preserve -notcontains $_.Name } | ForEach-Object { try { Remove-UpdatePath $_.FullName } catch { Write-UpdateLog ('Rollback cleanup warning: ' + $_.Exception.Message) } }",
    "      Get-ChildItem -LiteralPath $backup -Force | ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination $root -Recurse -Force }",
    "      Push-Location $root",
    "      & npm.cmd install --no-audit --no-fund 2>&1 | Out-File -Append -FilePath $log -Encoding UTF8",
    "      Pop-Location",
    "      Write-UpdateLog 'Previous files restored. Restarting the previous version...'",
    "      Start-AtelierServer",
    "    } catch {",
    "      Write-UpdateLog ('ROLLBACK FAILED: ' + $_.Exception.Message)",
    "    }",
    "  } elseif (-not (Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue)) {",
    "    try { Write-UpdateLog 'Application files were not replaced. Trying to restart the existing version...'; Start-AtelierServer } catch { Write-UpdateLog ('RESTART FAILED: ' + $_.Exception.Message) }",
    "  }",
    "  Start-Process notepad.exe -ArgumentList ('\"' + $log + '\"')",
    "  exit 1",
    "}",
    "Start-Sleep -Seconds 2",
    "Remove-Item -LiteralPath $tempDirectory -Recurse -Force -ErrorAction SilentlyContinue",
  ].join("\r\n");
}
export async function POST(request: Request) {
  let tempDirectory = "";
  try {
    assertLocalRequest(request);
    if (process.platform !== "win32") {
      return NextResponse.json({ error: "WINDOWS_UPDATER_ONLY" }, { status: 501 });
    }

    const config = await readUpdateConfig();
    if (!config?.token) return NextResponse.json({ error: "GITHUB_TOKEN_REQUIRED" }, { status: 400 });

    const status = await getUpdateStatus();
    if (!status.updateAvailable || !status.latestSha) {
      return NextResponse.json({ error: "UPDATE_NOT_AVAILABLE", ...status }, { status: 409 });
    }

    const archiveUrl = "https://api.github.com/repos/" + UPDATE_REPOSITORY + "/zipball/" + status.latestSha;
    const archiveResponse = await fetch(archiveUrl, {
      headers: githubHeaders(config.token),
      cache: "no-store",
      signal: AbortSignal.timeout(90_000),
    });
    if (!archiveResponse.ok) {
      return NextResponse.json({ error: "UPDATE_DOWNLOAD_FAILED_" + archiveResponse.status }, { status: 502 });
    }
    const archiveBuffer = Buffer.from(await archiveResponse.arrayBuffer());
    if (archiveBuffer.byteLength < 100 || archiveBuffer.byteLength > 100 * 1024 * 1024) {
      return NextResponse.json({ error: "UPDATE_ARCHIVE_SIZE_INVALID" }, { status: 502 });
    }

    tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "atelier-roman-update-"));
    const stage = path.join(tempDirectory, "stage");
    await fs.mkdir(stage, { recursive: true });

    const zip = await JSZip.loadAsync(archiveBuffer);
    const entries = Object.values(zip.files).filter((entry) => !entry.dir);
    if (!entries.length || entries.length > 5000) throw new Error("UPDATE_ARCHIVE_CONTENT_INVALID");

    const rootPrefix = entries[0].name.split("/")[0] + "/";
    let writtenFiles = 0;
    let uncompressedBytes = 0;
    for (const entry of entries) {
      if (!entry.name.startsWith(rootPrefix)) continue;
      const relative = entry.name.slice(rootPrefix.length).replace(/\\/g, "/");
      if (!relative || !safeArchivePath(relative)) continue;
      const target = path.resolve(stage, relative);
      if (!target.startsWith(stage + path.sep)) throw new Error("UPDATE_ARCHIVE_PATH_INVALID");
      const fileBuffer = await entry.async("nodebuffer");
      uncompressedBytes += fileBuffer.byteLength;
      if (uncompressedBytes > 250 * 1024 * 1024) throw new Error("UPDATE_ARCHIVE_TOO_LARGE");
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, fileBuffer);
      writtenFiles += 1;
    }
    if (writtenFiles < 10 || !await fs.stat(path.join(stage, "package.json")).catch(() => null)) {
      throw new Error("UPDATE_ARCHIVE_CONTENT_INVALID");
    }

    const root = process.cwd();
    const logDirectory = path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "AtelierRoman", "Logs");
    const logPath = path.join(logDirectory, "update-latest.log");
    await fs.mkdir(logDirectory, { recursive: true });
    await fs.writeFile(logPath, "Atelier Roman update request: " + new Date().toISOString() + "\r\nTarget commit: " + status.latestSha + "\r\n", "utf8");
    const scriptPath = path.join(tempDirectory, "apply-update.ps1");
    const bootstrapPath = path.join(tempDirectory, "run-update.cmd");
    const bootstrapLog = path.join(logDirectory, "bootstrap-latest.log");
    const powershellOutputLog = path.join(logDirectory, "powershell-output-latest.log");
    const powershellErrorLog = path.join(logDirectory, "powershell-error-latest.log");
    await fs.writeFile(scriptPath, makeInstallScript(root, stage, tempDirectory, status.latestSha), "utf8");
    await fs.writeFile(powershellOutputLog, "PowerShell installer output\r\n", "utf8");
    await fs.writeFile(powershellErrorLog, "PowerShell installer errors\r\n", "utf8");
    await fs.writeFile(bootstrapLog, "Windows update bootstrap created: " + new Date().toISOString() + "\r\n", "utf8");

    const batchQuote = (value: string) => '"' + value.replace(/"/g, '""') + '"';
    const bootstrapScript = [
      "@echo off",
      "setlocal",
      "echo Bootstrap entered at %DATE% %TIME%>> " + batchQuote(bootstrapLog),
      'set "PS_EXE=%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"',
      'if not exist "%PS_EXE%" (echo WINDOWS_POWERSHELL_NOT_FOUND>> ' + batchQuote(powershellErrorLog) + ' & exit /b 9009)',
      "echo Launching Windows PowerShell...>> " + batchQuote(bootstrapLog),
      batchQuote("%PS_EXE%") + " -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File " + batchQuote(scriptPath)
        + " 1>> " + batchQuote(powershellOutputLog) + " 2>> " + batchQuote(powershellErrorLog),
      'set "PS_EXIT=%ERRORLEVEL%"',
      "echo PowerShell exit code: %PS_EXIT%>> " + batchQuote(bootstrapLog),
      "echo Bootstrap finished at %DATE% %TIME%>> " + batchQuote(bootstrapLog),
      "exit /b %PS_EXIT%",
    ].join("\r\n");
    await fs.writeFile(bootstrapPath, bootstrapScript, "utf8");

    const powershellPath = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    await fs.appendFile(bootstrapLog, "Launching Windows PowerShell directly: " + new Date().toISOString() + "\\r\\n", "utf8");
    const child = spawn(powershellPath, [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      scriptPath,
    ], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });

    await new Promise<void>((resolve, reject) => {
      child.once("spawn", () => resolve());
      child.once("error", (error) => reject(error));
    });
    child.unref();

    return NextResponse.json({
      started: true,
      message: "UPDATE_INSTALL_STARTED",
      latestVersion: status.latestVersion,
      latestSha: status.latestSha,
      filesPrepared: writtenFiles,
      logPath,
      powershellErrorLog,
      bootstrapLog,
    });
  } catch (error) {
    if (tempDirectory) await fs.rm(tempDirectory, { recursive: true, force: true }).catch(() => undefined);
    const message = error instanceof Error ? error.message : "UPDATE_INSTALL_FAILED";
    const forbidden = message === "LOCAL_ONLY" || message === "CROSS_ORIGIN_BLOCKED";
    return NextResponse.json({ error: message }, { status: forbidden ? 403 : 500 });
  }
}
