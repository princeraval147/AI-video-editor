#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const rootDir = path.resolve(import.meta.dirname, '..');
const src = path.join(rootDir, '.agents', 'skills');
const dst = path.join(rootDir, '.claude', 'skills');

if (!fs.existsSync(src) || fs.existsSync(dst)) {
  process.exit(0);
}

fs.mkdirSync(path.dirname(dst), { recursive: true });
try {
  if (process.platform === 'win32') {
    execSync(`cmd /c mklink /J "${dst}" "${src}"`, { stdio: 'ignore' });
  } else {
    fs.symlinkSync(src, dst, 'dir');
  }
} catch {
  // Non-fatal fallback
}
