#!/usr/bin/env node
// Builds the library, packs it, extracts the tarball, and installs/builds the
// extracted package against a throwaway consumer that resolves it the way a
// real `npm install` would (built `lib/` output via package.json `exports`,
// not the `src/` source-condition shortcut the example app uses).

import { execFileSync } from 'node:child_process';
import {
  mkdtempSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
const pkg = JSON.parse(
  readFileSync(path.join(rootDir, 'package.json'), 'utf8')
);

function run(command, args, options = {}) {
  return execFileSync(command, args, {
    cwd: rootDir,
    stdio: 'inherit',
    ...options,
  });
}

function capture(command, args, options = {}) {
  return execFileSync(command, args, {
    cwd: rootDir,
    encoding: 'utf8',
    ...options,
  });
}

function isDirectory(candidatePath) {
  try {
    return statSync(candidatePath).isDirectory();
  } catch {
    return false;
  }
}

function writeJsonFile(filePath, value) {
  writeFileSync(filePath, JSON.stringify(value, null, 2));
}

function buildLibrary() {
  console.log('== Building library ==');
  run('yarn', ['prepare']);
}

function packTarball(packDir) {
  console.log('\n== Packing tarball ==');
  mkdirSync(packDir);
  run('npm', ['pack', rootDir, '--pack-destination', packDir]);

  const tarballName = readdirSync(packDir).find((name) =>
    name.endsWith('.tgz')
  );
  if (!tarballName) {
    throw new Error('npm pack did not produce a .tgz file');
  }
  return path.join(packDir, tarballName);
}

function extractTarball(tarballPath, extractDir) {
  console.log('\n== Extracting tarball ==');
  mkdirSync(extractDir);
  run('tar', ['-xzf', tarballPath, '-C', extractDir]);

  const tarballEntries = capture('tar', ['-tzf', tarballPath])
    .trim()
    .split('\n')
    .sort();
  console.log(tarballEntries.map((entry) => `  ${entry}`).join('\n'));

  return path.join(extractDir, 'package');
}

function verifyRequiredPaths(packageRoot) {
  console.log('\n== Verifying required paths ==');
  const packedPkg = JSON.parse(
    readFileSync(path.join(packageRoot, 'package.json'), 'utf8')
  );

  const checks = [
    {
      label: 'package.json name matches',
      passed: packedPkg.name === pkg.name,
    },
    {
      label: 'ios/ present',
      passed: isDirectory(path.join(packageRoot, 'ios')),
    },
    {
      label: 'android/ present',
      passed: isDirectory(path.join(packageRoot, 'android')),
    },
    {
      label: 'lib/ present',
      passed: isDirectory(path.join(packageRoot, 'lib')),
    },
    {
      label: '*.podspec present',
      passed: readdirSync(packageRoot).some((name) =>
        name.endsWith('.podspec')
      ),
    },
  ];

  for (const { label, passed } of checks) {
    console.log(`  ${passed ? '✓' : '✗'} ${label}`);
  }
  if (checks.some(({ passed }) => !passed)) {
    throw new Error('Tarball is missing one or more required paths');
  }
}

function installIntoConsumer(tarballPath, consumerDir) {
  console.log('\n== Installing the packed tarball into a consumer ==');
  mkdirSync(consumerDir);
  writeJsonFile(path.join(consumerDir, 'package.json'), {
    name: 'verify-pack-consumer',
    private: true,
    version: '0.0.0',
  });
  run(
    'npm',
    [
      'install',
      tarballPath,
      '--no-save',
      '--omit=peer',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
    ],
    { cwd: consumerDir }
  );
}

function typecheckConsumer(consumerDir) {
  console.log('\n== Building a consumer that imports the package ==');
  const tsconfigPath = path.join(consumerDir, 'tsconfig.json');
  writeJsonFile(tsconfigPath, {
    compilerOptions: {
      moduleResolution: 'bundler',
      module: 'ESNext',
      target: 'ESNext',
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      types: [],
    },
    include: ['index.ts'],
  });
  writeFileSync(
    path.join(consumerDir, 'index.ts'),
    [
      `import { verifyFace } from '${pkg.name}';`,
      '',
      'const fn: typeof verifyFace = verifyFace;',
      'fn;',
      '',
    ].join('\n')
  );

  const repoTsc = path.join(
    rootDir,
    'node_modules',
    'typescript',
    'bin',
    'tsc'
  );
  run('node', [repoTsc, '--noEmit', '-p', tsconfigPath], { cwd: consumerDir });
}

function main() {
  const workDir = mkdtempSync(path.join(tmpdir(), 'verify-pack-'));

  try {
    buildLibrary();
    const tarballPath = packTarball(path.join(workDir, 'pack'));
    const packageRoot = extractTarball(
      tarballPath,
      path.join(workDir, 'extracted')
    );
    verifyRequiredPaths(packageRoot);

    const consumerDir = path.join(workDir, 'consumer');
    installIntoConsumer(tarballPath, consumerDir);
    typecheckConsumer(consumerDir);

    console.log('\n✓ Pack verification passed');
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

try {
  main();
} catch (error) {
  console.error(`\n✗ Pack verification failed: ${error.message}`);
  process.exitCode = 1;
}
