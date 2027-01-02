import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {parseCatalog,collectPublicRepositories,collectExternalRepositories} from './lib/catalog.mjs';
import {collectPublicProfileStats} from './lib/github.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=file=>fs.readFile(path.join(root,file),'utf8');
const files=['README.md','REPOSITORIES.md','OPEN_SOURCE_ROADMAP.md','llms.txt','llms-full.txt'];
const snapshot=JSON.parse(await read('readme-system/generated/profile-snapshot.json'));
const rows=parseCatalog(await read('assets/portfolio/repos-data.js'));
const publicRows=new Map(rows.filter(row=>row.visibility==='public').map(row=>[row.url.toLowerCase(),row]));
const focus=JSON.parse(await read('readme-system/focus.json'));
assert.equal(snapshot.projects.length,focus.length);
assert.equal(new Set(focus.map(project=>project.url.toLowerCase())).size,focus.length);
const readme=await read('README.md');
const block=readme.split('<!-- profile-focus:start -->')[1].split('<!-- profile-focus:end -->')[0];
for (const project of snapshot.projects) {
  if (project.status==='unverified') {
    assert.ok(!block.includes(`](${project.url})`),'Unverified project linked in highlight.');
    continue;
  }
  const source=publicRows.get(project.url.toLowerCase());
  assert.ok(source,`Missing public source for ${project.slug}.`);
  for (const field of ['stars','language','archived','pushedAt']) assert.equal(project[field],source[field]);
  assert.equal(block.split(`](${project.url})`).length-1,1);
}
const targets=new Set();
for (const file of files) {
  const text=await read(file);
  for (const match of text.matchAll(/\]\(([^)]+)\)|(?:href|src)="([^"]+)"/g)) {
    const target=(match[1] || match[2]).replaceAll('&amp;','&');
    if (target.startsWith('mailto:')) continue;
    if (target.startsWith('https://')) {
      const url=new URL(target);
      assert.ok(!url.username && !url.password,`Credentials in URL: ${file}`);
      assert.ok(url.hostname, `Invalid link in ${file}`);
      targets.add(target);
      continue;
    }
    const [relative,fragment]=target.split('#');
    const destination=relative?path.resolve(root,path.dirname(file),relative):path.join(root,file);
    assert.ok(destination.startsWith(root+path.sep),`Link leaves repository: ${target}`);
    const stat=await fs.stat(destination);
    if (fragment && stat.isFile()) {
      const source=await fs.readFile(destination,'utf8');
      const anchors=[...source.matchAll(/^#+\s+(.+)$/gm)].map(item=>item[1].toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu,'').replaceAll(' ','-'));
      assert.ok(anchors.includes(fragment)||source.includes(`id="${fragment}"`),`Missing anchor: ${target}`);
    }
  }
}
if (process.argv.includes('--live')) {
  const username='imMamdouhaboammar';
  const stats=await collectPublicProfileStats({username});
  const owned=await collectPublicRepositories({username,publicRepos:stats.publicRepos});
  const external=await collectExternalRepositories(focus.map(project=>project.url).filter(url=>url.split('/')[3].toLowerCase()!==username));
  const live=new Map([...owned,...external].map(repo=>[repo.html_url.toLowerCase(),repo]));
  for (const project of snapshot.projects.filter(item=>item.status!=='unverified')) assert.ok(live.has(project.url.toLowerCase()),`Public link unavailable: ${project.slug}`);
  console.log(`Live GitHub links resolved: ${snapshot.projects.filter(item=>item.status!=='unverified').length}`);
}
console.log(`Validated ${focus.length} selected projects, ${targets.size} distinct HTTPS references, local file links and anchors.`);
