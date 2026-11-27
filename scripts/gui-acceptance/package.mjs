// Devbox only. Archives a clean committed source; never runs Windows, SSH or a build.
import { execFileSync } from 'node:child_process'
import { readFile, writeFile, mkdir, mkdtemp, rm, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomBytes } from 'node:crypto'
import { writeGuiFixtures, sha256 } from './fixtures.mjs'

const repo = fileURLToPath(new URL('../../', import.meta.url))
const shared = {
  'MemoryGuard.cs': 'ee969fb6a462783c1f75e1cb06f8adeae0752b4c19c09eb424998122ae0c0334',
  'ContainedProcess.cs': 'ae54446a0e7b4f22af846404bf1437d651caae648ec354b56e529200f2ed0d21',
  'AdmissionPolicy.ps1': 'adb7e534065a32bf4ed863fa9ec6de9a6db269cadafd22778e33405431db39e5',
  'ContinuationPolicy.ps1': 'e3ac2f9b2850a54ddafb5e5d07f0c5f119db8bb7003d5514271526b5c9a1576a',
  'FullValidationPolicy.ps1': '2a87c30c037cb2e26c2bfe935752664c6fe69c9a1beac953dac8dd3adcbd4301',
  'Run-FullValidation.ps1': '16deb16c3f127cdd8823db65226a77336932cbdef92da3e897cf16eaedeab67d',
  'LICENSE': '3972dc9744f6499f0f9b2dbf76696f2ae7ad8af9b23dde66d6af86c9dfb36986',
}
const git = (...args) => execFileSync('git', ['-C', repo, ...args], { maxBuffer: 16 * 1024 * 1024 })
const json = (value) => JSON.stringify(value, null, 2) + '\n'

export async function packageCandidate(out, support = resolve(repo, '../../setup/native-validation/full-validation')) {
  if (git('status', '--porcelain').toString().trim()) throw new Error('Commit work first; packaging requires a clean checkout')
  const commit = git('rev-parse', 'HEAD').toString().trim()
  const tree = git('rev-parse', 'HEAD^{tree}').toString().trim()
  git('merge-base', '--is-ancestor', '20c226e90e6c5b30da6a56376bca872a7f2ed15c', commit)
  const entries = git('ls-tree', '-rz', '--full-tree', 'HEAD').toString().split('\0').filter(Boolean)
  const names = entries.map((entry) => {
    const [meta, name] = entry.split('\t')
    if (!/^100(644|755) blob [a-f0-9]{40}$/.test(meta) || !name || name.split('/').includes('..') || name.startsWith('/')) throw new Error('Unsupported source entry')
    return name
  }).sort()
  const sharedBytes = {}
  for (const [name, hash] of Object.entries(shared)) {
    sharedBytes[name] = await readFile(join(support, name))
    if (sha256(sharedBytes[name]) !== hash) throw new Error(`Frozen support changed: ${name}`)
  }
  const stage = resolve(out)
  await mkdir(stage) // exclusive: earlier attempts/packages are never overwritten
  const scratch = await mkdtemp(join(tmpdir(), 'vilauncher-package-'))
  try {
    const archive = join(scratch, 'source.tar')
    execFileSync('git', ['-C', repo, 'archive', '--format=tar', '--prefix=vilauncher/', '-o', archive, commit])
    execFileSync('tar', ['-xf', archive, '-C', stage])
    const sourceFiles = {}
    for (const name of names) sourceFiles[`vilauncher/${name}`] = sha256(await readFile(join(stage, 'vilauncher', name)))
    const sourceManifest = json({ schema_version: 1, source_commit: commit, source_tree: tree, files: sourceFiles })
    await writeFile(join(stage, 'source-manifest.json'), sourceManifest, { flag: 'wx' })
    const id = randomBytes(8).toString('hex')
    const windowsRoot = `D:\\Games\\gta6-native-${id}`
    const expected = { source_commit: commit, source_tree: tree, source_manifest_sha256: sha256(sourceManifest),
      source_file_count: names.length, staging_id: id, pnpm_version: '10.34.9', tauri_cli_version: '2.12.6',
      node_minimum: '22.18.0', rust_minimum: '1.82.0' }
    const dest = join(stage, 'support'); await mkdir(dest)
    for (const [name, bytes] of Object.entries(sharedBytes)) {
      if (name === 'Run-FullValidation.ps1') continue
      await writeFile(join(dest, name), bytes, { flag: 'wx' })
    }
    const runner = sharedBytes['Run-FullValidation.ps1'].toString()
      .replaceAll('1dfe7ec55a4e505e', id)
      .replace("'Run-FullValidation.ps1'))", "'Run-FullValidation.ps1', 'candidate-expected.json', 'DevelopmentOverlay.ps1'))")
      .replace(". (Join-Path $PSScriptRoot 'FullValidationPolicy.ps1')", ". (Join-Path $PSScriptRoot 'FullValidationPolicy.ps1')\n. (Join-Path $PSScriptRoot 'DevelopmentOverlay.ps1')")
      .replace('-Expected (Get-FullValidationExpected)', "-Expected (Get-Content -LiteralPath (Join-Path $PSScriptRoot 'candidate-expected.json') -Raw | ConvertFrom-Json -AsHashtable)")
    if (runner.includes('Get-FullValidationExpected') || !runner.includes("'candidate-expected.json', 'DevelopmentOverlay.ps1'")) throw new Error('Runner template mismatch')
    await writeFile(join(dest, 'Run-FullValidation.ps1'), runner, { flag: 'wx' })
    await writeFile(join(dest, 'candidate-expected.json'), json(expected), { flag: 'wx' })
    for (const name of ['DevelopmentOverlay.ps1', 'GuiPolicy.ps1', 'Launch-IsolatedValidation.ps1', 'Test-UpdaterProfiles.ps1']) {
      await writeFile(join(dest, name), await readFile(join(stage, 'vilauncher/scripts/gui-acceptance', name)), { flag: 'wx' })
    }
    const fixtures = await writeGuiFixtures(join(dest, 'fixtures'))
    const files = {}
    for (const name of (await readdir(dest)).sort()) {
      if (name !== 'fixtures') files[name] = sha256(await readFile(join(dest, name)))
    }
    for (const [name, hash] of Object.entries(fixtures)) files[`fixtures/${name}`] = hash
    const manifest = { schema_version: 1, support_version: 'gui-development-1', purpose: 'new-development-native-and-gui-validation',
      source_commit: commit, staging_id: id, windows_root: windowsRoot, source_manifest_sha256: expected.source_manifest_sha256,
      original_support_sha256: shared, windows_executed: false, worker_activated: false, files }
    await writeFile(join(dest, 'fullvalidation-manifest.json'), json(manifest), { flag: 'wx' })
    const tarPath = stage + '.tar'
    // tar refuses an existing destination via the explicit exclusive file creation below.
    await writeFile(tarPath, Buffer.alloc(0), { flag: 'wx' })
    execFileSync('tar', ['-cf', tarPath, '-C', stage, 'support', 'source-manifest.json', 'vilauncher'])
    const receipt = { source_commit: commit, source_tree: tree, source_file_count: names.length,
      windows_root: windowsRoot, archive: tarPath, bytes: (await readFile(tarPath)).length,
      sha256: sha256(await readFile(tarPath)), windows_executed: false }
    await writeFile(stage + '.receipt.json', json(receipt), { flag: 'wx' })
    return receipt
  } finally { await rm(scratch, { recursive: true, force: true }) }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 3) throw new Error('Usage: node scripts/gui-acceptance/package.mjs /absolute/new-package-directory')
  console.log(json(await packageCandidate(process.argv[2])))
}
