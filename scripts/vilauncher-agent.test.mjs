import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("./vilauncher-agent.mjs", import.meta.url));
const sha = value => createHash("sha256").update(value).digest("hex");

test("manifest reports source and observed build identity without changing files", () => {
  const tmp = mkdtempSync(join(tmpdir(), "vil-agent-test-"));
  try {
    const appdata = join(tmp, "roaming");
    const local = join(tmp, "local");
    const ws = join(local, "VILauncher");
    const clone = join(ws, "repos", "owner_layer");
    const target = join(ws, "target", "owner_layer");
    mkdirSync(join(appdata, "VILauncher"), { recursive: true });
    mkdirSync(clone, { recursive: true });
    mkdirSync(join(target, "release"), { recursive: true });
    writeFileSync(join(appdata, "VILauncher", "settings.json"), JSON.stringify({ agent_access: false }));
    const env = { ...process.env, APPDATA: appdata, LOCALAPPDATA: local };
    const git = (...args) => execFileSync("git", args, { cwd: clone, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
    git("init");
    git("config", "user.name", "Manifest Test");
    git("config", "user.email", "manifest@example.invalid");
    writeFileSync(join(clone, "Cargo.lock"), "test lock");
    git("add", "Cargo.lock");
    git("-c", "commit.gpgsign=false", "commit", "-m", "fixture");
    const head = git("rev-parse", "HEAD");
    writeFileSync(join(target, "built-from.txt"), head);
    writeFileSync(join(target, "release", "victory.exe"), "fixture binary");
    const run = (...args) => spawnSync(process.execPath, [cli, ...args, "--json"], { env, encoding: "utf8" });
    const get = () => {
      const result = run("manifest", "owner/layer");
      assert.equal(result.status, 0, result.stderr);
      return JSON.parse(result.stdout);
    };
    const first = get();
    assert.equal(first.schema_version, 1);
    assert.equal(first.checkout.head, head);
    assert.equal(first.checkout.dirty, false);
    assert.equal(first.checkout.root_cargo_lock.sha256, sha("test lock"));
    assert.equal(first.build.recorded_commit, head);
    assert.equal(first.build.checkout_matches_recorded_commit, true);
    assert.equal(first.build.executable.sha256, sha("fixture binary"));
    const status = run("status");
    assert.equal(status.status, 0, status.stderr);
    assert.equal(JSON.parse(status.stdout).projects[0].head_full, head);
    writeFileSync(join(clone, "new.txt"), "untracked");
    assert.equal(get().checkout.dirty, true);
    const outside = join(tmp, "outside.exe");
    writeFileSync(outside, "outside");
    writeFileSync(join(target, "mandyhub-rust.json"), JSON.stringify({ executable: outside }));
    assert.equal(get().build.executable, null);
    assert.equal(run("manifest", "https://example.invalid/a/b").status, 2);
    assert.equal(run("manifest", "owner/layer", "--yes").status, 2);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
