import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { prepareSprite, releaseSpriteHold } from '../src/provider.mjs';

const recorder = (exitStatus = 0) => {
  const calls = [];
  return { calls, async request(method, path, body, options) {
    calls.push({ method, path, body, options });
    return [{ type: 'exec_status' }, { type: 'exec', exit_status: exitStatus }];
  } };
};

test('preparation sends the script through exec arguments with a remote timeout and no Amp credentials', async () => {
  const api = recorder();
  const identity = { provider: 'test', org: 'test-org', orbId: 'amp-T-test', name: 'test-name', spriteId: 'sprite-1', generation: 'generation-1', threadID: 'T-test' };
  await prepareSprite({ org: 'test-org', name: 'test-name', token: 'sprite-test-secret',
    orbToken: 'orb-test-secret', binaryUrl: 'https://example.com/amp', binarySha: 'a'.repeat(64), identity }, api);
  const [{ method, path, body, options }] = api.calls;
  assert.equal(method, 'POST');
  assert.equal(path, '/sprites/test-name/exec');
  assert.ok(body.argv.includes('220s'));
  assert.ok(body.timeout_ms > 220_000 && options.timeout > body.timeout_ms);
  assert.equal(body.env, undefined);
  // Exec rejects arguments longer than about 8 KiB.
  assert.ok(body.argv.every(v => v.length <= 8000));
  const wrapper = body.argv.indexOf('-c');
  // Run the wrapper locally with a stand-in for bash -se to recover the script and its arguments.
  const reassembled = execFileSync('bash', ['-c', body.argv[wrapper + 1].replace('bash -se --', 'cat; printf "\\n%s %s" '), ...body.argv.slice(wrapper + 2)], { encoding: 'utf8', maxBuffer: 1 << 20 });
  assert.ok(reassembled.endsWith(`\nhttps://example.com/amp ${'a'.repeat(64)}`));
  assert.ok(reassembled.includes('sha256sum --check --status'));
  assert.ok(reassembled.includes(Buffer.from(JSON.stringify(identity)).toString('base64')));
  assert.ok(reassembled.includes('/etc/amp-orb-identity.json'));
  assert.ok(reassembled.includes('/home/user/.config/amp/skills/sprite-connectors/SKILL.md'));
  assert.ok(reassembled.includes('http://sprite.internal/v1/gateway/list'));
  assert.ok(!JSON.stringify(body).includes('secret'));
  assert.ok(!reassembled.includes('secret'));
});

test('a nonzero exit fails preparation and hold release', async () => {
  const config = { name: 'name', binaryUrl: 'https://example.com/amp', binarySha: 'a'.repeat(64) };
  await assert.rejects(prepareSprite(config, recorder(1)), /Sprite preparation failed/);
  await assert.rejects(releaseSpriteHold(config, recorder(2)), /hold release failed/);
  const api = recorder();
  await releaseSpriteHold(config, api);
  assert.deepEqual(api.calls[0].body.argv.slice(-3), ['/.sprite/bin/sprite-env', 'keep-awake', '--release']);
});
