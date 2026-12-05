import { _electron } from '@playwright/test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { open, mkdir, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const fixtures = dirname(fileURLToPath(import.meta.url));
const backend = resolve(fixtures, '../../../backend');
const executablePath = process.env.TIBATRACE_INSTALLED_EXE;
assert(executablePath, 'Supply the full path to the installed Windows POS executable');
const appArguments = process.platform === 'darwin'
  ? ['--disable-gpu', '--use-mock-keychain', resolve(fixtures, '..')]
  : [];
const root = await mkdtemp(join(tmpdir(), 'tibatrace-pos-clinical-'));
const origin = 'http://127.0.0.1:8912';
const password = 'SyntheticDemo2026.';
const python = process.env.TIBATRACE_TEST_PYTHON || 'python';
const environment = {
  ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
  ...(process.env.PATH ? { PATH: process.env.PATH } : {}),
  ...(process.env.TEMP ? { TEMP: process.env.TEMP } : {}),
  ...(process.env.TMP ? { TMP: process.env.TMP } : {}),
  DEMO_SESSION: root,
  DJANGO_SETTINGS_MODULE: 'synthetic_settings',
  PYTHONPATH: fixtures,
  DAWATRACE_DATABASE_URL: 'sqlite:///' + join(root, 'demo.sqlite3').replaceAll('\\', '/'),
};
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

function manage(...args) {
  const result = spawnSync(python, ['manage.py', ...args], {
    cwd: backend, encoding: 'utf8', env: environment, timeout: 120000,
  });
  assert.equal(result.status, 0, result.error?.message ?? result.stderr);
  return result.stdout;
}
const fixture = (name) => manage('shell', '-c',
  'from pathlib import Path; exec(Path('+JSON.stringify(join(fixtures,name))+').read_text(encoding="utf-8"))');

async function waitForServer(server) {
  for (let attempt = 0; attempt < 50; attempt++) {
    assert.equal(server.exitCode, null, 'Synthetic server exited. See rehearsal logs.');
    try {
      const response = await fetch(origin + '/api/health/', { signal: AbortSignal.timeout(800) });
      if (response.ok) return;
    } catch {
      // Loopback may still be starting.
    }
    await sleep(250);
  }
  throw new Error('Synthetic backend did not become healthy');
}
const role = (page, name, exact = true) => page.getByRole('button', { name, exact });
const status = (page, pattern) => page.getByText(pattern).first().waitFor();
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Nairobi' }).format(new Date());
const screens = process.env.TIBATRACE_WINDOWS_REHEARSAL_EVIDENCE || join(root, 'screens');
await mkdir(screens, { recursive: true });

async function api(path, options = {}, session, tenant) {
  const response = await fetch(origin + path, {
    ...options,
    headers: { 'Content-Type': 'application/json',
      ...(session?.access ? { Authorization: 'Bearer ' + session.access } : {}),
      ...(tenant ? { 'X-Tenant-ID': tenant } : {}),
      ...options.headers,
    },
  });
  const value = await response.json();
  assert(response.ok, `Synthetic API ${path} returned ${response.status}`);
  return value;
}

const post = (body) => ({ method: 'POST', body: JSON.stringify(body) });
const session = (username) => api('/api/identity/token/', post({ username, password }));
const capture = (page, name) => page.screenshot({ path: `${screens}/${name}.png` });

async function login(page, username) {
  await page.getByLabel('Email or username', { exact: true }).fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await role(page, 'Sign in securely').click();
}
async function switchUser(page, username) {
  await role(page, 'Sign out').click();
  await login(page, username);
  await role(page, 'Sign out').waitFor();
}
async function choose(select, pattern) {
  await select.waitFor();
  const value = await select.evaluate((node, filter) =>
    [...node.options].find(option => new RegExp(filter).test(option.text))?.value, pattern.source);
  assert(value, 'Missing select choice '+pattern);
  await select.selectOption(value);
}

