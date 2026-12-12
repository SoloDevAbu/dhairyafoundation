import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const IS_WIN = process.platform === "win32";

/**
 * Loads key=value pairs from git-ignored env files (`supabase/.env`, `supabase/.env.local`)
 * into `process.env` without overwriting variables already set in the environment.
 */
export function loadSupabaseEnvFiles() {
  const candidates = [
    join(process.cwd(), "supabase", ".env"),
    join(process.cwd(), "supabase", ".env.local"),
    join(process.cwd(), ".env.local"),
  ];

  for (const filePath of candidates) {
    if (!existsSync(filePath)) {
      continue;
    }
    const content = readFileSync(filePath, "utf8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) {
        continue;
      }
      const eqIdx = line.indexOf("=");
      if (eqIdx <= 0) {
        continue;
      }
      const key = line.slice(0, eqIdx).trim();
      let value = line.slice(eqIdx + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (key && process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
  }
}

/**
 * Returns true when the repo is linked to a hosted Supabase project and
 * configured with a non-local `SUPABASE_URL`, unless `--local` is explicitly requested.
 */
export function isHostedSupabaseMode(argv = process.argv.slice(2)) {
  if (argv.includes("--local")) {
    return false;
  }
  loadSupabaseEnvFiles();
  const projectRefPath = join(process.cwd(), "supabase", ".temp", "project-ref");
  const url = process.env.SUPABASE_URL?.trim() ?? "";
  const isRemoteUrl =
    url.startsWith("https://") &&
    !url.includes("127.0.0.1") &&
    !url.includes("localhost");

  return existsSync(projectRefPath) || isRemoteUrl;
}

/**
 * Reads `[functions.<name>] verify_jwt` settings from `supabase/config.toml`.
 */
export function getFunctionsVerifyJwtMap() {
  const configPath = join(process.cwd(), "supabase", "config.toml");
  const result = new Map();
  if (!existsSync(configPath)) {
    return result;
  }
  const content = readFileSync(configPath, "utf8");
  let currentFn = null;

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    const sectionMatch = /^\[functions\.([a-zA-Z0-9_-]+)\]$/.exec(line);
    if (sectionMatch?.[1]) {
      currentFn = sectionMatch[1];
      continue;
    }
    if (line.startsWith("[")) {
      currentFn = null;
      continue;
    }
    if (currentFn) {
      const verifyMatch = /^verify_jwt\s*=\s*(true|false)/.exec(line);
      if (verifyMatch?.[1]) {
        result.set(currentFn, verifyMatch[1] === "true");
      }
    }
  }

  return result;
}

/**
 * Lists deployable Edge Function directory names under `supabase/functions/`.
 */
export function collectEdgeFunctionNames() {
  const functionsDir = join(process.cwd(), "supabase", "functions");
  const names = [];
  for (const entry of readdirSync(functionsDir)) {
    if (entry === "_shared" || entry.startsWith(".")) {
      continue;
    }
    const fullPath = join(functionsDir, entry);
    const indexFile = join(fullPath, "index.ts");
    if (statSync(fullPath).isDirectory() && existsSync(indexFile)) {
      names.push(entry);
    }
  }
  return names.sort();
}

/**
 * Resolves the Deno binary path even in shells started before Deno was added to PATH.
 */
export function resolveDenoBin() {
  const probe = spawnSync(IS_WIN ? "where.exe" : "which", ["deno"], {
    encoding: "utf8",
  });
  if (probe.status === 0 && probe.stdout.trim()) {
    return probe.stdout.trim().split(/\r?\n/)[0].trim();
  }

  if (IS_WIN) {
    const candidates = [
      join(process.env.LOCALAPPDATA ?? "", "Microsoft", "WinGet", "Links", "deno.exe"),
      join(process.env.USERPROFILE ?? "", ".deno", "bin", "deno.exe"),
    ];

    const winGetPackages = join(
      process.env.LOCALAPPDATA ?? "",
      "Microsoft",
      "WinGet",
      "Packages",
    );
    if (existsSync(winGetPackages)) {
      for (const entry of readdirSync(winGetPackages)) {
        if (entry.startsWith("DenoLand.Deno")) {
          candidates.push(join(winGetPackages, entry, "deno.exe"));
        }
      }
    }

    for (const candidate of candidates) {
      if (candidate && existsSync(candidate)) {
        return candidate;
      }
    }
  }

  return "deno";
}

function resolveInvocation(command, args) {
  if (IS_WIN && command === "pnpm") {
    return {
      cmd: process.env.ComSpec || "cmd.exe",
      cmdArgs: ["/d", "/s", "/c", "pnpm", ...args],
    };
  }
  return { cmd: command, cmdArgs: args };
}

export function runStep(label, command, args, options = {}) {
  console.log(`\n==> ${label}`);
  const { cmd, cmdArgs } = resolveInvocation(command, args);
  const result = spawnSync(cmd, cmdArgs, {
    stdio: "inherit",
    ...options,
  });
  if (result.error) {
    throw new Error(`Step failed (${label}): ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`Step failed (${label}) with exit code ${result.status ?? 1}`);
  }
}

export function getSupabaseStatus() {
  const { cmd, cmdArgs } = resolveInvocation("pnpm", [
    "exec",
    "supabase",
    "status",
    "-o",
    "json",
  ]);
  const raw = execFileSync(cmd, cmdArgs, {
    encoding: "utf8",
  });
  const startIdx = raw.indexOf("{");
  const endIdx = raw.lastIndexOf("}");
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    throw new Error(`Failed to parse supabase status JSON:\n${raw}`);
  }
  return JSON.parse(raw.slice(startIdx, endIdx + 1));
}

export function spawnBackground(command, args, options = {}) {
  const { cmd, cmdArgs } = resolveInvocation(command, args);
  return spawn(cmd, cmdArgs, {
    stdio: "pipe",
    ...options,
  });
}

export function killProcessTree(child) {
  if (!child || child.pid === undefined || child.killed) {
    return;
  }
  if (IS_WIN) {
    spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
      stdio: "ignore",
    });
  } else {
    child.kill("SIGTERM");
  }
}
