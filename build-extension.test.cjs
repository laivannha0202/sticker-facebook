const test = require('node:test');
const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');

test('extensionFiles gom du tham chieu cua manifest, studio.html va options.html, va cac tep ton tai', async () => {
  const { extensionFiles } = await import('./scripts/build-extension.mjs');
  const root = __dirname;
  const packed = new Set(extensionFiles(root));
  const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));

  const expected = new Set(['manifest.json']);
  for (const script of manifest.content_scripts || []) {
    for (const f of [...(script.js || []), ...(script.css || [])]) expected.add(f);
  }
  if (manifest.background?.service_worker) expected.add(manifest.background.service_worker);
  for (const f of [manifest.options_page, manifest.action?.default_popup]) if (f) expected.add(f);
  for (const f of Object.values(manifest.icons || {})) expected.add(f);

  // Tham chieu cuc bo trong studio.html va options.html (kiem tra doc lap voi bo dong goi).
  for (const page of ['studio.html', 'options.html']) {
    expected.add(page);
    const html = readFileSync(join(root, page), 'utf8');
    for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
      if (/^(https?:|#|data:)/.test(m[1])) continue;
      expected.add(m[1]);
    }
  }

  for (const f of expected) {
    assert.ok(packed.has(f), `extensionFiles thieu tham chieu: ${f}`);
    assert.ok(existsSync(join(root, f)), `tep tham chieu khong ton tai: ${f}`);
  }
  assert.ok(!packed.has('bridge-config.js'), 'bridge-config.js (khoa rieng may) khong duoc dong goi');
});
