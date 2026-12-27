// Compare the two access paths with identical facts, using fictional inputs.
import {fixture} from './demo.mjs';
import {contextClient} from './context.mjs';
import assert from 'node:assert/strict';
import {test} from 'node:test';

const goal = 'Which plan fits our team?';
await fixture(async base => {
  const form = base+'/plans/form';
  const response = await fetch(form);
  assert.equal(response.status,200);
  const html = await response.text();
  assert.match(html, /<form/i);
  assert.doesNotMatch(html, /<script/i);
  const client = await contextClient(base+'/plans',{contextEndpoint:base+'/plans/ask'});
  async function submit(values) {
    return fetch(form,{method:'POST',headers:{Origin:base},body:new URLSearchParams({goal,...values})});
  }
  for (const values of [{},{seats:'12'},{seats:'12',billing:'monthly'},{seats:'12',billing:'monthly',support:'priority'}]){
    await test('Same answer with equivalent details '+JSON.stringify(values),async()=>{
      const page = await submit(values);
      assert.equal(page.status,200);
      const text = await page.text();
      const items = Object.entries(values).map(([name,value])=>({name,value,source:name==='billing'?'preference':'conversation'}));
      const task = await client.send(client.preview(goal,items),{confirmed:true});
      assert.equal(task.state,'done');
      assert.ok(text.includes(task.result.text),task.result.text);
      console.log(task.result.text);
    });
  }
  await test('Reject unexpected form fields',async()=>{
    const page=await submit({transcript:'This field should be refused.'});
    assert.equal(page.status,400);
    await page.body.cancel();
  });
  await test('Reject malformed context and unsupported endpoints',async()=>{
    const preview=client.preview(goal,[{name:'seats',value:'12',source:'conversation'}]);
    const submitJson=async(path,body)=>{
      const r=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      assert.equal(r.status,400);
      await r.body.cancel();
    };
    const body=JSON.parse(preview.json);
    await submitJson('/docs/ask',body);
    Object.values(body.data)[0].items[0].transcript='Unexpected';
    await submitJson('/plans/ask',body);
  });
});
