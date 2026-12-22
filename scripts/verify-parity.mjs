import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

const fixturesRoot = path.join(repoRoot, 'spec/fixtures');
const validDir = path.join(fixturesRoot, 'valid');
const invalidDir = path.join(fixturesRoot, 'invalid');
const webEsmCorePath = path.join(repoRoot, 'packages/d-editor-web/dist/core/index.js');
const webCjsCorePath = path.join(repoRoot, 'packages/d-editor-web/dist/core/index.cjs');
const flutterPkgDir = path.join(repoRoot, 'packages/d-editor-flutter');

function listJsonFiles(dirPath) {
  return readdirSync(dirPath)
    .filter((entry) => entry.endsWith('.json'))
    .sort()
    .map((entry) => path.join(dirPath, entry));
}

function runWebFixtures(coreModule, label, validFiles, invalidFiles) {
  const validOutputs = {};
  for (const filePath of validFiles) {
    const name = path.basename(filePath);
    const raw = readFileSync(filePath, 'utf8');
    const doc = coreModule.deserializeDocument(raw);
    validOutputs[name] = coreModule.serializeDocument(doc);
  }

  const rejectedInvalid = [];
  for (const filePath of invalidFiles) {
    const name = path.basename(filePath);
    const raw = readFileSync(filePath, 'utf8');
    let rejected = false;
    try {
      coreModule.deserializeDocument(raw);
    } catch (error) {
      if (error instanceof coreModule.DocumentValidationError) {
        rejected = true;
      } else {
        throw new Error(`${label} threw unexpected error for "${name}": ${String(error)}`);
      }
    }
    if (!rejected) {
      throw new Error(`${label} failed to reject invalid fixture "${name}".`);
    }
    rejectedInvalid.push(name);
  }

  return { valid: validOutputs, rejectedInvalid };
}

function runDartFixtures() {
  const rawStdout = execFileSync(
    'dart',
    ['run', 'tool/roundtrip_fixtures.dart', fixturesRoot],
    {
      cwd: flutterPkgDir,
      encoding: 'utf8',
    },
  );
  return JSON.parse(rawStdout.trim());
}

async function main() {
  const validFiles = listJsonFiles(validDir);
  const invalidFiles = listJsonFiles(invalidDir);

  if (validFiles.length === 0 || invalidFiles.length === 0) {
    throw new Error('Expected non-empty spec/fixtures/valid and spec/fixtures/invalid directories.');
  }

  const webEsmCore = await import(pathToFileURL(webEsmCorePath).href);
  const require = createRequire(import.meta.url);
  const webCjsCore = require(webCjsCorePath);

  const esmResult = runWebFixtures(webEsmCore, 'd-editor-web (ESM)', validFiles, invalidFiles);
  const cjsResult = runWebFixtures(webCjsCore, 'd-editor-web (CJS)', validFiles, invalidFiles);
  const dartResult = runDartFixtures();

  for (const filePath of validFiles) {
    const name = path.basename(filePath);
    const esmOut = esmResult.valid[name];
    const cjsOut = cjsResult.valid[name];
    const dartOut = dartResult.valid[name];

    if (esmOut !== cjsOut) {
      throw new Error(
        `ESM/CJS mismatch for "${name}":\n  ESM: ${esmOut}\n  CJS: ${cjsOut}`,
      );
    }
    if (esmOut !== dartOut) {
      throw new Error(
        `Web/Flutter canonical JSON parity mismatch for "${name}":\n  Web:     ${esmOut}\n  Flutter: ${dartOut}`,
      );
    }
  }

  const expectedInvalidNames = invalidFiles.map((f) => path.basename(f));
  for (const [label, result] of [
    ['d-editor-web (ESM)', esmResult],
    ['d-editor-web (CJS)', cjsResult],
    ['d-editor-flutter (Dart)', dartResult],
  ]) {
    if (JSON.stringify(result.rejectedInvalid) !== JSON.stringify(expectedInvalidNames)) {
      throw new Error(
        `${label} rejected fixture list mismatch.\n  Expected: ${JSON.stringify(expectedInvalidNames)}\n  Actual:   ${JSON.stringify(result.rejectedInvalid)}`,
      );
    }
  }

  console.log(
    `Parity verified: ${validFiles.length} valid fixture(s) matched byte-for-byte across Web (ESM + CJS) and Flutter (Dart); ${invalidFiles.length} invalid fixture(s) rejected by all targets.`,
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
