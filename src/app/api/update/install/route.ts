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
  const logPath = path.join(tempDirectory, "atelier-update.log");
  const configPath = path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "AtelierRoman", "update-config.json");
  return [
    "$ErrorActionPreference = 'Stop'",
    "$root = " + psQuote(root),
    "$stage = " + psQuote(stage),
    "$tempDirectory = " + psQuote(tempDirectory),
    "$log = " + psQuote(logPath),
    "$configPath = " + psQuote(configPath),
    "$latestSha = " + psQuote(latestSha),
    "'Atelier Roman update started: ' + (Get-Date) | Set-Content -LiteralPath $log",
    "Start-Sleep -Seconds 3",
    "$oldLockHash = ''",
    "$oldLock = Join-Path $root 'package-lock.json'",
    "if (Test-Path -LiteralPath $oldLock) { $oldLockHash = (Get-FileHash -LiteralPath $oldLock -Algorithm SHA256).Hash }",
    "$owners = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique",
    "foreach ($owner in $owners) { if ($owner -and $owner -ne $PID) { & taskkill.exe /PID $owner /T /F 2>&1 | Out-File -Append -FilePath $log } }",
    "for ($i = 0; $i -lt 40; $i++) {",
    "  $stillListening = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue",
    "  if (-not $stillListening) { break }",
    "  Start-Sleep -Milliseconds 500",
    "}",
    "$preserve = @('.env.local', 'node_modules', '.git')",
    "Get-ChildItem -LiteralPath $root -Force | Where-Object { $preserve -notcontains $_.Name } | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Recurse -Force }",
    "Copy-Item -Path (Join-Path $stage '*') -Destination $root -Recurse -Force",
    "$newLock = Join-Path $root 'package-lock.json'",
    "$newLockHash = ''",
    "if (Test-Path -LiteralPath $newLock) { $newLockHash = (Get-FileHash -LiteralPath $newLock -Algorithm SHA256).Hash }",
    "if (-not (Test-Path -LiteralPath (Join-Path $root 'node_modules')) -or $oldLockHash -ne $newLockHash) {",
    "  'Installing updated dependencies...' | Out-File -Append -FilePath $log",
    "  Push-Location $root",
    "  & npm install --no-audit --no-fund 2>&1 | Out-File -Append -FilePath $log",
    "  $npmExit = $LASTEXITCODE",
    "  Pop-Location",
    "  if ($npmExit -ne 0) { 'Dependency installation failed. Review this log.' | Out-File -Append -FilePath $log; Start-Process notepad.exe -ArgumentList $log; exit 1 }",
    "}",
    "if (Test-Path -LiteralPath $configPath) {",
    "  $config = Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json",
    "  $config | Add-Member -NotePropertyName installedSha -NotePropertyValue $latestSha -Force",
    "  $config | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $configPath -Encoding UTF8",
    "}",
    "'Update files installed. Restarting Atelier Roman...' | Out-File -Append -FilePath $log",
    "$launcher = Join-Path $root 'START-ATELIER.vbs'",
    "if (Test-Path -LiteralPath $launcher) { Start-Process -FilePath 'wscript.exe' -ArgumentList @($launcher) } else { Start-Process -FilePath 'cmd.exe' -ArgumentList @('/c', 'START-WINDOWS.bat') -WorkingDirectory $root }",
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
    for (const entry of entries) {
      if (!entry.name.startsWith(rootPrefix)) continue;
      const relative = entry.name.slice(rootPrefix.length).replace(/\\/g, "/");
      if (!relative || !safeArchivePath(relative)) continue;
      const target = path.resolve(stage, relative);
      if (!target.startsWith(stage + path.sep)) throw new Error("UPDATE_ARCHIVE_PATH_INVALID");
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, await entry.async("nodebuffer"));
      writtenFiles += 1;
    }
    if (writtenFiles < 10) throw new Error("UPDATE_ARCHIVE_CONTENT_INVALID");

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
