import assert from 'node:assert/strict';
import { test } from 'node:test';
import { discover, parse, validate, command, pathOnly } from './client.mjs';
import { fixture } from './demo.mjs';

await fixture(async base=>{
  const docs=await discover(base+'/docs');
  const peer=await discover(base+'/assistant');
  const create=(id='start-01')=>peer.start('Write a note.',{mode:'propose',id});
  const propose=async id=>peer.follow(await create(id),'answer',{answer:'Hello from ASK.'});
  const post=(path,body,headers={})=>fetch(base+path,{method:'POST',headers:{'content-type':'application/json',...headers},
    body:typeof body==='string'?body:JSON.stringify(body)});
  await test('one client reads two different endpoints',async()=>{
    assert.deepEqual(docs.card.modes,['read']); assert.equal(peer.card.modes.length,2);
    for(const c of [docs,peer]){
      const t=await c.start('What can you do?'); assert.equal(t.state,'done');
      assert.equal(t.mode,'read');assert.deepEqual(await c.status(t),t);
    }
  });
  await test('unsupported mode rejected by both roles',async()=>{
    await assert.rejects(docs.start('Write',{mode:'propose'}));
    assert.equal((await post(docs.endpoint,{ask:'1',id:'mode-0001',goal:'Write',mode:'propose'})).status,400);
  });
  await test('poll asynchronous work',async()=>{
    const t=await docs.start('Summarize',{data:{defer:true}});
    assert.equal(t.state,'working');
    await new Promise(r=>setTimeout(r,350));
    const next=await docs.status(t);assert.equal(next.state,'done');assert.equal(next.revision,2);
  });
  await test('answer prepares the exact effect without committing',async()=>{
    const t=await create('create-A');assert.equal(t.state,'input');
    const p=await peer.follow(t,'answer',{answer:'hello'});
    assert.equal(p.state,'approval');assert.equal(p.proposal.effect.text,'hello');
    assert.ok(Object.isFrozen(p.proposal.effect));
    await assert.rejects(peer.follow(p,'approve'),/Explicit/);
    assert.deepEqual(await peer.status(p),p);
    assert.equal((await peer.follow(p,'cancel')).state,'canceled');
    await assert.rejects(peer.follow(p,'approve',{confirmed:true}),/409/);
  });
  await test('ten retries of one approval produce one effect reference',async()=>{
    const p=await propose('create-B');
    const rows=await Promise.all(Array.from({length:10},()=>peer.follow(p,'approve',{id:'commit-B',confirmed:true})));
    assert.equal(rows[0].state,'done');assert.ok(rows[0].result.note_id);
    for(const row of rows) assert.deepEqual(row,rows[0]);
    await assert.rejects(peer.follow(p,'approve',{confirmed:true}),/409/);
    assert.deepEqual(await create('create-B'),rows[0]);
  });
  await test('stale revision and changed effect cannot commit',async()=>{
    const p=await propose('create-C');
    assert.equal((await post(p.links.approve,{ask:'1',id:'commit-C',revision:1})).status,409);
    assert.equal((await post(p.links.approve,{ask:'1',id:'commit-C',revision:2,effect:{}})).status,400);
    assert.deepEqual(await peer.status(p),p);
  });
  await test('expiry stops confirmation',async()=>{
    const p=structuredClone(await propose('create-D'));p.proposal.expires_at='2020-01-01T00:00:00Z';
    assert.throws(()=>command(p,'approve',{confirmed:true}),/Explicit/);
  });
  await test('cancel and approve race has one winner',async()=>{
    const p=await propose('create-E');
    const r=await Promise.allSettled([peer.follow(p,'cancel'),peer.follow(p,'approve',{confirmed:true})]);
    assert.equal(r.filter(x=>x.status==='fulfilled').length,1);
    assert.match(r.find(x=>x.status==='rejected').reason.message,/409/);
  });
  await test('id reuse with changed body or path fails',async()=>{
    await create('create-F');await assert.rejects(peer.start('Changed',{mode:'propose',id:'create-F'}),/409/);
    await assert.rejects(docs.start('Changed',{id:'create-F'}),/409/);
  });
  await test('refuse an unbound task, cross-origin submission or link',async()=>{
    const p=await propose('create-G');
    await assert.rejects(docs.status(p),/another client/);
    assert.equal((await post(peer.endpoint,{}, {Origin:'https://other.example'})).status,403);
    for(const url of ['//other.example/action','https://other.example','/../cancel','/a?b=1','/x#y','/%2F'])assert.throws(()=>pathOnly(url));
  });
  await test('reject malformed, oversized or non-JSON requests',async()=>{
    const u=docs.endpoint;
    assert.equal((await post(u,'x'.repeat(16385))).status,413);
    assert.equal((await post(u,{}, {'content-type':'text/plain'})).status,415);
    assert.equal((await post(u,'{"ask":"1","ask":"1","id":"hello-123","goal":"Read","mode":"read"}')).status,400);
    assert.throws(()=>parse(Buffer.from('{"x":1,"x":2}')));
  });
  await test('unknown states and unexpected controls fail closed',async()=>{
    const p=await propose('create-H');
    assert.throws(()=>validate({...p,state:'purchased'}));
    assert.throws(()=>validate({...p,mode:'read'}));
    assert.throws(()=>validate({...p,links:{...p.links,send:'/send'}}));
  });
});

