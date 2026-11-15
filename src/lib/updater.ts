import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export const UPDATE_REPOSITORY = "GreGHouSeTM/atelier-roman";

export type UpdateConfig = {
  token: string;
  installedSha?: string;
};

export type UpdateStatus = {
  configured: boolean;
  localVersion: string;
  latestVersion?: string;
  latestSha?: string;
  installedSha?: string;
  latestCommitDate?: string;
  updateAvailable: boolean;
};

export function assertLocalRequest(request: Request): void {
  const host = request.headers.get("host") || "";
  const hostname = host.startsWith("[")
    ? host.slice(1, host.indexOf("]")).toLowerCase()
    : host.split(":")[0].toLowerCase();
  if (!["127.0.0.1", "localhost", "::1"].includes(hostname)) {
    throw new Error("LOCAL_ONLY");
  }

  const origin = request.headers.get("origin");
  if (origin) {
    try {
      const originHost = new URL(origin).hostname.toLowerCase();
      if (!["127.0.0.1", "localhost", "::1"].includes(originHost)) throw new Error("CROSS_ORIGIN_BLOCKED");
    } catch {
      throw new Error("CROSS_ORIGIN_BLOCKED");
    }
  }
}

function updateConfigPath(): string {
  const base = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
  return path.join(base, "AtelierRoman", "update-config.json");
}

async function protectToken(token: string): Promise<string> {
  if (process.platform !== "win32") throw new Error("WINDOWS_UPDATER_ONLY");
  const { stdout } = await execFileAsync(
    "powershell.exe",
    [
      "-NoProfile", "-NonInteractive", "-Command",
      "$secure = ConvertTo-SecureString $env:ATELIER_UPDATER_TOKEN -AsPlainText -Force; ConvertFrom-SecureString $secure",
    ],
    {
      windowsHide: true,
      encoding: "utf8",
      maxBuffer: 16 * 1024,
      env: { ...process.env, ATELIER_UPDATER_TOKEN: token },
    },
  );
  const encrypted = stdout.trim();
  if (!encrypted) throw new Error("TOKEN_ENCRYPTION_FAILED");
  return encrypted;
}

async function unprotectToken(encrypted: string): Promise<string> {
  if (process.platform !== "win32") throw new Error("WINDOWS_UPDATER_ONLY");
  const { stdout } = await execFileAsync(
    "powershell.exe",
    [
      "-NoProfile", "-NonInteractive", "-Command",
      "$secure = ConvertTo-SecureString $env:ATELIER_UPDATER_TOKEN_ENCRYPTED; $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure); try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }",
    ],
    {
      windowsHide: true,
      encoding: "utf8",
      maxBuffer: 16 * 1024,
      env: { ...process.env, ATELIER_UPDATER_TOKEN_ENCRYPTED: encrypted },
    },
  );
  const token = stdout.trim();
  if (!token) throw new Error("TOKEN_DECRYPTION_FAILED");
  return token;
}

export async function readUpdateConfig(): Promise<UpdateConfig | null> {
  let raw: string;
  try {
    raw = (await fs.readFile(updateConfigPath(), "utf8")).replace(/^\uFEFF/, "");
  } catch {
    return null;
  }

  const parsed = JSON.parse(raw) as {
    tokenEncrypted?: unknown;
    token?: unknown;
    installedSha?: unknown;
  };
  let token = "";
  if (typeof parsed.tokenEncrypted === "string" && parsed.tokenEncrypted.trim()) {
    token = await unprotectToken(parsed.tokenEncrypted.trim());
  } else if (typeof parsed.token === "string" && parsed.token.trim()) {
    // Migrate any earlier unencrypted local configuration into Windows DPAPI.
    token = parsed.token.trim();
    await saveUpdateConfig({ token, installedSha: typeof parsed.installedSha === "string" ? parsed.installedSha : "" });
  }
  return token
    ? { token, installedSha: typeof parsed.installedSha === "string" ? parsed.installedSha : "" }
    : null;
}

