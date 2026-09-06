import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron, expect } from '@playwright/test';

// This test deliberately uses a real, fresh macOS user profile. Never run it
// on a developer's Mac or on a self-hosted runner with existing user data.
assert.equal(process.env.GITHUB_ACTIONS, 'true', 'GitHub-hosted runner required');
assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted');
assert.equal(process.platform, 'darwin');
const version = process.env.MAST_VERSION;
const digest = process.env.MAST_DMG_SHA256;
const buildId = process.env.MAST_BUILD_ID;
assert.match(version ?? '', /^\d+\.\d+\.\d+$/);
assert.match(digest ?? '', /^[a-f0-9]{64}$/);
assert.match(buildId ?? '', /^[a-f0-9]{12}-[a-f0-9]{12}$/);
const results = resolve('results');
mkdirSync(results, { recursive: true });
// Electron derives userData from package.json's lowercase name, "mast".
const data = join(homedir(), 'Library/Application Support/mast');
assert.equal(existsSync(data), false, 'Mast profile must be fresh');
assert.equal(existsSync(join(homedir(), 'Library/Application Support/Mast')), false, 'No earlier Mast profile');
const dmg = join(results, `Mast-${version}.dmg`);
const mount = join(process.env.RUNNER_TEMP, 'mast-installer');
const installed = join(homedir(), 'Applications/Mast.app');
assert.equal(existsSync(installed), false, 'Do not replace an existing app');
const receipt = { version, buildId, architecture: process.arch, os: execFileSync('sw_vers', ['-productVersion'], { encoding: 'utf8' }).trim(), checks: [] };
const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', timeout: 180_000 });
let app;
let mounted = false;
try {
  run('curl', ['--fail', '--location', '--proto', '=https', '--tlsv1.2', '--retry', '2', '--output', dmg,
    `https://github.com/leonhoulier/mast-releases/releases/download/v${version}/Mast-${version}.dmg`]);
  assert.equal(createHash('sha256').update(readFileSync(dmg)).digest('hex'), digest);
  receipt.checks.push('anonymous public download matches frozen SHA-256');
  run('codesign', ['--verify', '--strict', dmg]);
  run('xcrun', ['stapler', 'validate', dmg]);
  run('spctl', ['--assess', '--type', 'open', '--context', 'context:primary-signature', '--verbose=2', dmg]);
  receipt.checks.push('DMG signature, stapled notarization and Gatekeeper');
  mkdirSync(mount, { recursive: true });
  run('hdiutil', ['attach', '-readonly', '-nobrowse', '-mountpoint', mount, dmg]);
  mounted = true;
  mkdirSync(join(homedir(), 'Applications'), { recursive: true });
  run('ditto', [join(mount, 'Mast.app'), installed]);
  run('hdiutil', ['detach', mount]);
  mounted = false;
  run('codesign', ['--verify', '--deep', '--strict', installed]);
  run('xcrun', ['stapler', 'validate', installed]);
  run('spctl', ['--assess', '--type', 'execute', '--verbose=2', installed]);
  const arches = run('lipo', ['-archs', join(installed, 'Contents/MacOS/Mast')]).trim();
  assert.match(arches, /x86_64/); assert.match(arches, /arm64/);
  receipt.checks.push('installed app signature, notarization, Gatekeeper and universal binary');
  const env = { ...process.env };
  for (const key of ['ELECTRON_RUN_AS_NODE', 'MAST_SETTINGS', 'MAST_LOG_DIR', 'CLAUDE_OBSIDIAN_VAULT']) delete env[key];
  const errors = [];
  async function launch() {
    app = await electron.launch({ executablePath: join(installed, 'Contents/MacOS/Mast'), env, timeout: 90_000 });
    const identity = await app.evaluate(({ app }) => ({ version: app.getVersion(), packaged: app.isPackaged,
      arch: process.arch, userData: app.getPath('userData'),
      build: process.getBuiltinModule('fs').readFileSync(process.getBuiltinModule('path').join(app.getAppPath(), 'out/main/build-info.json'), 'utf8') }));
    assert.equal(identity.version, version); assert.equal(identity.packaged, true);
    assert.equal(identity.arch, process.arch); assert.equal(identity.userData, data);
    assert.equal(JSON.parse(identity.build).buildId, buildId);
    const page = await app.firstWindow({ timeout: 60_000 });
    page.on('pageerror', err => errors.push(err.message));
    await app.evaluate(({ BrowserWindow }) => { const win = BrowserWindow.getAllWindows()[0]; win.show(); win.focus(); });
    return page;
  }
  let page = await launch();
  await expect(page.getByText('Default Editor', { exact: true }).or(page.getByRole('button', { name: 'Skip', exact: true }))).toBeVisible({ timeout: 60_000 });
  if (await page.getByRole('button', { name: 'Skip', exact: true }).isVisible()) await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(page.getByText('Default Editor', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByText('Default AI Agent', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Get Started', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Projects', exact: true })).toBeVisible({ timeout: 30_000 });
  const settings = await page.evaluate(() => window.mast.getSettings());
  assert.equal(settings.onboardingCompleted, true); assert.equal(settings.telemetry.enabled, false);
  receipt.checks.push('real packaged onboarding saves without granting Full Disk Access; diagnostics remain off');
  const fixture = join(process.env.RUNNER_TEMP, 'mast-preview-smoke');
  assert.equal(existsSync(fixture), false);
  mkdirSync(fixture, { recursive: true });
  writeFileSync(join(fixture, 'package.json'), JSON.stringify({ name: 'mast-preview-smoke', private: true, scripts: { dev: 'node server.cjs' } }));
  writeFileSync(join(fixture, 'server.cjs'), `const http = require('node:http');
const server = http.createServer((_req,res) => res.end('mast-preview-smoke-ok'));
server.listen(0,'127.0.0.1',() => console.log('http://127.0.0.1:'+server.address().port));
process.on('SIGTERM',()=>server.close(()=>process.exit(0)));
`);
  run('git', ['-C', fixture, 'init']);
  run('git', ['-C', fixture, 'add', '.']);
  run('git', ['-C', fixture, '-c', 'user.name=Mast QA', '-c', 'user.email=qa@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-m', 'Disposable preview fixture']);
  // Exercise Mast's folder-picker authorization: a renderer cannot simply
  // add arbitrary scan roots through settings IPC. Stub only the native
  // dialog selection on this disposable runner, then use the real UI/IPC.
  await app.evaluate(({ dialog }, dir) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] }); }, fixture);
  await page.getByRole('button', { name: 'Open settings', exact: true }).click();
  await page.getByRole('button', { name: 'Add folder…', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.mast.getSettings()).then(s => s.watchedDirsOverride), { timeout: 15_000 }).toEqual([fixture]);
  await page.getByRole('button', { name: 'Back to main panel', exact: true }).click();
  await page.evaluate(() => window.mast.refreshDiscovery());
  await page.evaluate(() => window.mast.forceRescanGit());
  await page.getByRole('textbox', { name: 'Search projects', exact: true }).fill('mast-preview-smoke');
  await expect(page.getByText('mast-preview-smoke', { exact: true })).toBeVisible({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Start preview', exact: true }).click();
  await expect.poll(() => page.evaluate(dir => window.mast.getPreviewState(dir), fixture).then(s => s?.status), { timeout: 60_000 }).toBe('running');
  const preview = await page.evaluate(dir => window.mast.getPreviewState(dir), fixture);
  assert.match(preview.url, /^http:\/\/(?:127\.0\.0\.1|localhost):\d+\/?$/);
  assert.equal(await (await fetch(preview.url)).text(), 'mast-preview-smoke-ok');
  await expect(page.getByRole('button', { name: 'Stop preview', exact: true })).toBeVisible();
  await page.screenshot({ path: join(results, 'running-preview.png') });
  await page.getByRole('button', { name: 'Stop preview', exact: true }).click();
  await expect.poll(() => page.evaluate(dir => window.mast.getPreviewState(dir), fixture).then(s => s?.status), { timeout: 30_000 }).toBe('stopped');
  await expect.poll(async () => { try { await fetch(preview.url, { signal: AbortSignal.timeout(1000) }); return false; } catch { return true; } }, { timeout: 15_000 }).toBe(true);
  receipt.checks.push('discovery finds a new fixture; one click starts its real HTTP preview; stop terminates it');
  await page.evaluate(() => window.mast.updateSettings({ scanningPaused: true, defaultAgent: 'cursor' }));
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme });
    await page.getByRole('button', { name: 'AI', exact: true }).click();
    await expect(page.getByText('Your AI', { exact: true })).toBeVisible();
    await page.screenshot({ path: join(results, `${colorScheme}-ai.png`) });
    await page.getByRole('button', { name: 'Private Dock', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Private Dock projects' })).toBeVisible();
    await page.screenshot({ path: join(results, `${colorScheme}-private-dock.png`) });
    await page.getByRole('button', { name: 'Projects', exact: true }).click();
    await page.screenshot({ path: join(results, `${colorScheme}-projects.png`) });
  }
  receipt.checks.push('Projects, Your AI and in-app Private Dock render in light and dark');
  await app.close(); app = undefined;
  page = await launch();
  await expect(page.getByRole('button', { name: 'Projects', exact: true })).toBeVisible({ timeout: 30_000 });
  const retained = await page.evaluate(() => window.mast.getSettings());
  assert.equal(retained.onboardingCompleted, true); assert.equal(retained.defaultAgent, 'cursor');
  assert.equal(retained.scanningPaused, true); assert.equal(retained.telemetry.enabled, false);
  assert.deepEqual(retained.watchedDirsOverride, [fixture]);
  assert.deepEqual(errors, []);
  receipt.checks.push('quit and relaunch preserve onboarding, preferred app, scan preference and diagnostics choice');
  receipt.status = 'passed';
} catch (error) {
  receipt.status = 'failed'; receipt.error = String(error);
  if (app) await (await app.firstWindow()).screenshot({ path: join(results, 'failure.png') }).catch(() => {});
  throw error;
} finally {
  if (app) await app.close().catch(() => {});
  if (mounted) run('hdiutil', ['detach', mount]);
  // Keep evidence small: the public installer is already identified by hash.
  if (existsSync(dmg)) run('rm', [dmg]);
  writeFileSync(join(results, 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n');
  console.log(JSON.stringify(receipt, null, 2));
}
