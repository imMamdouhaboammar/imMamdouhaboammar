import test from 'node:test';
import assert from 'node:assert/strict';
import { searchCommitsInRange, validateCommitStats } from '../lib/push-lines.mjs';
import { buildCatalog, catalogCounts, collectPublicRepositories } from '../lib/catalog.mjs';
import { renderProfileMetricsBlock, renderPushonomicsBlock } from '../lib/render.mjs';
import { estimatePushonomics } from '../lib/tokenomics.mjs';

test('incomplete search splits into nonoverlapping whole UTC seconds', async () => {
  const calls = [];
  const search = async ({ from, to }) => {
    calls.push([from.toISOString(), to.toISOString()]);
    const start = from.getUTCSeconds();
    const end = to.getUTCSeconds();
    if (start !== end) return { incomplete_results: true, total_count: 2, items: [] };
    return { incomplete_results: false, total_count: 1, items: [{node_id: 'n' + start, sha: 's' + start}] };
  };
  const result = await searchCommitsInRange({username: 'owner', token: 'fixture', from: new Date('2027-01-01T00:00:00Z'), to: new Date('2027-01-01T00:00:01Z'), search});
  assert.equal(result.length, 2);
  assert.deepEqual(calls.slice(1), [['2027-01-01T00:00:00.000Z','2027-01-01T00:00:00.000Z'],['2027-01-01T00:00:01.000Z','2027-01-01T00:00:01.000Z']]);
});
test('incomplete irreducible search and short pages fail closed', async () => {
  const from = new Date('2027-01-01T00:00:00Z');
  await assert.rejects(searchCommitsInRange({username:'owner', from, to:from, search:async()=>({total_count:1,incomplete_results:true,items:[]})}), /split/);
  await assert.rejects(searchCommitsInRange({username:'owner', from, to:from, search:async()=>({total_count:2,incomplete_results:false,items:[{node_id:'a',sha:'a'}]})}), /count/i);
});
test('commit stats may not turn missing additions or parents into zero', () => {
  assert.throws(()=>validateCommitStats([{node_id:'n',sha:'s'}],[{oid:'s',deletions:1,parents:{totalCount:1}}]), /additions/);
  assert.throws(()=>validateCommitStats([{node_id:'n',sha:'s'}],[]), /count/);
});
const publicRepo = {id:1, full_name:'owner/live', name:'live', owner:{login:'owner'}, html_url:'https://github.com/owner/live', private:false, archived:false, fork:false, stargazers_count:2, forks_count:1, description:'Actual', language:'JS', created_at:'2026-01-01T00:00:00Z', updated_at:'2027-01-01T00:00:00Z', pushed_at:'2027-01-01T00:00:00Z'};
test('catalog preserves historical entries, updates only verified public metadata and active counts', () => {
  const rows = [{name:'live', owner:'owner', url:publicRepo.html_url, category:'Tools', isFeatured:true, description:'old', private:false}, {name:'hidden',owner:'owner',url:'https://github.com/owner/hidden',category:'Tools',isFeatured:true,private:true}];
  const rowsOut=buildCatalog(rows,[publicRepo],[]);
  assert.equal(rowsOut[0].description,'Actual');
  assert.equal(rowsOut[1].visibility,'unverified');
  assert.equal(rowsOut.length,2);
  assert.deepEqual(catalogCounts(rowsOut,'owner'),{entries:2,owned:2,external:0,public:1,unverified:1,featured:0,categories:1,active:0});
});
test('public catalog API count must match unique owner listing', async () => {
  await assert.rejects(collectPublicRepositories({username:'owner',publicRepos:2,request:async()=>[publicRepo]}),/count/i);
});
test('render snapshots distinguish public, activity, and historic line scan', () => {
  const metrics=renderProfileMetricsBlock({commits:5,currentStreak:2,longestStreak:2,yearContributions:3,publicRepos:1,followers:2,updatedAt:'2027-01-01',publicUpdatedAt:'2027-01-02T05:00:00Z'});
  assert.match(metrics,/2027-01-02T05:00:00Z/);
  assert.match(metrics,/2027-01-01/);
  const push=renderPushonomicsBlock({...estimatePushonomics({additions:1}),commitsScanned:1,mergesExcluded:0,updatedAt:'2026-10-11T10:07:12.299Z'});
  assert.match(push,/2026-10-11T10:07:12.299Z/);
  assert.doesNotMatch(push,/Ultra/);
});

