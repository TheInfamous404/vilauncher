import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Group, Row } from "@/components/ui/group"
import { MAX_IMPORT_BYTES, parseBenchmarks, type BenchmarkRun } from "@/lib/benchmarks"
import { useBenchmarks } from "@/lib/benchmark-store"
import type { Project } from "@/lib/types"

const number = (n: number | null, unit = "") => n === null ? "Unmeasured" : `${n.toLocaleString(undefined, { maximumFractionDigits: 3 })}${unit}`
const bytes = (n: number | null) => n === null ? "Unmeasured" : `${number(n / 2 ** 30)} GiB (${n.toLocaleString()} bytes)`
const unknown = (s: string | null) => s ?? "Unrecorded"
function Datum({ label, value }: { label: string; value: string }) {
  return <Row label={label} stacked><span className="min-w-0 break-all text-secondary text-fg-2" data-selectable>{value}</span></Row>
}

export function BenchmarksTab({ project }: { project: Project }) {
  const runs = useBenchmarks((s) => s.runs)
  const add = useBenchmarks((s) => s.add)
  const clear = useBenchmarks((s) => s.clear)
  const input = useRef<HTMLInputElement>(null)
  const generation = useRef(0)
  useEffect(() => () => { generation.current++ }, [])
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const selected = runs.filter((r) => r.project_repo === project.repo)
  return (
    <div className="max-w-4xl space-y-6">
      <Group title="Local benchmark evidence" description="Imported offline results, separate from PortWatch / VIPortLive community-reported FPS. These records do not verify themselves or accept a performance target.">
        <Row label="Import worker / analyzer results" hint="JSON only, at most 1 MiB and 100 runs per session. Results stay in memory until cleared or the window closes. Keep the original export as your evidence archive." stacked>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => input.current?.click()}>Import benchmark JSON</Button>
            <Button disabled={busy || !runs.length} variant="ghost" onClick={() => { clear(); setError(""); setMessage("Cleared all session results.") }}>Clear all session results</Button>
          </div>
          <input ref={input} type="file" accept="application/json,.json" aria-label="Benchmark JSON file" className="sr-only" disabled={busy} onChange={async (event) => {
            const file = event.target.files?.[0]
            event.target.value = ""
            if (!file) return
            const pending = generation.current
            setBusy(true); setMessage(""); setError("")
            try {
              if (file.size > MAX_IMPORT_BYTES) throw new Error("Import exceeds 1 MiB")
              const text = await file.text()
              if (pending !== generation.current) return
              const imported = parseBenchmarks(text, project.repo)
              add(imported)
              setMessage(`Imported ${imported.length} run(s) for ${project.repo}.`)
            } catch (e) { if (pending === generation.current) setError(e instanceof Error ? e.message : "Import failed") }
            finally { if (pending === generation.current) setBusy(false) }
          }} />
        </Row>
        <Datum label="Selected project ID (must match export exactly)" value={project.repo} />
      </Group>
      {message && <p role="status" className="text-body text-fg-2">{message}</p>}
      {error && <p role="alert" className="text-body text-bad">Import refused: {error}</p>}
      {!selected.length && <p className="text-body text-fg-3">No local results imported for this project.</p>}
      {selected.map((r) => <Run key={r.run_id} run={r} />)}
    </div>
  )
}

