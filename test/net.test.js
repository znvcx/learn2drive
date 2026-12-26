import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'l2d-net-'));
process.env.DATA_DIR ||= tmpDir;
process.env.APP_SECRET ||= '0123456789abcdef0123456789abcdef';

const { isPrivateIp, assertPublicUrl } = await import('../src/lib/net.js');

after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('isPrivateIp : bloque les adresses privées, réservées ou invalides et accepte les adresses publiques', () => {
  for (const ip of [
    '127.0.0.1',
    '10.0.0.1',
    '172.16.0.1',
    '172.31.255.254',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '224.0.0.1',
    '::1',
    '::',
    'fe80::1',
    'fc00::1',
    '::ffff:127.0.0.1',
    '64:ff9b::1',
    '2001::1',
    '2002::1',
    'pas-une-ip',
  ]) {
    assert.equal(isPrivateIp(ip), true, ip);
  }

  for (const ip of ['8.8.8.8', '1.1.1.1', '172.32.0.1', '192.167.1.1', '2606:4700:4700::1111']) {
    assert.equal(isPrivateIp(ip), false, ip);
  }
});

test('assertPublicUrl : valide le protocole, refuse les adresses privées et impose https en public', async () => {
  await assert.rejects(() => assertPublicUrl('pas une url', false), { status: 400 });
  await assert.rejects(() => assertPublicUrl('file:///etc/passwd', false), { status: 400 });
  await assert.rejects(() => assertPublicUrl('ftp://8.8.8.8/modele', false), { status: 400 });

  await assert.rejects(() => assertPublicUrl('http://127.0.0.1:8080/v1', false), {
    status: 400,
    message: /réseau local/,
  });
  await assert.rejects(() => assertPublicUrl('https://127.0.0.1/v1', false), {
    status: 400,
    message: /réseau local/,
  });
  await assert.rejects(() => assertPublicUrl('https://[::1]/v1', false), {
    status: 400,
    message: /réseau local/,
  });
  await assert.rejects(() => assertPublicUrl('http://8.8.8.8/v1', false), {
    status: 400,
    message: /https:\/\//,
  });

  const okPublic = await assertPublicUrl('https://8.8.8.8/v1', false);
  assert.equal(okPublic.href, 'https://8.8.8.8/v1');

  const okLocal = await assertPublicUrl('http://127.0.0.1:11434/v1', true);
  assert.equal(okLocal.href, 'http://127.0.0.1:11434/v1');

  await assert.rejects(() => assertPublicUrl('http://8.8.8.8/v1', true), {
    status: 400,
    message: /https:\/\//,
  });
});
