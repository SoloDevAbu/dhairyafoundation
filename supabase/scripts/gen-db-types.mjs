import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { isHostedSupabaseMode, loadSupabaseEnvFiles } from "./_utils.mjs";

function main() {
  loadSupabaseEnvFiles();
  const useHosted = isHostedSupabaseMode();
  const targetFlag = useHosted ? "--remote" : "--local";
  const outPath = join(
    process.cwd(),
    "packages",
    "shared",
    "src",
    "types",
    "database.types.ts",
  );

  const isWin = process.platform === "win32";
  const args = [
    "exec",
    "supabase",
    "gen",
    "types",
    "typescript",
    targetFlag,
    "--schema",
    "public",
  ];
  const cmd = isWin ? process.env.ComSpec || "cmd.exe" : "pnpm";
  const cmdArgs = isWin ? ["/d", "/s", "/c", "pnpm", ...args] : args;

  const result = spawnSync(cmd, cmdArgs, {
    encoding: "utf8",
    env: process.env,
  });

  if (result.status !== 0 || !result.stdout || !result.stdout.includes("export type Database")) {
    if (result.stderr) {
      console.error(result.stderr);
    }
    if (result.stdout) {
      console.error(result.stdout);
    }
    throw new Error(`supabase gen types (${targetFlag}) failed with exit code ${result.status ?? 1}`);
  }

  writeFileSync(outPath, result.stdout, "utf8");
  console.log(`Generated ${outPath} from ${targetFlag} schema.`);
}

main();
