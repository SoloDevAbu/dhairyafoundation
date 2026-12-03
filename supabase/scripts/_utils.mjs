import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const IS_WIN = process.platform === "win32";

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
