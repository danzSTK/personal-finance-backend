import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT_DIR = process.cwd();
const TARGET_DIRS = ['src', 'api', 'test'];

function collectTsFiles(dirPath) {
  const files = [];
  for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = join(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTsFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      files.push(fullPath);
    }
  }
  return files;
}

const errors = [];

for (const dir of TARGET_DIRS) {
  const dirPath = join(ROOT_DIR, dir);
  for (const filePath of collectTsFiles(dirPath)) {
    const relPath = relative(ROOT_DIR, filePath);
    const content = readFileSync(filePath, 'utf8');

    if (/@ts-ignore|@ts-nocheck/.test(content)) {
      errors.push(`${relPath}: forbidden TypeScript suppression comment (@ts-ignore / @ts-nocheck)`);
    }

    if (relPath.startsWith('src/core/') && /\bprocess\.env\b/.test(content)) {
      errors.push(`${relPath}: core module must receive env explicitly instead of reading process.env directly`);
    }

    if ((relPath.startsWith('src/') || relPath.startsWith('api/')) && /:\s*any\b|\bas\s+any\b/.test(content)) {
      errors.push(`${relPath}: explicit 'any' is not allowed in runtime code`);
    }
  }
}

if (errors.length > 0) {
  console.error('Lint check failed:');
  for (const error of errors) {
    console.error(` - ${error}`);
  }
  process.exit(1);
}

console.log('Lint check passed.');
