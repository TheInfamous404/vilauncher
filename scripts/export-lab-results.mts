#!/usr/bin/env node
/** Node >=22.18. Local files only; never contacts a worker or launches a project. */
import { createHash } from "node:crypto"
import { createReadStream } from "node:fs"
import { readFile, stat, writeFile } from "node:fs/promises"
import { parseArgs } from "node:util"
import { pathToFileURL } from "node:url"
import { MAX_IMPORT_BYTES, parseBenchmarks } from "../src/lib/benchmarks.ts"

export const canonicalJSON = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(canonicalJSON).join(",")}]`
  if (value !== null && typeof value === "object") return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonicalJSON((value as Record<string, unknown>)[k])}`).join(",")}}`
  const encoded = JSON.stringify(value)
  if (encoded === undefined) throw new Error("Missing configuration value")
  return encoded
}
const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest("hex")
const pick = (obj: Record<string, unknown>, keys: string[]) => Object.fromEntries(keys.map((k) => [k, obj[k]]))
const loadJSON = async (path: string) => {
  if ((await stat(path)).size > MAX_IMPORT_BYTES) throw new Error("Metadata input exceeds 1 MiB")
  const text = await readFile(path, "utf8")
  try { return JSON.parse(text) } catch { throw new Error("Invalid metadata JSON") }
}
export async function exportResults(args: { analysis: string; metadata: string; configuration: string; worker?: string; executable?: string; out: string }) {
  const analysis = await loadJSON(args.analysis)
  const metadata = await loadJSON(args.metadata)
  // Hash exact configuration file bytes, including whitespace. Do not export its contents.
  if ((await stat(args.configuration)).size > MAX_IMPORT_BYTES) throw new Error("Configuration exceeds 1 MiB")
  const configurationHash = sha256(await readFile(args.configuration))
  let worker = null
  if (args.worker) {
    const w = await loadJSON(args.worker)
    if (w.schema_version !== 1 || w.requested_source_commit !== analysis.source_commit || w.source_commit !== analysis.source_commit || !["passed", "failed"].includes(w.status)) throw new Error("Worker source/status mismatch")
    if (!w.configuration || typeof w.configuration !== "object" || Array.isArray(w.configuration)) throw new Error("Missing worker configuration")
    worker = {
      ...pick(w, ["run_id", "action", "source_commit", "status", "started_utc", "finished_utc", "worker_sha256", "supervisor_sha256", "protocol_sha256"]),
      configuration_sha256: sha256(canonicalJSON(w.configuration)),
      executable_sha256: w.executable_sha256 ?? null,
      environment: { rustc: w.rustc ?? null, cargo: w.cargo ?? null, os: w.os ?? null, adapters: (w.adapters ?? []).map((g: Record<string, unknown>) => pick(g, ["Name", "DriverVersion"])), installed_physical_bytes: w.installed_physical_bytes ?? null },
      steps: w.steps.map((s: Record<string, unknown>) => pick(s, ["name", "exit_code", "duration_seconds", "stop_reason", "peak_job_memory_bytes"])),
    }
  }
  let buildHash = worker?.executable_sha256 ?? null
  if (args.executable) {
    const hash = createHash("sha256")
    for await (const chunk of createReadStream(args.executable)) hash.update(chunk)
    const actual = hash.digest("hex")
    if (buildHash !== null && actual !== buildHash) throw new Error("Executable does not match worker hash")
    buildHash = actual
  }
  // The analyzer object is validated in full: no recalculation or changed measurement math.
  const run = { ...metadata, analysis, worker, build_sha256: buildHash, configuration_sha256: configurationHash }
  const encoded = JSON.stringify({ schema_version: 1, kind: "gta6-benchmark-results", runs: [run] }, null, 2) + "\n"
  parseBenchmarks(encoded, metadata.project_repo)
  // Never replace an evidence file; caller chooses a new destination.
  await writeFile(args.out, encoded, { flag: "wx", mode: 0o600 })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { values } = parseArgs({ options: Object.fromEntries(["analysis", "metadata", "configuration", "worker", "executable", "out"].map((k) => [k, { type: "string" as const }])) })
    for (const key of ["analysis", "metadata", "configuration", "out"]) if (!values[key]) throw new Error(`Required: --${key}`)
    await exportResults(values as Parameters<typeof exportResults>[0])
    console.log("Exported validated benchmark metadata. Keep the original export; UI import lasts one session.")
  } catch (e) {
    // Do not echo filesystem errors, input contents, or private file paths.
    console.error(e instanceof Error && "code" in e ? "Export failed: local file operation refused (destination must be new)." : `Export refused: ${e instanceof Error ? e.message : "invalid input"}`)
    process.exitCode = 1
  }
}
