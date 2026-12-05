import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { execFileSync, spawnSync } from 'child_process';
import { inspectRepo, generateContent, checkClaims } from '../src/index.js';
const repo = 'examples/sample-content-repo';
const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const fixtureRepo = fileURLToPath(new URL('../examples/sample-content-repo', import.meta.url));
const prd = fileURLToPath(new URL('../docs/PRD.md', import.meta.url));
const libraryApis = { inspectRepo, generateContent };
test('inspects README and package metadata', () => { const facts=inspectRepo(repo); assert.equal(facts.name,'sample-tool'); assert.ok(facts.bullets.length >= 2); });
test('normalizes README link bullets into readable capability text', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-to-content-links-'));
  try {
    fs.writeFileSync(path.join(cwd, 'README.md'), '# Linked\n\n- [examples/content-sweep-demo.md](examples/content-sweep-demo.md) walks through a demo\n');
    const result = generateContent(cwd, ['posts', 'launch-notes']);
    assert.deepEqual(result.facts.bullets, ['examples/content-sweep-demo.md walks through a demo']);
    assert.match(result.outputs.posts, /examples\/content-sweep-demo\.md walks through a demo/);
    assert.doesNotMatch(result.outputs.posts, /\]\(/);
  } finally { fs.rmSync(cwd, { recursive: true, force: true }); }
});
test('generates requested formats plus evidence map', () => { const r=generateContent(repo,['posts','launch-notes']); assert.match(r.outputs.posts,/sample-tool/); assert.ok(r.outputs['evidence.json']); });
test('claim checker accepts evidence-backed lines', () => { const r=generateContent(repo,['launch-notes']); const evidence=JSON.parse(r.outputs['evidence.json']).evidence; assert.equal(checkClaims(r.outputs['launch-notes'], evidence).ok, true); });
test('claim checker rejects unsupported copy', () => { const result=checkClaims('Fastest platform in the world with SOC2 compliance', []); assert.equal(result.ok,false); });
test('claim checker rejects short unsupported promotional claims', () => {
  const claims = ['Enterprise ready', 'SOC 2 certified', 'Guaranteed uptime'];
  assert.deepEqual(checkClaims(claims.join('\n'), []), { ok: false, missing: claims });
});
test('claim checker rejects lines that are only substrings of evidence', () => {
  const evidence = [{ claim: 'Generate evidence-grounded launch content from local repository facts' }];
  const claims = ['local', 'content', 'evidence-grounded launch'];
  assert.deepEqual(checkClaims(claims.join('\n'), evidence), { ok: false, missing: claims });
});
test('claim checker accepts complete short and long evidence claims', () => {
  const evidence = [
    { claim: 'sample-tool' },
    { claim: 'Generate evidence-grounded launch content from local repository facts' }
  ];
  const claims = [
    'Here is sample-tool.',
    'Generate evidence-grounded launch content from local repository facts'
  ];
  assert.deepEqual(checkClaims(claims.join('\n'), evidence), { ok: true, missing: [] });
});
test('claim checker rejects unsupported facts appended to supported identifiers', () => {
  const claim = 'sample-tool is SOC 2 certified and guarantees 100% uptime';
  assert.deepEqual(checkClaims(claim, [{ claim: 'sample-tool', source: 'package.json' }]), {
    ok: false,
    missing: [claim]
  });
});
test('claim checker accepts generated evidence-backed wrapper lines', () => {
  const result = generateContent(repo, ['posts', 'video-script', 'launch-notes', 'changelog']);
  const evidence = JSON.parse(result.outputs['evidence.json']).evidence;
  const generatedClaims = [
    result.outputs.posts,
    result.outputs['video-script'].split('\n')[0],
    result.outputs['launch-notes'],
    result.outputs.changelog
  ].join('\n');
  assert.deepEqual(checkClaims(generatedClaims, evidence), { ok: true, missing: [] });
});
test('claim checker ignores blank lines and marker-only Markdown structure', () => {
  const markdown = ['#', '##   ', '-', '*', '+', '1.', '2)', '---', '***', '___', '', '   '].join('\n');
  assert.deepEqual(checkClaims(markdown, []), { ok: true, missing: [] });
});
test('cli writes artifacts', () => { fs.rmSync('tmp-content',{recursive:true,force:true}); execFileSync('node',['src/cli.js',repo,'--format','posts','--out','tmp-content'],{encoding:'utf8'}); assert.ok(fs.existsSync('tmp-content/posts.md')); fs.rmSync('tmp-content',{recursive:true,force:true}); });
test('cli prints artifacts without writing when --out is omitted', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-to-content-cli-'));
  try {
    const stdout = execFileSync('node', [cli, fixtureRepo, '--format', 'posts'], { cwd, encoding: 'utf8' });
    const outputs = JSON.parse(stdout);
    assert.match(outputs.posts, /sample-tool/);
    assert.ok(outputs['evidence.json']);
    assert.deepEqual(fs.readdirSync(cwd), []);
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
test('library generates self-checkable posts for README-only sparse metadata', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-to-content-sparse-'));
  try {
    fs.writeFileSync(path.join(cwd, 'README.md'), '# Minimal\n');
    const result = generateContent(cwd, ['posts']);
    const evidence = JSON.parse(result.outputs['evidence.json']).evidence;

    assert.equal(result.outputs.posts, 'Here is Minimal.');
    assert.doesNotMatch(result.outputs.posts, /Built around .*:\s*$/m);
    assert.doesNotMatch(result.outputs.posts, /What it does:\s*$/m);
    assert.deepEqual(checkClaims(result.outputs.posts, evidence), { ok: true, missing: [] });
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
test('cli generates self-checkable posts for README-only sparse metadata', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-to-content-sparse-cli-'));
  try {
    fs.writeFileSync(path.join(cwd, 'README.md'), '# Minimal CLI\n');
    const generated = spawnSync('node', [cli, cwd, '--format', 'posts'], { encoding: 'utf8' });
    const outputs = JSON.parse(generated.stdout);
    const evidence = JSON.parse(outputs['evidence.json']).evidence;

    assert.equal(generated.status, 0);
    assert.equal(outputs.posts, 'Here is Minimal CLI.');
    assert.deepEqual(checkClaims(outputs.posts, evidence), { ok: true, missing: [] });
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
test('cli quietly analyzes a directory without Git history', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-to-content-non-git-'));
  try {
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ name: 'archive-copy' }));
    const result = spawnSync('node', [cli, cwd, '--format', 'changelog'], { encoding: 'utf8' });
    assert.equal(result.status, 0);
    assert.equal(result.stderr, '');
    assert.deepEqual(JSON.parse(result.stdout).changelog, 'Recent commits:');
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
test('library APIs support an empty directory', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-to-content-empty-'));
  try {
    assert.equal(inspectRepo(cwd).name, path.basename(cwd));
    const result = generateContent(cwd, ['video-script']);
    assert.ok(result.outputs['evidence.json']);
    assert.equal(result.outputs['video-script'], `Hook: Here is ${path.basename(cwd)}.`);
    assert.doesNotMatch(result.outputs['video-script'], /README|smoke command|Proof:\s*cite\s*\./);
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
test('video script preserves directions backed by repository files and a smoke script', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-to-content-video-evidence-'));
  try {
    fs.writeFileSync(path.join(cwd, 'README.md'), '# Demonstrable Tool\n');
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({
      name: 'demonstrable-tool',
      scripts: { smoke: 'node scripts/smoke.js' }
    }));

    const result = generateContent(cwd, ['video-script']);
    assert.equal(result.outputs['video-script'], [
      'Hook: Here is demonstrable-tool.',
      'Show: open the README and run npm run smoke.',
      'Proof: cite README.md, package.json.'
    ].join('\n'));
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
test('library APIs ignore malformed package metadata and report a warning', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-to-content-malformed-package-'));
  try {
    fs.writeFileSync(path.join(cwd, 'README.md'), '# README Tool\n\n- README-backed description');
    fs.writeFileSync(path.join(cwd, 'package.json'), '{ invalid json');
    const result = generateContent(cwd, ['posts']);
    const evidence = JSON.parse(result.outputs['evidence.json']).evidence;

    assert.equal(result.facts.name, 'README Tool');
    assert.equal(result.facts.description, 'README-backed description');
    assert.deepEqual(result.facts.files, ['README.md']);
    assert.deepEqual(result.facts.warnings, ['Ignored invalid package.json: malformed JSON']);
    assert.doesNotMatch(JSON.stringify(evidence), /package\.json/);
    assert.deepEqual(evidence.slice(0, 2), [
      { claim: 'README Tool', source: 'README.md' },
      { claim: 'README-backed description', source: 'README.md' }
    ]);
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
test('cli succeeds with malformed package metadata and prints its diagnostic', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-to-content-malformed-package-'));
  try {
    fs.writeFileSync(path.join(cwd, 'README.md'), '# CLI README Tool\n\n- CLI README description');
    fs.writeFileSync(path.join(cwd, 'package.json'), '{ invalid json');
    const result = spawnSync('node', [cli, cwd, '--format', 'posts'], { encoding: 'utf8' });
    const outputs = JSON.parse(result.stdout);
    const evidence = JSON.parse(outputs['evidence.json']).evidence;

    assert.equal(result.status, 0);
    assert.equal(result.stderr, 'Warning: Ignored invalid package.json: malformed JSON\n');
    assert.match(outputs.posts, /CLI README Tool: CLI README description/);
    assert.doesNotMatch(JSON.stringify(evidence), /package\.json/);
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
for (const [targetClass, createTarget, message] of [
  ['nonexistent target', cwd => path.join(cwd, 'missing'), target => `Repository target does not exist: ${target}`],
  ['non-directory target', cwd => { const target = path.join(cwd, 'README.md'); fs.writeFileSync(target, '# Not a repository'); return target; }, target => `Repository target is not a directory: ${target}`]
]) {
  test(`library APIs reject a ${targetClass}`, () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-to-content-target-'));
    try {
      const target = createTarget(cwd);
      for (const [name, api] of Object.entries(libraryApis)) {
        assert.throws(() => api(target), { message: message(target) }, name);
      }
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  });
  test(`cli rejects a ${targetClass}`, () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-to-content-target-'));
    try {
      const target = createTarget(cwd);
      const result = spawnSync('node', [cli, target, '--format', 'posts'], { encoding: 'utf8' });
      assert.equal(result.status, 1);
      assert.equal(result.stdout, '');
      assert.equal(result.stderr, `${message(target)}\n`);
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  });
}
test('inspection preserves Git history when it is available', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-to-content-git-'));
  try {
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ name: 'git-fixture' }));
    execFileSync('git', ['init', '--quiet'], { cwd });
    execFileSync('git', ['config', 'user.name', 'Test Fixture'], { cwd });
    execFileSync('git', ['config', 'user.email', 'fixture@example.invalid'], { cwd });
    execFileSync('git', ['add', 'package.json'], { cwd });
    execFileSync('git', ['commit', '--quiet', '-m', 'fixture history'], { cwd });
    assert.match(inspectRepo(cwd).gitLog[0], /fixture history$/);
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
test('cli writes only to an explicit output directory', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-to-content-cli-'));
  try {
    const result = spawnSync('node', [cli, fixtureRepo, '--format', 'posts', '--out', 'content'], { cwd, encoding: 'utf8' });
    assert.equal(result.status, 0);
    assert.equal(result.stdout, '');
    assert.deepEqual(fs.readdirSync(cwd), ['content']);
    assert.deepEqual(fs.readdirSync(path.join(cwd, 'content')).sort(), ['evidence.json', 'posts.md']);
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
for (const [name, args, message] of [
  ['unsupported format', [fixtureRepo, '--format', 'bogus'], 'Unsupported format: bogus'],
  ['duplicate format', [fixtureRepo, '--format', 'posts', '--format', 'posts'], 'Duplicate format: posts'],
  ['duplicate distinct format', [fixtureRepo, '--format', 'posts', '--format', 'changelog', '--format', 'posts'], 'Duplicate format: posts'],
  ['missing format value', [fixtureRepo, '--format'], 'Missing value for --format'],
  ['missing output value', [fixtureRepo, '--out'], 'Missing value for --out'],
  ['option as output value', [fixtureRepo, '--out', '--format', 'posts'], 'Missing value for --out'],
  ['unknown option', [fixtureRepo, '--verbose'], 'Unknown option: --verbose']
]) {
  test(`cli rejects ${name}`, () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-to-content-cli-'));
    try {
      const result = spawnSync('node', [cli, ...args], { cwd, encoding: 'utf8' });
      assert.equal(result.status, 1);
      assert.match(result.stderr, new RegExp(message));
      assert.deepEqual(fs.readdirSync(cwd), []);
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  });
}
test('cli check-claims exits nonzero for unsupported claims', () => { fs.writeFileSync('tmp-claim.md','Unverified enterprise claim'); fs.writeFileSync('tmp-evidence.json',JSON.stringify({evidence:[]})); const r=spawnSync('node',['src/cli.js','--check-claims','tmp-claim.md','tmp-evidence.json'],{encoding:'utf8'}); assert.equal(r.status,2); fs.rmSync('tmp-claim.md'); fs.rmSync('tmp-evidence.json'); });
test('cli check-claims rejects non-array evidence with a clear input error', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-to-content-claims-'));
  try {
    fs.writeFileSync(path.join(cwd, 'claim.md'), 'Enterprise ready');
    fs.writeFileSync(path.join(cwd, 'evidence.json'), JSON.stringify({ evidence: { claim: 'enterprise' } }));
    const result = spawnSync('node', [cli, '--check-claims', 'claim.md', 'evidence.json'], { cwd, encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Evidence file "evidence" must be an array/);
    assert.equal(result.stdout, '');
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
test('cli check-claims exits 2 for a short unsupported claim', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-to-content-claims-'));
  try {
    fs.writeFileSync(path.join(cwd, 'claim.md'), 'Enterprise ready');
    fs.writeFileSync(path.join(cwd, 'evidence.json'), JSON.stringify({ evidence: [] }));
    const result = spawnSync('node', [cli, '--check-claims', 'claim.md', 'evidence.json'], { cwd, encoding: 'utf8' });
    assert.equal(result.status, 2);
    assert.deepEqual(JSON.parse(result.stdout), { ok: false, missing: ['Enterprise ready'] });
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
test('PRD claim-check example matches the CLI and succeeds', () => {
  const markdown = fs.readFileSync(prd, 'utf8');
  const command = markdown.match(/^repo-to-content --check-claims (\S+) (\S+)$/m);
  assert.ok(command, 'PRD must document the two-file top-level claim-check command');

  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-to-content-prd-'));
  try {
    for (const relativePath of command.slice(1)) {
      fs.mkdirSync(path.dirname(path.join(cwd, relativePath)), { recursive: true });
    }
    fs.writeFileSync(path.join(cwd, command[1]), 'Evidence-backed claim');
    fs.writeFileSync(path.join(cwd, command[2]), JSON.stringify({
      evidence: [{ claim: 'Evidence-backed claim', source: 'fixture' }]
    }));

    const result = spawnSync('node', [cli, '--check-claims', ...command.slice(1)], { cwd, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), { ok: true, missing: [] });
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
test('ignores scanned metadata symlinked outside the repository', () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-to-content-'));
  const repoPath = path.join(parent, 'repo');
  const externalPath = path.join(parent, 'external');
  fs.mkdirSync(repoPath);
  fs.mkdirSync(externalPath);
  const metadata = {
    'README.md': '# Private\n- PRIVATE_EXTERNAL_README',
    'package.json': JSON.stringify({ name: 'PRIVATE_EXTERNAL_PACKAGE', description: 'PRIVATE_EXTERNAL_DESCRIPTION' }),
    'CHANGELOG.md': 'PRIVATE_EXTERNAL_CHANGELOG'
  };
  try {
    for (const [name, contents] of Object.entries(metadata)) {
      const externalFile = path.join(externalPath, name);
      fs.writeFileSync(externalFile, contents);
      fs.symlinkSync(externalFile, path.join(repoPath, name));
    }
    const result = generateContent(repoPath);
    const serialized = JSON.stringify(result);
    assert.deepEqual(result.facts.files, []);
    assert.doesNotMatch(serialized, /PRIVATE_EXTERNAL_/);
  } finally {
    fs.rmSync(parent, { recursive: true, force: true });
  }
});
test('bounds Markdown traversal depth and file count deterministically', () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-to-content-bounds-'));
  const repoPath = path.join(parent, 'repo');
  const docs = path.join(repoPath, 'docs');
  fs.mkdirSync(docs, { recursive: true });
  try {
    for (let i = 0; i < 1005; i++) fs.writeFileSync(path.join(docs, `file-${String(i).padStart(4, '0')}.md`), `# ${i}`);
    const deep = path.join(docs, ...Array.from({ length: 34 }, (_, i) => `level-${i}`));
    fs.mkdirSync(deep, { recursive: true });
    fs.writeFileSync(path.join(deep, 'too-deep.md'), '# too deep');
    const first = generateContent(repoPath).facts.files.filter(name => name.endsWith('.md'));
    const second = generateContent(repoPath).facts.files.filter(name => name.endsWith('.md'));
    assert.equal(first.length, 1000);
    assert.deepEqual(first, second);
    assert.ok(first.every(name => fs.realpathSync(path.join(repoPath, name)).startsWith(`${fs.realpathSync(repoPath)}${path.sep}`)));
    assert.ok(!first.some(name => name.endsWith('too-deep.md')));
  } finally { fs.rmSync(parent, { recursive: true, force: true }); }
});
test('includes nested docs and tests Markdown as contained evidence', () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-to-content-nested-'));
  const repoPath = path.join(parent, 'repo');
  const outside = path.join(parent, 'outside');
  fs.mkdirSync(path.join(repoPath, 'docs', 'guide'), { recursive: true });
  fs.mkdirSync(path.join(repoPath, 'tests'), { recursive: true });
  fs.mkdirSync(outside);
  fs.mkdirSync(path.join(outside, 'nested'));
  fs.writeFileSync(path.join(repoPath, 'docs', 'guide', 'API.md'), '# API evidence');
  fs.writeFileSync(path.join(repoPath, 'tests', 'behavior.md'), '# Test evidence');
  fs.writeFileSync(path.join(outside, 'secret.md'), '# External evidence');
  fs.writeFileSync(path.join(outside, 'nested', 'secret.md'), '# Nested external evidence');
  fs.mkdirSync(path.join(repoPath, 'docs', 'local'));
  fs.writeFileSync(path.join(repoPath, 'docs', 'local', 'contained.md'), '# Contained evidence');
  fs.symlinkSync(path.join(outside, 'secret.md'), path.join(repoPath, 'docs', 'external.md'));
  fs.symlinkSync(outside, path.join(repoPath, 'docs', 'external-dir'));
  fs.symlinkSync(outside, path.join(repoPath, 'tests', 'external-dir'));
  fs.symlinkSync(path.join(outside, 'nested'), path.join(repoPath, 'docs', 'guide', 'nested-external'));
  fs.symlinkSync(path.join(outside, 'nested'), path.join(repoPath, 'tests', 'nested-external'));
  try {
    const result = generateContent(repoPath, ['video-script']);
    const cited = result.facts.files.filter(name => name.endsWith('.md'));
    assert.ok(cited.includes(path.join('docs', 'guide', 'API.md')));
    assert.ok(cited.includes(path.join('tests', 'behavior.md')));
    assert.ok(cited.includes(path.join('docs', 'local', 'contained.md')));
    assert.ok(cited.every(name => fs.realpathSync(path.join(repoPath, name)).startsWith(`${fs.realpathSync(repoPath)}${path.sep}`)));
    assert.ok(!cited.some(name => name.includes('external')));
    assert.doesNotMatch(JSON.stringify(result), /External evidence/);
    assert.match(result.outputs['video-script'], /docs[\\/]guide[\\/]API\.md/);
    assert.match(result.outputs['video-script'], /docs[\\/]local[\\/]contained\.md/);
    assert.match(result.outputs['video-script'], /tests[\\/]behavior\.md/);
  } finally { fs.rmSync(parent, { recursive: true, force: true }); }
});

test('inspection reads Git history from the canonical target of a repository symlink', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-to-content-symlink-'));
  const scanned = path.join(cwd, 'scanned');
  const parent = path.join(cwd, 'parent');
  fs.mkdirSync(scanned);
  fs.mkdirSync(parent);
  try {
    fs.writeFileSync(path.join(scanned, 'package.json'), JSON.stringify({ name: 'scanned-repo' }));
    fs.writeFileSync(path.join(parent, 'package.json'), JSON.stringify({ name: 'parent-repo' }));
    for (const dir of [scanned, parent]) {
      execFileSync('git', ['init', '--quiet'], { cwd: dir });
      execFileSync('git', ['config', 'user.name', 'Test Fixture'], { cwd: dir });
      execFileSync('git', ['config', 'user.email', 'fixture@example.invalid'], { cwd: dir });
      execFileSync('git', ['add', 'package.json'], { cwd: dir });
    }
    execFileSync('git', ['commit', '--quiet', '-m', 'scanned repository history'], { cwd: scanned });
    execFileSync('git', ['commit', '--quiet', '-m', 'parent repository history'], { cwd: parent });
    const link = path.join(parent, 'linked-repository');
    fs.symlinkSync(scanned, link, 'dir');

    const result = inspectRepo(link);
    assert.match(result.gitLog[0], /scanned repository history$/);
    assert.doesNotMatch(result.gitLog.join('\n'), /parent repository history/);
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