async function enrol(page) {
  await role(page, 'Submit Activation Request').click();
  const dialog = page.getByRole('dialog');
  await choose(dialog.getByRole('combobox').nth(0), /Synthetic Demo Pharmacy/);
  await choose(dialog.getByRole('combobox').nth(1), /DHA02/);
  await dialog.getByLabel('Device name').fill('Windows POS local rehearsal');
  await dialog.getByLabel('Business justification').fill('Isolated synthetic clinical release validation');
  await role(dialog, 'Submit request').click();
  await status(page, /^SUBMITTED$/);
  const manager = await session('demo.intake');
  const platform = await session('demo.platform');
  const tenant = manager.tenant_id;
  const requests = await api('/api/v1/tenant/pos-activations/requests/', {}, manager, tenant);
  const request = requests.find(row => row.state === 'SUBMITTED');
  assert(request);
  const approval = await api('/api/v1/platform/pos-activations/requests/' + request.id + '/approve/',
    post({ rationale: 'Independent approval for the isolated Windows POS rehearsal' }), platform, tenant);
  await role(page, 'Refresh approval status').click();
  await page.getByLabel('One-time enrolment challenge').fill(approval.challengeCode);
  await role(page, 'Complete device enrolment').click();
  await role(page, 'Receive prescription').waitFor();
}
async function receive(page, reference) {
  await role(page, 'Receive prescription').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Original RX reference').fill(reference);
  await choose(dialog.getByRole('combobox').nth(1), /Demo Patient Synthetic/);
  await choose(dialog.getByRole('combobox').nth(2), /Demo Prescriber Synthetic/);
  await dialog.getByLabel('Prescription date').fill(today);
  await dialog.getByLabel('Prescription type').selectOption('ACUTE');
  await choose(dialog.getByLabel('Prescribed medicine / pack'), /Demo Paracetamol/);
  await dialog.getByLabel('Authorised quantity').fill('2');
  await dialog.getByLabel('Directions as prescribed').fill('Synthetic rehearsal directions only.');
  await dialog.getByLabel('Route as prescribed').fill('Oral');
  await dialog.getByLabel(/genuine original is available/).check();
  await capture(page, '01-paper-intake');
  await role(dialog, 'Receive for review').click();
  await dialog.getByRole('heading', { name: reference }).waitFor();
  const validate = role(dialog, 'Run legal validation');
  assert.equal(await validate.isEnabled(), false);
  await dialog.getByLabel(/I inspected the original/).check();
  await validate.click();
  return dialog;
}
async function selectEpisode(page) {
  await page.getByRole('button', { name: /Demo Patient Synthetic/ }).first().click();
}

