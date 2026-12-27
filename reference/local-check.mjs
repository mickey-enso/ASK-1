import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './demo.mjs';
import {discover} from './client.mjs';
import {evaluate} from './private.mjs';
import {contextClient} from './context.mjs';
const key='https://enso.bot/ask/local/1';
const fixedGoal='Show the public monthly pricing rules.';
await fixture(async base=>{
  await test('One public request, 50 local quotes, then parity against 50 separate synthetic server quotes',async()=>{
    const resource=base+'/plans';
    const originalFetch = globalThis.fetch;
    const log=[];
    let answers;
    try {
      globalThis.fetch = async (url, options)=>{
        log.push({url:String(url),body:options?.body});
        return originalFetch(url,options);
      };
      const peer=await discover(resource);
      const result=await peer.start(fixedGoal);
      const rules=result.result[key];
      assert.equal(log.length,3); // Resource, capability descriptor and read request.
      assert.deepEqual(log.map(e=>e.url),[resource,resource+'/ask',resource+'/ask']);
      assert.equal(log[0].body,undefined);
      assert.equal(log[1].body,undefined);
      const body=JSON.parse(log[2].body);
      assert.deepEqual(body,{ask:'1',id:body.id,mode:'read',goal:fixedGoal});
      answers=Array.from({length:50},(_,i)=>evaluate(rules,i+1,25000));
      assert.equal(answers[11].totalCents,24000);
      assert.equal(answers[11].fits,true);
      assert.equal(answers[12].fits,false);
      assert.equal(log.length,3);
    } finally {globalThis.fetch=originalFetch}
    // Control arm intentionally submits synthetic team sizes to the local service.
    const client=await contextClient(resource,{contextEndpoint:resource+'/ask'});
    for (const [i,quote] of answers.entries()){
      const preview=client.preview('Which plan fits our team?',[
        {name:'seats',value:String(i+1),source:'conversation'},
        {name:'billing',value:'monthly',source:'preference'}]);
      const task=await client.send(preview,{confirmed:true});
      assert.equal(task.result.text,quote.label+' fits '+(i+1)+' people. Monthly billing comes to $'+(quote.totalCents/100).toLocaleString('en-US')+'.');
    }
  });
});
