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
    "New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null",
    "'Atelier Roman update started: ' + (Get-Date) | Set-Content -LiteralPath $log -Encoding UTF8",
    "('Root: ' + $root) | Out-File -Append -FilePath $log",
    "('Target commit: ' + $latestSha) | Out-File -Append -FilePath $log",
    "Start-Sleep -Seconds 3",
    "$owners = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique",
    "foreach ($owner in $owners) { if ($owner -and $owner -ne $PID) { & taskkill.exe /PID $owner /T /F 2>&1 | Out-File -Append -FilePath $log } }",
    "for ($i = 0; $i -lt 40; $i++) {",
    "  $stillListening = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue",
    "  if (-not $stillListening) { break }",
    "  Start-Sleep -Milliseconds 500",
    "}",
    "if (Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue) { throw 'APPLICATION_SERVER_COULD_NOT_STOP' }",
    "'Old server stopped. Creating a backup...' | Out-File -Append -FilePath $log",
    "New-Item -ItemType Directory -Path $backup -Force | Out-Null",
    "Get-ChildItem -LiteralPath $root -Force | Where-Object { $preserve -notcontains $_.Name -and $_.Name -ne '.next' } | ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination $backup -Recurse -Force }",
    "try {",
    "  $oldPackageHash = ''",
    "  $newPackageHash = ''",
    "  $oldPackage = Join-Path $backup 'package.json'",
    "  $newPackage = Join-Path $stage 'package.json'",
    "  if (Test-Path -LiteralPath $oldPackage) { $oldPackageHash = (Get-FileHash -LiteralPath $oldPackage -Algorithm SHA256).Hash }",
    "  if (Test-Path -LiteralPath $newPackage) { $newPackageHash = (Get-FileHash -LiteralPath $newPackage -Algorithm SHA256).Hash }",
    "  $oldLockHash = ''",
    "  $oldLock = Join-Path $backup 'package-lock.json'",
    "  if (Test-Path -LiteralPath $oldLock) { $oldLockHash = (Get-FileHash -LiteralPath $oldLock -Algorithm SHA256).Hash }",
    "  Get-ChildItem -LiteralPath $root -Force | Where-Object { $preserve -notcontains $_.Name } | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Recurse -Force }",
    "  Copy-Item -Path (Join-Path $stage '*') -Destination $root -Recurse -Force",
    "  $newLockHash = ''",
    "  $newLock = Join-Path $root 'package-lock.json'",
    "  if (Test-Path -LiteralPath $newLock) { $newLockHash = (Get-FileHash -LiteralPath $newLock -Algorithm SHA256).Hash }",
    "  if (-not (Test-Path -LiteralPath (Join-Path $root 'node_modules')) -or $oldPackageHash -ne $newPackageHash -or $oldLockHash -ne $newLockHash) {",
    "    'Installing updated dependencies...' | Out-File -Append -FilePath $log",
    "    Push-Location $root",
    "    & npm install --no-audit --no-fund 2>&1 | Out-File -Append -FilePath $log",
    "    $npmExit = $LASTEXITCODE",
    "    Pop-Location",
    "    if ($npmExit -ne 0) { throw 'DEPENDENCY_INSTALL_FAILED' }",
    "  }",
    "  'Update files installed. Starting the launcher...' | Out-File -Append -FilePath $log",
    "  $launcher = Join-Path $root 'START-ATELIER.vbs'",
    "  if (Test-Path -LiteralPath $launcher) { Start-Process -FilePath 'wscript.exe' -ArgumentList ('\"' + $launcher + '\"') } else { Start-Process -FilePath 'cmd.exe' -ArgumentList @('/c', 'START-WINDOWS.bat') -WorkingDirectory $root }",
    "  $ready = $false",
    "  for ($i = 0; $i -lt 60; $i++) {",
    "    if (Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue) { $ready = $true; break }",
    "    Start-Sleep -Milliseconds 500",
    "  }",
    "  if (-not $ready) { throw 'APPLICATION_RESTART_FAILED: port 3000 did not reopen within 60 seconds' }",
    "  'New server is responding on port 3000.' | Out-File -Append -FilePath $log",
    "  if (Test-Path -LiteralPath $configPath) {",
    "    $configText = Get-Content -LiteralPath $configPath -Raw",
    "    $config = $configText | ConvertFrom-Json",
    "    $config | Add-Member -NotePropertyName installedSha -NotePropertyValue $latestSha -Force",
    "    $config | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $configPath -Encoding UTF8",
    "  }",
    "  ('Update completed successfully: ' + (Get-Date)) | Out-File -Append -FilePath $log",
    "} catch {",
    "  ('Update failed: ' + $_.Exception.Message + '. Restoring the previous application...') | Out-File -Append -FilePath $log",
    "  ('PowerShell details: ' + ($_ | Out-String)) | Out-File -Append -FilePath $log",
    "  $owners = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique",
    "  foreach ($owner in $owners) { if ($owner -and $owner -ne $PID) { & taskkill.exe /PID $owner /T /F 2>&1 | Out-File -Append -FilePath $log } }",
    "  Start-Sleep -Seconds 2",
    "  Get-ChildItem -LiteralPath $root -Force | Where-Object { $preserve -notcontains $_.Name } | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction SilentlyContinue }",
    "  Get-ChildItem -LiteralPath $backup -Force | ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination $root -Recurse -Force }",
    "  Push-Location $root",
    "  & npm install --no-audit --no-fund 2>&1 | Out-File -Append -FilePath $log",
    "  Pop-Location",
    "  'Previous application restored. Restarting...' | Out-File -Append -FilePath $log",
    "  $launcher = Join-Path $root 'START-ATELIER.vbs'",
    "  if (Test-Path -LiteralPath $launcher) { Start-Process -FilePath 'wscript.exe' -ArgumentList ('\"' + $launcher + '\"') } else { Start-Process -FilePath 'cmd.exe' -ArgumentList @('/c', 'START-WINDOWS.bat') -WorkingDirectory $root }",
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
    const scriptPath = path.join(tempDirectory, "apply-update.ps1");
    await fs.writeFile(scriptPath, makeInstallScript(root, stage, tempDirectory, status.latestSha), "utf8");

    const child = spawn("powershell.exe", [
      "-NoProfile",
      "-ExecutionPolicy", "Bypass",
      "-WindowStyle", "Hidden",
      "-File", scriptPath,
    ], { detached: true, stdio: "ignore", windowsHide: true });

    await new Promise<void>((resolve, reject) => {
      child.once("spawn", () => resolve());
      child.once("error", (error) => reject(error));
    });
    child.unref();

    return NextResponse.json({
      started: true,
      message: "UPDATE_INSTALL_STARTED",
      latestVersion: status.latestVersion,
      filesPrepared: writtenFiles,
    });
  } catch (error) {
    if (tempDirectory) await fs.rm(tempDirectory, { recursive: true, force: true }).catch(() => undefined);
    const message = error instanceof Error ? error.message : "UPDATE_INSTALL_FAILED";
    const forbidden = message === "LOCAL_ONLY" || message === "CROSS_ORIGIN_BLOCKED";
    return NextResponse.json({ error: message }, { status: forbidden ? 403 : 500 });
  }
}
