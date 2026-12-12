#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const rawName = process.argv[2];
if (!rawName) {
  console.error('Usage: npm run new -- <project-name>');
  process.exit(1);
}

const slug = rawName
  .toLowerCase()
  .replace(/[^a-z0-9-_]+/g, '-')
  .replace(/^-+|-+$/g, '');

if (!slug) {
  console.error('Invalid project name.');
  process.exit(1);
}

const rootDir = path.resolve(import.meta.dirname, '..');
const templateDir = path.join(rootDir, '_template');
const projectsDir = path.join(rootDir, 'projects');
const targetDir = path.join(projectsDir, slug);

if (fs.existsSync(targetDir)) {
  console.error(`Error: Project already exists at projects/${slug}`);
  process.exit(1);
}

fs.mkdirSync(projectsDir, { recursive: true });
fs.cpSync(templateDir, targetDir, { recursive: true });

// Update meta.json and package.json name
const metaPath = path.join(targetDir, 'meta.json');
if (fs.existsSync(metaPath)) {
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  meta.name = rawName;
  meta.createdAt = new Date().toISOString();
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2) + '\n');
}

const pkgPath = path.join(targetDir, 'package.json');
if (fs.existsSync(pkgPath)) {
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  pkg.name = slug;
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
}

// Create clean empty working dirs
for (const dir of ['compositions', 'assets/clips', 'assets/images', 'assets/bgm', 'assets/audio', 'renders', 'snapshots']) {
  fs.mkdirSync(path.join(targetDir, dir), { recursive: true });
}

// Wire zero-copy NTFS directory junctions on Windows (symlinks on Unix) so any agent discovers skills & node_modules locally
function linkDir(src, dst) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  if (fs.existsSync(dst)) return;
  if (process.platform === 'win32') {
    execSync(`cmd /c mklink /J "${dst}" "${src}"`, { stdio: 'ignore' });
  } else {
    fs.symlinkSync(src, dst, 'dir');
  }
}

const rootNodeModules = path.join(rootDir, 'node_modules');
const rootSkills = path.join(rootDir, '.agents', 'skills');

if (fs.existsSync(rootNodeModules)) {
  linkDir(rootNodeModules, path.join(targetDir, 'node_modules'));
}
if (fs.existsSync(rootSkills)) {
  linkDir(path.join(rootDir, '.agents'), path.join(targetDir, '.agents'));
  linkDir(rootSkills, path.join(targetDir, '.claude', 'skills'));
}

console.log(`\nCreated video project: projects/${slug}`);
console.log(`Next steps:`);
console.log(`  cd projects/${slug}`);
console.log(`  npm run dev     (live preview)`);
console.log(`  npm run check   (lint + layout + contrast audit)`);
console.log(`  npm run render  (export MP4 to renders/)\n`);