function Run({ run: r }: { run: BenchmarkRun }) {
  const a = r.analysis, w = r.worker
  return (
    <Group title={r.run_id} description={a.evidence_kind === "synthetic" ? "SYNTHETIC — pipeline test, no gameplay performance claim" : "Locally measured gameplay — imported, operator-supplied evidence"}>
      <Datum label="Scenario" value={a.scenario} />
      <Datum label="Average FPS" value={number(a.average_fps, " fps")} />
      <Datum label="Frame timing" value={`${number(a.frames)} frames / ${number(a.duration_seconds, " s")}; mean ${number(a.frame_time_ms.mean, " ms")}; p50 ${number(a.frame_time_ms.p50, " ms")}; p95 ${number(a.frame_time_ms.p95, " ms")}; p99 ${number(a.frame_time_ms.p99, " ms")}; max ${number(a.frame_time_ms.max, " ms")}`} />
      <Datum label="Stalls" value={`${a.frames_over_30fps_budget} over 30 FPS budget; ${a.frames_over_100ms} over 100 ms`} />
      <Datum label="Runtime RAM / VRAM peaks" value={`Process private: ${bytes(a.peak_process_private_bytes)}; dedicated GPU: ${bytes(a.peak_dedicated_gpu_bytes)}; minimum system available: ${bytes(a.minimum_system_available_bytes)}`} />
      <Datum label="Telemetry coverage" value={`${r.telemetry.method}; interval ${number(r.telemetry.interval_ms, " ms")}; samples: private ${a.telemetry_sample_counts.process_private_bytes}, GPU ${a.telemetry_sample_counts.dedicated_gpu_bytes}, headroom ${a.telemetry_sample_counts.system_available_bytes}`} />
      <Datum label="Test outcomes (pass means the named check passed)" value={`Rendering: ${a.rendering_correctness}; crash freedom: ${r.outcomes.crash}; driver stability: ${r.outcomes.driver_reset}; mission progression: ${r.outcomes.mission_progression}; extended session: ${r.outcomes.extended_session}`} />
      <Datum label="Screening / acceptance" value={`Statistical screening: ${a.screening_pass ? "pass" : "not passed"}; target NOT accepted. Still requires: ${a.acceptance_requires.join(", ")}`} />
      <details className="px-4 py-3">
        <summary className="cursor-pointer text-body text-fg">Provenance, hardware and individual checks</summary>
        <dl className="mt-3 space-y-2 break-all text-secondary text-fg-2" data-selectable>
          {Object.entries({
            "Source SHA": a.source_commit,
            "Executable SHA-256": unknown(r.build_sha256),
            "Configuration SHA-256 (exact file bytes)": r.configuration_sha256,
            OS: unknown(r.hardware.os), CPU: unknown(r.hardware.cpu), GPU: unknown(r.hardware.gpu), Driver: unknown(r.hardware.driver),
            "Installed RAM": bytes(r.hardware.ram_bytes), "Dedicated VRAM capacity": bytes(r.hardware.vram_bytes),
            ...Object.fromEntries(Object.entries(a.screening_checks).map(([k, v]) => [`Screen: ${k}`, v === null ? "Unverified" : v ? "Pass" : "Fail"])),
          }).map(([k, v]) => <div key={k}><dt className="font-medium">{k}</dt><dd>{v}</dd></div>)}
        </dl>
      </details>
      {w ? <details className="px-4 py-3">
        <summary className="cursor-pointer text-body text-fg">Worker outcome: {w.action} / {w.status} (build/test evidence)</summary>
        <dl className="mt-3 space-y-2 break-all whitespace-pre-wrap text-secondary text-fg-2" data-selectable>
          {Object.entries({
            "Worker run": w.run_id, "Source SHA": w.source_commit, Started: w.started_utc, Finished: w.finished_utc,
            "Worker SHA-256": w.worker_sha256, "Supervisor SHA-256": w.supervisor_sha256, "Protocol SHA-256": w.protocol_sha256,
            "Worker configuration SHA-256 (canonical JSON)": w.configuration_sha256,
            "Worker executable SHA-256": unknown(w.executable_sha256),
            Rust: unknown(w.environment.rustc), Cargo: unknown(w.environment.cargo), OS: unknown(w.environment.os),
            Adapters: w.environment.adapters.map((g) => `${g.Name} / ${g.DriverVersion}`).join("; ") || "Unrecorded",
            "Installed RAM": bytes(w.environment.installed_physical_bytes),
          }).map(([k, v]) => <div key={k}><dt className="font-medium">{k}</dt><dd>{v}</dd></div>)}
          {w.steps.map((s, i) => <div key={i}><dt>{s.name}</dt><dd>Exit {s.exit_code ?? "unknown"}; {number(s.duration_seconds, " s")}; stop: {s.stop_reason ?? "none"}; peak job commit: {bytes(s.peak_job_memory_bytes)} (not gameplay RAM/VRAM)</dd></div>)}
        </dl>
      </details> : <Datum label="Worker evidence" value="Not attached" />}
    </Group>
  )
}
