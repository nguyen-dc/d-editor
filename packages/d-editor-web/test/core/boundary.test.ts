import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const coreDir = path.resolve(__dirname, '../../src/core');

function collectTsFiles(dirPath: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dirPath)) {
    const fullPath = path.join(dirPath, entry);
    if (statSync(fullPath).isDirectory()) {
      files.push(...collectTsFiles(fullPath));
    } else if (entry.endsWith('.ts') || entry.endsWith('.tsx')) {
      files.push(fullPath);
    }
  }
  return files;
}

const FORBIDDEN_PATTERNS: readonly { readonly label: string; readonly regex: RegExp }[] = [
  { label: 'react import', regex: /from\s+['"]react(?:\/[^'"]*)?['"]/ },
  { label: 'react-dom import', regex: /from\s+['"]react-dom(?:\/[^'"]*)?['"]/ },
  { label: 'next import', regex: /from\s+['"]next(?:\/[^'"]*)?['"]/ },
  { label: 'ui layer import', regex: /from\s+['"][^'"]*\/ui(?:\/[^'"]*)?['"]/ },
  { label: 'window global', regex: /\bwindow\b/ },
  { label: 'DOM document global', regex: /(?<![/.'"])\bdocument\.(?!js\b|ts\b)/ },
  { label: 'HTMLElement global', regex: /\bHTMLElement\b/ },
];

describe('src/core architectural boundaries', () => {
  const coreFiles = collectTsFiles(coreDir);

  it('finds core source files', () => {
    expect(coreFiles.length).toBeGreaterThan(0);
  });

  for (const filePath of coreFiles) {
    const relativePath = path.relative(coreDir, filePath);
    it(`${relativePath} has no UI framework or DOM dependencies`, () => {
      const source = readFileSync(filePath, 'utf8');
      for (const { label, regex } of FORBIDDEN_PATTERNS) {
        expect(source, `Forbidden ${label} found in ${relativePath}`).not.toMatch(regex);
      }
    });
  }
});
