import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const workflowPath = '.github/workflows/ci.yml';
const packagePath = 'package.json';

function inspect(workflow, manifestText) {
  const manifest = JSON.parse(manifestText);
  const matrix = workflow.match(/^\s*node-version:\s*\[([^\]]+)\]\s*$/m)?.[1] ?? '';
  const versions = [...matrix.matchAll(/['"](\d+)['"]/g)].map((match) => match[1]);
  return {
    checkout: workflow.match(/^\s*- uses:\s*actions\/checkout@(v\d+)\s*$/m)?.[1] ?? null,
    setupNode: workflow.match(/^\s*- uses:\s*actions\/setup-node@(v\d+)\s*$/m)?.[1] ?? null,
    versions,
    usesMatrix: workflow.includes('${{ matrix.node-version }}'),
    installsCleanly: /^\s*- run:\s*npm ci\s*$/m.test(workflow),
    invokesReleaseCheck: /^\s*- run:\s*npm run release:check\s*$/m.test(workflow),
    definesReleaseCheck: typeof manifest.scripts?.['release:check'] === 'string',
    releaseCheckTestsContract: manifest.scripts?.['release:check']?.includes('npm run test:ci-contract') ?? false,
  };
}

test('CI covers Node 22 and 24 and invokes the package release check', () => {
  const result = inspect(fs.readFileSync(workflowPath, 'utf8'), fs.readFileSync(packagePath, 'utf8'));
  assert.deepEqual(result.versions, ['22', '24']);
  assert.equal(result.checkout, 'v5');
  assert.equal(result.setupNode, 'v5');
  assert.equal(result.usesMatrix, true);
  assert.equal(result.installsCleanly, true);
  assert.equal(result.invokesReleaseCheck, true);
  assert.equal(result.definesReleaseCheck, true);
  assert.equal(result.releaseCheckTestsContract, true);
});

test('contract inspection detects workflow and release-script drift', () => {
  const workflow = fs.readFileSync(workflowPath, 'utf8');
  const manifest = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
  const serialized = JSON.stringify(manifest);
  assert.notDeepEqual(inspect(workflow.replace("'22', '24'", "'22', '23'"), serialized).versions, ['22', '24']);
  assert.equal(inspect(workflow.replace('npm run release:check', 'npm test'), serialized).invokesReleaseCheck, false);
  assert.equal(inspect(workflow.replace('node-version: ${{ matrix.node-version }}', "node-version: '22'"), serialized).usesMatrix, false);
  assert.equal(inspect(workflow.replace('npm ci', 'npm install'), serialized).installsCleanly, false);
  assert.equal(inspect(workflow.replace('actions/checkout@v5', 'actions/checkout@v4'), serialized).checkout, 'v4');
  assert.equal(inspect(workflow.replace('actions/setup-node@v5', 'actions/setup-node@v4'), serialized).setupNode, 'v4');
  manifest.scripts['release:check'] = manifest.scripts['release:check'].replace('npm run test:ci-contract && ', '');
  assert.equal(inspect(workflow, JSON.stringify(manifest)).releaseCheckTestsContract, false);
});
