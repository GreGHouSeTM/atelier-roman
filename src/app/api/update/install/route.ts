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


type CompareFile = { filename: string; status?: string; previous_filename?: string; };
type CompareResponse = { files?: CompareFile[]; too_large?: boolean; };

async function downloadFullArchive(sha: string, token: string, stage: string): Promise<number> {
  const archiveUrl = "https://api.github.com/repos/" + UPDATE_REPOSITORY + "/zipball/" + sha;
  const archiveResponse = await fetch(archiveUrl, {
    headers: githubHeaders(token),
    cache: "no-store",
    signal: AbortSignal.timeout(90_000),
  });
  if (!archiveResponse.ok) throw new Error("UPDATE_DOWNLOAD_FAILED_" + archiveResponse.status);
  const archiveBuffer = Buffer.from(await archiveResponse.arrayBuffer());
  if (archiveBuffer.byteLength < 100 || archiveBuffer.byteLength > 100 * 1024 * 1024) {
    throw new Error("UPDATE_ARCHIVE_SIZE_INVALID");
  }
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
  return writtenFiles;
}

async function downloadDelta(baseSha: string, latestSha: string, token: string, stage: string): Promise<{ files: number; deleted: string[]; fallback: boolean; reason?: string }> {
  const compareUrl = "https://api.github.com/repos/" + UPDATE_REPOSITORY + "/compare/" + baseSha + "..." + latestSha;
  const compareResponse = await fetch(compareUrl, {
    headers: githubHeaders(token),
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  if (!compareResponse.ok) return { files: 0, deleted: [], fallback: true, reason: "COMPARE_HTTP_" + compareResponse.status };
  const comparison = await compareResponse.json() as CompareResponse;
  if (comparison.too_large || !Array.isArray(comparison.files) || comparison.files.length > 40) {
    return { files: 0, deleted: [], fallback: true, reason: "DIFF_TOO_LARGE" };
  }
  const changed = comparison.files;
  if (changed.some((file) => ["package.json", "package-lock.json", "npm-shrinkwrap.json"].includes(file.filename)
    || ["package.json", "package-lock.json", "npm-shrinkwrap.json"].includes(file.previous_filename || ""))) {
    return { files: 0, deleted: [], fallback: true, reason: "DEPENDENCIES_CHANGED" };
  }

  const deleted: string[] = [];
  const toDownload: string[] = [];
  for (const file of changed) {
    if (!safeArchivePath(file.filename)) return { files: 0, deleted: [], fallback: true, reason: "UNSAFE_DIFF_PATH" };
    if (file.status === "removed") deleted.push(file.filename);
    else {
      toDownload.push(file.filename);
      if (file.status === "renamed" && file.previous_filename) deleted.push(file.previous_filename);
    }
  }
  // Always stage package.json so the installer can update the displayed app version.
  if (!toDownload.includes("package.json")) toDownload.push("package.json");

  let written = 0;
  for (let offset = 0; offset < toDownload.length; offset += 4) {
    const batch = toDownload.slice(offset, offset + 4);
    const results = await Promise.all(batch.map(async (relative) => {
      const encodedPath = relative.split("/").map(encodeURIComponent).join("/");
      const url = "https://api.github.com/repos/" + UPDATE_REPOSITORY + "/contents/" + encodedPath + "?ref=" + latestSha;
      const response = await fetch(url, {
        headers: githubHeaders(token),
        cache: "no-store",
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) throw new Error("DELTA_FILE_HTTP_" + response.status);
      const item = await response.json() as { content?: string; encoding?: string; size?: number; type?: string };
      if (item.type !== "file" || item.encoding !== "base64" || typeof item.content !== "string" || (item.size || 0) > 900_000) {
        throw new Error("DELTA_FILE_NOT_TEXT_OR_TOO_LARGE");
      }
      const data = Buffer.from(item.content.replace(/\n/g, ""), "base64");
      const target = path.resolve(stage, relative);
      if (!target.startsWith(stage + path.sep)) throw new Error("UPDATE_ARCHIVE_PATH_INVALID");
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, data);
      return 1;
    }));
    written += results.reduce((sum, value) => sum + value, 0);
  }
  return { files: written, deleted, fallback: false };
}

function makeInstallScript(root: string, stage: string, tempDirectory: string, latestSha: string, deletedPaths: string[], fullArchive: boolean): string {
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
    "$deletedPaths = ConvertFrom-Json " + psQuote(JSON.stringify(deletedPaths)) ,
    "$fullArchive = " + (fullArchive ? "$true" : "$false"),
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
    "  Write-UpdateLog 'Applying application file changes...'",
    "  if ($fullArchive) {",
    "    Get-ChildItem -LiteralPath $root -Force | Where-Object { $preserve -notcontains $_.Name } | ForEach-Object { Remove-UpdatePath $_.FullName }",
    "  } else {",
    "    foreach ($relative in $deletedPaths) { $target = [IO.Path]::GetFullPath((Join-Path $root ([string]$relative))); if (-not $target.StartsWith([IO.Path]::GetFullPath($root) + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw ('UNSAFE_DELETE_PATH: ' + $relative) }; if (Test-Path -LiteralPath $target) { Remove-UpdatePath $target } }",
    "    foreach ($entry in (Get-ChildItem -LiteralPath $stage -Force -Recurse -File)) { $relative = $entry.FullName.Substring($stage.Length).TrimStart([IO.Path]::DirectorySeparatorChar); $target = Join-Path $root $relative; if (Test-Path -LiteralPath $target) { Remove-UpdatePath $target } }",
    "  }",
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

    tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "atelier-roman-update-"));
    const stage = path.join(tempDirectory, "stage");
    await fs.mkdir(stage, { recursive: true });

    let writtenFiles = 0;
    let deletedPaths: string[] = [];
    let fullArchive = !config.installedSha;
    let updateMode = "delta";
    let fallbackReason = fullArchive ? "NO_BASE_COMMIT" : "";
    if (!fullArchive) {
      try {
        const delta = await downloadDelta(config.installedSha as string, status.latestSha, config.token, stage);
        if (delta.fallback) {
          fullArchive = true;
          fallbackReason = delta.reason || "DELTA_UNAVAILABLE";
        } else {
          writtenFiles = delta.files;
          deletedPaths = delta.deleted;
        }
      } catch (error) {
        fullArchive = true;
        fallbackReason = error instanceof Error ? error.message : "DELTA_DOWNLOAD_FAILED";
      }
    }
    if (fullArchive) {
      await fs.rm(stage, { recursive: true, force: true });
      await fs.mkdir(stage, { recursive: true });
      writtenFiles = await downloadFullArchive(status.latestSha, config.token, stage);
      updateMode = "full";
    }
    if (!await fs.stat(path.join(stage, "package.json")).catch(() => null)) {
      throw new Error("UPDATE_PACKAGE_METADATA_MISSING");
    }

    const root = process.cwd();
    const logDirectory = path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "AtelierRoman", "Logs");
    const logPath = path.join(logDirectory, "update-latest.log");
    await fs.mkdir(logDirectory, { recursive: true });
    await fs.writeFile(logPath, "Atelier Roman update request: " + new Date().toISOString() + "\r\nTarget commit: " + status.latestSha + "\r\n", "utf8");
    const scriptPath = path.join(tempDirectory, "apply-update.ps1");
    const bootstrapLog = path.join(logDirectory, "bootstrap-latest.log");
    const powershellOutputLog = path.join(logDirectory, "powershell-output-latest.log");
    const powershellErrorLog = path.join(logDirectory, "powershell-error-latest.log");
    await fs.writeFile(scriptPath, makeInstallScript(root, stage, tempDirectory, status.latestSha, deletedPaths, fullArchive), "utf8");
    await fs.writeFile(powershellOutputLog, "PowerShell installer output\r\n", "utf8");
    await fs.writeFile(powershellErrorLog, "PowerShell installer errors\r\n", "utf8");
    await fs.writeFile(bootstrapLog, "Windows update bootstrap created: " + new Date().toISOString() + "\r\n", "utf8");

    const powershellPath = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    await fs.appendFile(bootstrapLog, "Launching Windows PowerShell directly: " + new Date().toISOString() + "\\r\\n", "utf8");
    const outputHandle = await fs.open(powershellOutputLog, "a");
    const errorHandle = await fs.open(powershellErrorLog, "a");
    try {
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
        stdio: ["ignore", outputHandle.fd, errorHandle.fd],
        windowsHide: true,
      });

      await new Promise<void>((resolve, reject) => {
        child.once("spawn", () => resolve());
        child.once("error", (error: Error) => reject(error));
      });
      child.unref();
    } finally {
      await Promise.all([outputHandle.close(), errorHandle.close()]);
    }

    return NextResponse.json({
      started: true,
      message: "UPDATE_INSTALL_STARTED",
      latestVersion: status.latestVersion,
      latestSha: status.latestSha,
      filesPrepared: writtenFiles,
      updateMode,
      fallbackReason,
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
