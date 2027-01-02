import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const readme = await fs.readFile(new URL('../README.md', import.meta.url), 'utf8');
const focus = JSON.parse(await fs.readFile(new URL('./focus.json', import.meta.url), 'utf8'));
const headers = new Headers({ 'Content-Type': 'application/json', Accept: 'application/vnd.github+json' });
if (process.env.GITHUB_TOKEN) headers.set('Authorization', `Bearer ${process.env.GITHUB_TOKEN}`);
const response = await fetch('https://api.github.com/markdown', {
  method: 'POST',
  headers,
  body: JSON.stringify({ text: readme, mode: 'gfm', context: 'imMamdouhaboammar/imMamdouhaboammar' }),
  signal: AbortSignal.timeout(30_000),
});
assert.ok(response.ok, `GitHub Markdown renderer returned HTTP ${response.status}`);
const html = await response.text();
const heading = html.match(/<h2\b[^>]*>Highlighted repositories<\/h2>/);
assert.ok(heading, 'Highlighted repositories must render as a real heading.');
const end = html.indexOf('More public systems', heading.index);
assert.ok(end > heading.index, 'Expected next section after highlighted projects.');
const section = html.slice(heading.index, end);
const groupCount = new Set(focus.map(project => project.group)).size;
assert.equal((section.match(/<table\b/g) || []).length, groupCount, 'Expected one rendered table per project group.');
assert.equal((section.match(/<tr\b/g) || []).length, focus.length + groupCount, 'Rendered table row count differs from selected projects.');
assert.doesNotMatch(html, /not archived|selected non-archived projects/i);
assert.doesNotMatch(section, /not a claim|GitHub metadata/i);
console.log(`GitHub rendered heading, ${groupCount} tables and ${focus.length} project rows; no audit-only labels.`);