export async function saveUpdateConfig(config: UpdateConfig): Promise<void> {
  const filePath = updateConfigPath();
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tokenEncrypted = await protectToken(config.token);
  await fs.writeFile(filePath, JSON.stringify({
    tokenEncrypted,
    installedSha: config.installedSha || "",
  }, null, 2), { encoding: "utf8", mode: 0o600 });
}

export async function clearUpdateConfig(): Promise<void> {
  await fs.rm(updateConfigPath(), { force: true });
}

export function githubHeaders(token: string): HeadersInit {
  return {
    Accept: "application/vnd.github+json",
    Authorization: "Bearer " + token,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "Atelier-Roman-Updater",
  };
}

export async function validateGitHubToken(token: string): Promise<void> {
  const response = await fetch("https://api.github.com/repos/" + UPDATE_REPOSITORY, {
    headers: githubHeaders(token),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (response.ok) return;
  if (response.status === 401) throw new Error("GITHUB_TOKEN_INVALID");
  if (response.status === 404) throw new Error("GITHUB_REPOSITORY_ACCESS_DENIED");
  if (response.status === 403) throw new Error("GITHUB_PERMISSION_OR_RATE_LIMIT");
  throw new Error("GITHUB_VALIDATION_FAILED_" + response.status);
}

function compareVersions(left: string, right: string): number {
  const a = left.split(".").map((part) => Number(part) || 0);
  const b = right.split(".").map((part) => Number(part) || 0);
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const difference = (a[index] || 0) - (b[index] || 0);
    if (difference !== 0) return difference > 0 ? 1 : -1;
  }
  return 0;
}

async function githubJson<T>(url: string, token: string): Promise<T> {
  const response = await fetch(url, {
    headers: githubHeaders(token),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    if (response.status === 401) throw new Error("GITHUB_TOKEN_INVALID");
    if (response.status === 404) throw new Error("GITHUB_REPOSITORY_ACCESS_DENIED");
    if (response.status === 403) throw new Error("GITHUB_PERMISSION_OR_RATE_LIMIT");
    throw new Error("GITHUB_REQUEST_FAILED_" + response.status);
  }
  return await response.json() as T;
}

export async function getUpdateStatus(): Promise<UpdateStatus> {
  const packageText = await fs.readFile(path.join(process.cwd(), "package.json"), "utf8");
  const localVersion = String((JSON.parse(packageText) as { version?: string }).version || "0.0.0");
  const config = await readUpdateConfig();
  if (!config) return { configured: false, localVersion, updateAvailable: false };

  const repoUrl = "https://api.github.com/repos/" + UPDATE_REPOSITORY;
  const [packageFile, commit] = await Promise.all([
    githubJson<{ content?: string; encoding?: string }>(repoUrl + "/contents/package.json?ref=main", config.token),
    githubJson<{ sha?: string; commit?: { committer?: { date?: string } } }>(repoUrl + "/commits/main", config.token),
  ]);

  if (!packageFile.content || packageFile.encoding !== "base64" || !commit.sha) {
    throw new Error("GITHUB_RELEASE_METADATA_INVALID");
  }
  const remotePackage = JSON.parse(Buffer.from(packageFile.content, "base64").toString("utf8")) as { version?: string };
  const latestVersion = String(remotePackage.version || "0.0.0");
  const latestSha = commit.sha;
  // Only a version increase is advertised as an available release.
  // installedSha is used by the installer to confirm completion, not as a
  // freshness signal: manual ZIP installs do not update the local config SHA.
  const updateAvailable = compareVersions(latestVersion, localVersion) > 0;

  return {
    configured: true,
    localVersion,
    latestVersion,
    latestSha,
    installedSha: config.installedSha || "",
    latestCommitDate: commit.commit?.committer?.date,
    updateAvailable,
  };
}