test('GitHub API backs off only for confirmed rate limits and never retries ordinary permission errors', async () => {
  const {githubRequest,rateLimitDelay}=await import('../lib/github.mjs');
  assert.equal(rateLimitDelay({status:403,headers:new Headers(),message:'Resource not accessible by integration',attempt:0,now:1000}),null);
  assert.equal(rateLimitDelay({status:403,headers:new Headers({'x-ratelimit-remaining':'0','x-ratelimit-reset':'6'}),message:'',attempt:0,now:1000}),6000);
  assert.equal(rateLimitDelay({status:429,headers:new Headers({'retry-after':'7'}),message:'',attempt:0,now:1000}),7000);
  assert.equal(rateLimitDelay({status:403,headers:new Headers({'retry-after':'1','x-ratelimit-remaining':'0','x-ratelimit-reset':'6'}),message:'',attempt:0,now:1000}),6000);
  assert.equal(rateLimitDelay({status:403,headers:new Headers(),message:'You have exceeded a secondary rate limit.',attempt:1,now:1000}),120000);
  let calls=0; const sleeps=[];
  const result=await githubRequest('/search/commits',{token:'fixture',logLabel:'test search',
    fetcher:async()=>{
      calls++;
      return calls===1?new Response(JSON.stringify({message:'API rate limit exceeded'}),{status:403,headers:{'retry-after':'1'}}):new Response(JSON.stringify({items:[]}),{status:200});
    },
    sleep:async delay=>sleeps.push(delay),
  });
  assert.deepEqual(result,{items:[]});assert.equal(calls,2);assert.deepEqual(sleeps,[1000]);
  await assert.rejects(githubRequest('/search/commits',{logLabel:'test search',fetcher:async()=>new Response(JSON.stringify({message:'Forbidden'}),{status:403}),sleep:async()=>assert.fail('Unexpected retry')}),/HTTP 403/);
});

test('stable pagination below the API cap uses two requests instead of recursively splitting',async()=>{
  const calls=[];
  const stable=async({page})=>{
    calls.push(page);
    const indices=page===1?Array.from({length:100},(_,i)=>i):[100];
    return {total_count:101,incomplete_results:false,items:indices.map(i=>({node_id:'n'+i,sha:'s'+i,repository:{id:1}}))};
  };
  const rows=await searchCommitsInRange({from:new Date('2027-01-01T00:00:00Z'),to:new Date('2027-01-01T00:00:01Z'),search:stable});
  assert.equal(rows.length,101);
  assert.deepEqual(calls,[1,2]);
});

test('pagination drift splits the range and discards every partial wide page',async()=>{
  const calls=[];
  const search=async({from,to,page})=>{
    calls.push({from:from.getUTCSeconds(),to:to.getUTCSeconds(),page});
    if(from.getTime()!==to.getTime()) return {total_count:page===1?101:102,incomplete_results:false,items:Array.from({length:100},(_,i)=>({node_id:'wide'+i,sha:'wide'+i}))};
    const start=from.getUTCSeconds();
    return {total_count:1,incomplete_results:false,items:[{node_id:'s'+start,sha:'s'+start}]};
  };
  const rows=await searchCommitsInRange({from:new Date('2027-01-01T00:00:00Z'),to:new Date('2027-01-01T00:00:01Z'),search});
  assert.deepEqual(rows.map(row=>row.node_id),['s0','s1']);
  assert.deepEqual(calls.map(c=>c.page),[1,2,1,1]);
});

test('duplicate repository commit across pages splits instead of reporting a partial total',async()=>{
  const search=async({from,to,page})=>{
    if(from.getTime()!==to.getTime()) return {total_count:101,incomplete_results:false,items:(page===1?Array.from({length:100},(_,i)=>i):[0]).map(i=>({node_id:'wide'+i,sha:'wide'+i,repository:{id:1}}))};
    const start=from.getUTCSeconds();
    return {total_count:1,incomplete_results:false,items:[{node_id:'s'+start,sha:'s'+start}]};
  };
  const rows=await searchCommitsInRange({from:new Date('2027-01-01T00:00:00Z'),to:new Date('2027-01-01T00:00:01Z'),search});
  assert.deepEqual(rows.map(row=>row.node_id),['s0','s1']);
});
