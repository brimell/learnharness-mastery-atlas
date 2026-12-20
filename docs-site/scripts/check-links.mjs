import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const contentRoot = path.resolve('src/content/docs');
const errors = [];
async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await walk(file));
    else if (/\.(md|mdx)$/.test(entry.name)) files.push(file);
  }
  return files;
}
for (const file of await walk(contentRoot)) {
  const source = await readFile(file, 'utf8');
  for (const match of source.matchAll(/\]\(([^)]+)\)/g)) {
    const href = match[1].split(/[?#]/, 1)[0];
    if (!href || /^(https?:|mailto:|#)/.test(href)) continue;
    const target = path.resolve(path.dirname(file), href.replace(/\/$/, ''));
    if (target !== contentRoot && !target.startsWith(contentRoot + path.sep)) {
      errors.push(`${path.relative(contentRoot, file)}: link escapes docs: ${href}`);
      continue;
    }
    const candidates = [target, `${target}.md`, `${target}.mdx`, path.join(target, 'index.md'), path.join(target, 'index.mdx')];
    let found = false;
    for (const candidate of candidates) {
      try { await readFile(candidate); found = true; break; } catch {}
    }
    if (!found) errors.push(`${path.relative(contentRoot, file)}: missing ${href}`);
  }
}
if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else {
  console.log('Internal documentation links are valid.');
}