import { readFile } from 'node:fs/promises';
const vectors=JSON.parse(await readFile(new URL('./vectors.json',import.meta.url),'utf8'));
await test('portable task examples agree with the validator',()=>{
  for(const row of vectors) {
    if(row.valid) assert.doesNotThrow(()=>validate(row.snapshot),row.case);
    else assert.throws(()=>validate(row.snapshot),row.case);
  }
  assert.throws(()=>parse(Buffer.from('\uFEFF{}')),/byte order mark/);
});
await fixture(async base=>{
  await test('a new client session can resume a task without inheriting approval',async()=>{
    const original=await discover(base+'/assistant');
    const input=await original.start('Prepare a draft.',{mode:'propose'});
    const offer=await original.follow(input,'answer',{answer:'Read chapter one.'});
    const other=await discover(base+'/assistant');
    const url=base+offer.task;
    await assert.rejects(other.resume('https://other.example'+offer.task,'propose'),/origin/);
    await assert.rejects(other.resume(url),/Mode changed/);
    const restored=await other.resume(url,'propose');
    assert.deepEqual(restored,offer);
    await assert.rejects(other.follow(restored,'approve'),/Explicit/);
    const ending=await other.follow(restored,'cancel');
    assert.equal(ending.state,'canceled');
    assert.deepEqual(await original.status(offer),ending);
  });
});

import { handoff } from './handoff.mjs';
await test('JavaScript hands off a pending task to a separate Python client',async()=>{
  await fixture(handoff);
});

await fixture(async base=>{
  await test('non-string control values cannot bypass the confirmation guard',async()=>{
    const peer=await discover(base+'/assistant');
    let p=await peer.start('Write a note.',{mode:'propose'});
    p=await peer.follow(p,'answer',{answer:'Check exact controls.'});
    for(const action of [['approve'],new String('approve'),{toString:()=> 'approve'}]){
      assert.throws(()=>command(p,action),/Action unavailable/);
      await assert.rejects(peer.follow(p,action),/Action unavailable/);
    }
    assert.deepEqual(await peer.status(p),p);
  });
  await test('unsupported goals return a failed task across all fixture receivers',async()=>{
    for(const route of ['/assistant','/docs','/plans']){
      const client=await discover(base+route);
      const result=await client.start('An unrelated unsupported goal.');
      assert.equal(result.state,'failed');
      assert.equal(result.error,'unsupported_goal');
    }
  });
  await test('cancel requires a newer canceled snapshot',async()=>{
    const peer=await discover(base+'/assistant');
    const input=await peer.start('Prepare a draft.',{mode:'propose'});
    const p=await peer.follow(input,'answer',{answer:'Do not save.'});
    const real=globalThis.fetch;
    const response={ask:'1',task:p.task,revision:p.revision+1,mode:'propose',state:'done',result:{text:'unexpected success'},links:{}};
    try {
      globalThis.fetch=async (url,options)=>String(url)===base+p.links.cancel
        ? new Response(JSON.stringify(response),{headers:{'Content-Type':'application/json','Cache-Control':'no-store',Location:p.task}})
        : real(url,options);
      await assert.rejects(peer.follow(p,'cancel'),/Cancellation was not confirmed/);
    } finally {globalThis.fetch=real;}
    assert.equal((await peer.status(p)).state,'approval');
    assert.equal((await peer.follow(p,'cancel')).state,'canceled');
  });
});
