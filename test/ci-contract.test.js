import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const workflowPath = '.github/workflows/ci.yml';
const packagePath = 'package.json';
const releaseGates = [
  'npm run check',
  'npm run test:ci-contract',
  'npm run build',
  'npm test',
  'npm run smoke',
  'npm run demo:check-promo-claims',
  'npm run package:smoke',
];

function inspect(workflow, manifestText) {
  const manifest = JSON.parse(manifestText);
  const matrixMatch = workflow.match(/^\s*node-version:\s*\[([^\]]+)\]\s*$/m);
  const matrix = matrixMatch?.[1] ?? '';
  const versions = matrixMatch
    ? matrix.split(',').map((entry) => entry.trim()).map((entry) => entry.match(/^(?:['"](\d+)['"]|(\d+))$/)?.slice(1).find(Boolean) ?? null)
    : [];
  const validMatrix = versions.length > 0 && versions.every((version) => version !== null);
  const normalizedVersions = versions.filter(Boolean);
  const supportedRange = manifest.engines?.node?.match(/^>=(\d+)\s+<(\d+)$/)?.slice(1).map(Number) ?? [];
  const withinEngineRange = validMatrix && supportedRange.length === 2 && normalizedVersions.every((version) => Number(version) >= supportedRange[0] && Number(version) < supportedRange[1]);
  return {
    checkout: workflow.match(/^\s*- uses:\s*actions\/checkout@(v\d+)\s*$/m)?.[1] ?? null,
    setupNode: workflow.match(/^\s*- uses:\s*actions\/setup-node@(v\d+)\s*$/m)?.[1] ?? null,
    versions: normalizedVersions,
    validMatrix,
    withinEngineRange,
    usesMatrix: workflow.includes('${{ matrix.node-version }}'),
    installsCleanly: /^\s*- run:\s*npm ci\s*$/m.test(workflow),
    invokesReleaseCheck: /^\s*- run:\s*npm run release:check\s*$/m.test(workflow),
    definesReleaseCheck: typeof manifest.scripts?.['release:check'] === 'string',
    releaseCheckTestsContract: manifest.scripts?.['release:check']?.includes('npm run test:ci-contract') ?? false,
    releaseGates: manifest.scripts?.['release:check']?.split('&&').map((gate) => gate.trim()) ?? [],
  };
}

test('CI covers Node 22 through 24 and invokes the package release check', () => {
  const result = inspect(fs.readFileSync(workflowPath, 'utf8'), fs.readFileSync(packagePath, 'utf8'));
  assert.deepEqual(result.versions, ['22', '23', '24']);
  assert.equal(result.validMatrix, true);
  assert.equal(result.withinEngineRange, true);
  assert.equal(result.checkout, 'v5');
  assert.equal(result.setupNode, 'v5');
  assert.equal(result.usesMatrix, true);
  assert.equal(result.installsCleanly, true);
  assert.equal(result.invokesReleaseCheck, true);
  assert.equal(result.definesReleaseCheck, true);
  assert.equal(result.releaseCheckTestsContract, true);
  assert.deepEqual(result.releaseGates, releaseGates);
});

test('contract inspection detects workflow and release-script drift', () => {
  const workflow = fs.readFileSync(workflowPath, 'utf8');
  const manifest = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
  const serialized = JSON.stringify(manifest);
  assert.equal(inspect(workflow.replace("'22', '23', '24'", "'22', '23'"), serialized).withinEngineRange, true);
  assert.equal(inspect(workflow.replace("'22', '23', '24'", "'21', '24'"), serialized).withinEngineRange, false);
  assert.deepEqual(inspect(workflow.replace("'22', '23', '24'", '22, 23, 24'), serialized).versions, ['22', '23', '24']);
  assert.equal(inspect(workflow.replace("'22', '23', '24'", '22, 23, 24'), serialized).withinEngineRange, true);
  assert.equal(inspect(workflow.replace("'22', '23', '24'", '22, invalid'), serialized).validMatrix, false);
  assert.equal(inspect(workflow.replace("'22', '23', '24'", ''), serialized).withinEngineRange, false);
  assert.equal(inspect(workflow.replace('npm run release:check', 'npm test'), serialized).invokesReleaseCheck, false);
  assert.equal(inspect(workflow.replace('node-version: ${{ matrix.node-version }}', "node-version: '22'"), serialized).usesMatrix, false);
  assert.equal(inspect(workflow.replace('npm ci', 'npm install'), serialized).installsCleanly, false);
  assert.equal(inspect(workflow.replace('actions/checkout@v5', 'actions/checkout@v4'), serialized).checkout, 'v4');
  assert.equal(inspect(workflow.replace('actions/setup-node@v5', 'actions/setup-node@v4'), serialized).setupNode, 'v4');
  manifest.scripts['release:check'] = manifest.scripts['release:check'].replace('npm run test:ci-contract && ', '');
  assert.equal(inspect(workflow, JSON.stringify(manifest)).releaseCheckTestsContract, false);
  for (const gate of releaseGates) {
    const withoutGate = manifest.scripts['release:check'].replace(`${gate} && `, '').replace(` && ${gate}`, '');
    const changed = { ...manifest, scripts: { ...manifest.scripts, 'release:check': withoutGate } };
    assert.notDeepEqual(inspect(workflow, JSON.stringify(changed)).releaseGates, releaseGates);
  }
});
