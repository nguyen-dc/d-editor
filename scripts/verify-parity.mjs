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
const clipboardCasesPath = path.join(fixturesRoot, 'clipboard/cases.v1.json');
const historyCasesPath = path.join(fixturesRoot, 'history/cases.v1.json');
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

  const clipboardCases = JSON.parse(readFileSync(clipboardCasesPath, 'utf8'));
  const clipboardOutputs = {};

  for (const item of clipboardCases.fragmentCases) {
    const fragment = coreModule.createClipboardFragment(item.blocks);
    const serialized = coreModule.serializeClipboardFragment(fragment);
    const html = coreModule.blocksToHtml(fragment.blocks);
    const extracted = coreModule.extractClipboardFragmentFromHtml(html);
    if (!extracted) {
      throw new Error(`${label} failed to extract clipboard fragment from HTML for "${item.name}".`);
    }
    clipboardOutputs[`fragment:${item.name}`] = JSON.stringify({
      serialized,
      extracted: coreModule.serializeClipboardFragment(extracted),
      html,
      plainText: coreModule.blocksToPlainText(fragment.blocks),
    });
  }

  for (const item of clipboardCases.plainTextCases) {
    const parsed = coreModule.parsePlainTextToBlocks(item.input, {
      enableMarkdown: item.enableMarkdown,
    });
    const doc = coreModule.createEmptyDocument('doc_clip_parity');
    const pasted = coreModule.pasteBlocksAtSelection(
      doc,
      { kind: 'empty', index: 0 },
      parsed.blocks,
    );
    clipboardOutputs[`plainText:${item.name}`] = JSON.stringify({
      detectedMarkdown: parsed.detectedMarkdown,
      truncated: parsed.truncated,
      doc: coreModule.serializeDocument(pasted.document),
      focusBlockId: pasted.focusBlockId,
      caretOffset: pasted.caretOffset,
    });
  }

  for (const item of clipboardCases.htmlCases ?? []) {
    const parsed = coreModule.parseHtmlToBlocks(item.html, {
      allowDataUriImageUpload: item.allowDataUriImageUpload,
      allowRemoteImageImport: item.allowRemoteImageImport,
    });
    const doc = coreModule.createEmptyDocument('doc_html_parity');
    const pasted = coreModule.pasteBlocksAtSelection(
      doc,
      { kind: 'empty', index: 0 },
      parsed.blocks,
    );
    clipboardOutputs[`html:${item.name}`] = JSON.stringify({
      fromEditorFragment: parsed.fromEditorFragment,
      hasStructuredHtml: parsed.hasStructuredHtml,
      skippedImageCount: parsed.skippedImageCount,
      truncated: parsed.truncated,
      pendingImages: parsed.pendingImages,
      doc: coreModule.serializeDocument(pasted.document),
      pastedBlockIds: pasted.pastedBlockIds,
      focusBlockId: pasted.focusBlockId,
      caretOffset: pasted.caretOffset,
    });
  }

  const historyCases = JSON.parse(readFileSync(historyCasesPath, 'utf8'));
  const historyOutputs = {};

  for (const item of historyCases.cases ?? []) {
    let state = coreModule.createDocumentHistory(
      coreModule.parseDocument(item.initialDocument),
      {
        maxEntries: item.maxEntries,
        coalesceMs: item.coalesceMs,
        selection: item.initialSelection ?? null,
      },
    );
    const trace = [];
    for (const step of item.steps) {
      let changed = null;
      switch (step.op) {
        case 'record': {
          const opts = {
            coalesceKey: step.coalesceKey ?? null,
            timestampMs: step.timestampMs ?? 0,
            forceNewEntry: step.forceNewEntry ?? false,
          };
          if (Object.prototype.hasOwnProperty.call(step, 'selectionBefore')) {
            opts.selectionBefore = step.selectionBefore;
          }
          if (Object.prototype.hasOwnProperty.call(step, 'selectionAfter')) {
            opts.selectionAfter = step.selectionAfter;
          }
          state = coreModule.recordHistoryChange(
            state,
            coreModule.parseDocument(step.document),
            opts,
          );
          break;
        }
        case 'replacePresent': {
          const opts = {};
          if (Object.prototype.hasOwnProperty.call(step, 'selection')) {
            opts.selection = step.selection;
          }
          if (Object.prototype.hasOwnProperty.call(step, 'coalesceKey')) {
            opts.coalesceKey = step.coalesceKey;
          }
          if (step.timestampMs !== undefined) {
            opts.timestampMs = step.timestampMs;
          }
          state = coreModule.replaceHistoryPresent(
            state,
            coreModule.parseDocument(step.document),
            opts,
          );
          break;
        }
        case 'barrier':
          state = coreModule.commitHistoryBarrier(state);
          break;
        case 'undo': {
          const res = coreModule.undoHistory(state);
          state = res.state;
          changed = res.changed;
          break;
        }
        case 'redo': {
          const res = coreModule.redoHistory(state);
          state = res.state;
          changed = res.changed;
          break;
        }
        case 'clear': {
          const opts = {};
          if (step.document !== undefined) {
            opts.document = coreModule.parseDocument(step.document);
          }
          if (Object.prototype.hasOwnProperty.call(step, 'selection')) {
            opts.selection = step.selection;
          }
          state = coreModule.clearDocumentHistory(state, opts);
          break;
        }
        case 'updateConfig':
          state = coreModule.updateHistoryConfig(state, {
            maxEntries: step.maxEntries,
            coalesceMs: step.coalesceMs,
          });
          break;
        default:
          throw new Error(`Unsupported history op "${step.op}" in "${item.name}".`);
      }
      trace.push({
        op: step.op,
        changed,
        status: coreModule.getHistoryStatus(state),
        doc: coreModule.serializeDocument(state.present.document),
        selection: state.present.selection,
      });
    }
    historyOutputs[item.name] = JSON.stringify(trace);
  }

  return {
    valid: validOutputs,
    rejectedInvalid,
    clipboard: clipboardOutputs,
    history: historyOutputs,
  };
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

  for (const key of Object.keys(esmResult.clipboard).sort()) {
    const esmOut = esmResult.clipboard[key];
    const cjsOut = cjsResult.clipboard[key];
    const dartOut = dartResult.clipboard[key];

    if (esmOut !== cjsOut) {
      throw new Error(
        `ESM/CJS clipboard parity mismatch for "${key}":\n  ESM: ${esmOut}\n  CJS: ${cjsOut}`,
      );
    }
    if (esmOut !== dartOut) {
      throw new Error(
        `Web/Flutter clipboard parity mismatch for "${key}":\n  Web:     ${esmOut}\n  Flutter: ${dartOut}`,
      );
    }
  }

  for (const key of Object.keys(esmResult.history).sort()) {
    const esmOut = esmResult.history[key];
    const cjsOut = cjsResult.history[key];
    const dartOut = dartResult.history[key];

    if (esmOut !== cjsOut) {
      throw new Error(
        `ESM/CJS history parity mismatch for "${key}":\n  ESM: ${esmOut}\n  CJS: ${cjsOut}`,
      );
    }
    if (esmOut !== dartOut) {
      throw new Error(
        `Web/Flutter history parity mismatch for "${key}":\n  Web:     ${esmOut}\n  Flutter: ${dartOut}`,
      );
    }
  }

  console.log(
    `Parity verified: ${validFiles.length} valid fixture(s), ${Object.keys(esmResult.clipboard).length} clipboard case(s), and ${Object.keys(esmResult.history).length} history case(s) matched byte-for-byte across Web (ESM + CJS) and Flutter (Dart); ${invalidFiles.length} invalid fixture(s) rejected by all targets.`,
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
