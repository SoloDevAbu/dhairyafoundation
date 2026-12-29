// Opt-in transport for hosts without PostgreSQL TCP access. Run from repository root.
import { readFileSync, readdirSync } from "node:fs"
import { loadSupabaseEnvFiles } from "./_utils.mjs"

loadSupabaseEnvFiles()
const ref = readFileSync("supabase/.temp/project-ref", "utf8").trim()
const { SUPABASE_URL, SUPABASE_ACCESS_TOKEN } = process.env
if (!/^[a-z0-9]+$/.test(ref) || SUPABASE_URL?.replace(/\/$/, "") !== `https://${ref}.supabase.co` || !SUPABASE_ACCESS_TOKEN)
  throw Error("Check linked project, SUPABASE_URL and SUPABASE_ACCESS_TOKEN")
const base = `https://api.supabase.com/v1/projects/${ref}/database/`
async function request(path, body) {
  const response = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: { Authorization: "Bearer " + SUPABASE_ACCESS_TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    redirect: "error",
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    const state = String(error.message).match(/ERROR:\s+([A-Z0-9]{5})\b/)?.[1]
    throw Error(`Management API HTTP ${response.status} ${state ?? ""}. Check project SQL logs and history before retrying.`)
  }
  return response.json()
}

const dir = "supabase/migrations/"
const files = readdirSync(dir).filter(f => f.endsWith(".sql")).sort()
const versions = files.map(f => f.split("_")[0])
if (new Set(versions).size !== files.length || versions.some(v => !/^\d{14}$/.test(v)))
  throw Error("Invalid or duplicate migration version")
async function applied() {
  const history = (await request("migrations")).map(row => row.version).sort()
  if (history.some((v, i) => versions[i] !== v)) throw Error("Diverging migration history")
  return history.length
}
const start = await applied()
console.log(start, "applied,", files.length - start, "pending")
if (process.argv.includes("--check") && start !== files.length)
  throw Error("Pending migrations detected. Deploy before verification.")
for (const [i, file] of files.entries()) {
  if (i < start) continue
  console.log(file)
  if (!process.argv.includes("--apply")) continue
  const name = file.slice(15,-4)
  const sql = readFileSync(dir + file, "utf8")
  if (!/^\w+$/.test(name) || sql.includes("$migration_body$") ||
      /^\s*(?:begin(?:\s+transaction)?|commit|rollback|end transaction)\s*;/im.test(sql))
    throw Error("Expected standalone transactional migration without transaction control")
  // One simple-query batch. Schema changes and the exact migration source commit together.
  await request("query", {query: `
BEGIN;
SELECT pg_advisory_xact_lock(hashtext('dhairya_migrations'));
SET LOCAL lock_timeout = '10s';
INSERT INTO supabase_migrations.schema_migrations(version,name,statements)
VALUES ('${versions[i]}','${name}',ARRAY[$migration_body$${sql}$migration_body$]);
${sql}
COMMIT;`})
  if (await applied() !== i + 1) throw Error("Unexpected history after " + file)
}