manage('migrate', '--run-syncdb', '--noinput');
fixture('synthetic_seed.py');
const log = await open(join(screens, 'synthetic-backend.log'), 'w');
const child = spawn(python, ['manage.py', 'runserver', '127.0.0.1:8912', '--noreload'], {
  cwd: backend, env: environment, stdio: ['ignore', log.fd, log.fd],
});
let app;
let page;
try {
  await waitForServer(child);
  app = await _electron.launch({
    executablePath,
    args: [...appArguments, '--user-data-dir=' + join(root, 'profile')],
    env: { ...process.env, TIBATRACE_API_BASE_URL: origin },
    timeout: 30000,
  });
  page = await app.firstWindow();
  page.setDefaultTimeout(15000);
  await page.getByRole('heading', {name:'Sign in to Windows POS'}).waitFor();
  await login(page, 'demo.intake');
  await enrol(page);
  fixture('synthetic_open_register.py');
  const dialog = await receive(page, 'RX-DHA-WINDOWS-PAPER');
  await status(dialog, /^Legal: PASSED$/);
  console.log('Typed paper prescription sent with its administration route, and the original signature was separately attested in Windows POS.');
  await role(dialog, 'Start clinical review').click();
  await dialog.getByLabel('Pharmacist review outcome').selectOption('APPROVED');
  await dialog.getByLabel('Clinical rationale').fill('Reviewed fictional source and clinical details for this rehearsal.');
  await role(dialog, 'Record review outcome').click();
  await role(dialog, 'Pharmacist: verify prescription').click();
  await choose(dialog.getByLabel('Dispensing store'), /Main Warehouse/);
  await choose(dialog.getByLabel('Approved priced order'), /SO-DHA-DEMO-01/);
  await capture(page, '03-verified-prescription');
  await role(dialog, 'Open dispensing episode').click();

  let prep = page.getByRole('region', { name: 'Governed preparation and final check' });
  await role(prep, 'Reserve quantity').click();
  await status(prep, /Reserved:/);
  await role(prep, 'Allocate FEFO batches').click();
  await role(prep, 'Record preparation').click();
  await prep.getByRole('heading', { name: /Independent final check/ }).waitFor();
  await switchUser(page, 'demo.checker');
  await selectEpisode(page);
  prep = page.getByRole('region', { name: 'Governed preparation and final check' });
  await prep.getByRole('heading', { name: /Independent final check/ }).waitFor();
  const checks = prep.getByRole('checkbox');
  assert.equal(await checks.count(), 10);
  for (const box of await checks.all()) await box.check();
  await role(prep, 'Record independent final check').click();
  await page.getByRole('region', { name: 'Payment checkout' }).waitFor();
  if (await role(page, 'Sign out').isVisible()) {
    await switchUser(page, 'demo.cashier');
  } else {
    await login(page, 'demo.cashier');
  }
  await selectEpisode(page);
  const checkoutPanel = page.getByRole('region', { name: 'Payment checkout' });
  if (!(await checkoutPanel.isVisible())) {
    await page.getByRole('navigation', { name: 'Episode workflow steps' }).getByRole('button', { name: /^Payment/ }).click();
  }
  const checkout = page.getByRole('region', { name: 'Payment checkout' });
  await status(checkout, /150\.00/);
  await checkout.getByLabel('Amount to settle').fill('150');
  await checkout.getByLabel('Cash received').fill('40');
  await status(checkout, /Enter sufficient cash/);
  const confirmPayment = role(checkout, 'Confirm payment');
  assert.equal(await confirmPayment.isEnabled(), false);
  await capture(page, '04-payment-blocked');
  await checkout.getByLabel('Cash received').fill('150');
  await confirmPayment.click();
  await status(page, /^PAID$/);
  if (!(await checkout.isVisible())) {
    await page.getByRole('navigation', { name: 'Episode workflow steps' }).getByRole('button', { name: /^Payment/ }).click();
  }
  await status(checkout, /^Payment settled$/);
  await capture(page, '05-payment-settled');
  console.log('Windows checkout blocked KES 40 in the UI, then settled KES 150 once.');

  await switchUser(page, 'demo.intake');
  await selectEpisode(page);
  await page.getByRole('navigation', { name: 'Episode workflow steps' }).getByRole('button', { name: /^Handover/ }).click();
  const collection = page.locator('#collection-workspace');
  await collection.getByLabel('Collector name').fill('Demo Patient Synthetic');
  const confirmCollection = role(collection, 'Confirm collection');
  await confirmCollection.click();
  await status(page, /Counselling status must be recorded before supply/);
  await capture(page, '06-collection-refused');
  const counselling = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Counselling', exact: true }) }).last();
  const topics = counselling.getByRole('checkbox');
  assert.equal(await topics.count(), 6);
  for (const box of await topics.all()) await box.check();
  await role(page, 'Record counselling').click();
  await status(page, /^Recorded$/);
  assert.equal(await collection.getByLabel('Collector name').inputValue(), 'Demo Patient Synthetic');
  await confirmCollection.click();
  await status(collection, /Collected by Demo Patient Synthetic/);
  await capture(page, '07-collected');
  console.log('Windows collection refused before counselling and succeeded after the record was completed.');
  console.log(fixture('synthetic_verify.py').trim());
} catch (error) {
  if (page) await capture(page, 'diagnostic').catch(() => {});
  console.error(error);
  process.exitCode = 1;
} finally {
  try {
    await app?.close();
  } finally {
    child.kill();
    await log.close();
  }
}
