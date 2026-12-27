import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fixture} from './demo.mjs';
import {contextClient, contextKey} from './context.mjs';

const question = 'Which plan fits our team?';
const detail = {name: 'seats', value: '12', source: 'conversation'};

await fixture(async base => {
  const url = base + '/plans';
  const contextEndpoint = url + '/ask';
  const client = await contextClient(url, {contextEndpoint});

  await test('question alone works without context support or data', async () => {
    const basic = await contextClient(url);
    const p = basic.preview(question);
    assert.equal(p.destination, contextEndpoint);
    assert.equal(Object.hasOwn(JSON.parse(p.json), 'data'), false);
    const task = await basic.send(p, {confirmed: true});
    assert.equal(task.mode, 'read');
    assert.match(task.result.text, /How many seats/i);
    assert.throws(() => basic.preview(question, [detail]), /support/);
  });

  await test('pin capability support to the full endpoint', async () => {
    const wrong = await contextClient(url, {contextEndpoint: base + '/assistant/ask'});
    assert.throws(() => wrong.preview(question, [detail]), /support/);
  });

  await test('only the reviewed question and selected details reach the local receiver', async () => {
    const input = [{...detail}, {name:'billing', value:'monthly', source:'preference'}];
    const p = client.preview(question, input);
    const body = JSON.parse(p.json);
    assert.deepEqual(body, {ask:'1', id:body.id, mode:'read', goal:question,
      data:{[contextKey]:{items:input}}});
    input[0].value = 'Changed after review';
    input.push({name:'Private', value:'Never shared', source:'conversation'});
    const result = await client.send(p, {confirmed:true});
    assert.equal(result.mode, 'read');
    assert.match(result.result.text, /Team.*12.*\$240/);
    assert.doesNotMatch(result.result.text, /priority/i);
    // Fixture idempotency compares the entire decoded object. Reposting the
    // preview must yield the very same task. A changed body must conflict.
    const post = json => fetch(p.destination, {method:'POST',
      headers:{'Content-Type':'application/json'}, body:json, redirect:'error'});
    const same = await post(p.json);
    assert.equal(same.status, 200);
    assert.deepEqual(await same.json(), result);
    const changed = await post(JSON.stringify({...body,goal:'Changed'}));
    assert.equal(changed.status, 409);
    await changed.body.cancel();
  });

  await test('edits, copies, unconfirmed requests, different recipients and reuse are refused', async () => {
    const p = client.preview(question, [detail]);
    assert.ok(Object.isFrozen(p));
    assert.throws(() => {p.json = '{}'}, TypeError);
    await assert.rejects(client.send({...p, destination:base+'/assistant/ask'}, {confirmed:true}), /preview/);
    await assert.rejects(client.send({...p, json:'{}'}, {confirmed:true}), /preview/);
    const other = await contextClient(base+'/assistant');
    await assert.rejects(other.send(p, {confirmed:true}), /preview/);
    await assert.rejects(client.send(p), /confirmation/);
    await assert.rejects(client.send(p, {confirmed:'yes'}), /confirmation/);
    await client.send(p, {confirmed:true});
    await assert.rejects(client.send(p, {confirmed:true}), /preview/);
  });

  await test('inferences require separate confirmation and stay labeled', async () => {
    const p = client.preview(question, [detail, {name:'billing', value:'monthly', source:'preference'},
      {name:'support', value:'priority', source:'inference'}]);
    await assert.rejects(client.send(p, {confirmed:true}), /inferred/);
    assert.equal(JSON.parse(p.json).data[contextKey].items[2].source, 'inference');
    const task = await client.send(p, {confirmed:true, confirmInferences:true});
    assert.equal(task.mode, 'read');
    assert.equal(task.state, 'done');
    assert.match(task.result.text, /\$240.*priority.*\$60.*assumptions/i);
  });

  await test('reject private extra fields, blank text, duplicate names, controls and unsupported sources', () => {
    for (const modified of [{transcript:'private'}, {confirmed:true}, {value:'   '}, {source:'system'},
      {name:'A\nB'}, {value:'a\u0080b'}, {name:'x'.repeat(65)}, {value:'x'.repeat(501)}]) {
      assert.throws(() => client.preview(question,[{...detail,...modified}]));
    }
    assert.throws(() => client.preview(question, [detail, {...detail,name:'  SEATS '}]), /Duplicate/);
    assert.throws(() => client.preview('  '));
    assert.throws(() => client.preview(question, [{name:'a',value:'b'}]));
  });

  await test('enforce Unicode code point count, item count and request byte limit', () => {
    const eight = Array.from({length:8}, (_,i) => ({...detail,name:String(i)}));
    assert.ok(client.preview(question, eight));
    assert.throws(() => client.preview(question, [...eight,detail]), /eight/);
    const long = '🌱'.repeat(500);
    assert.ok(client.preview(question,[{...detail,value:long}]));
    assert.throws(() => client.preview(question,eight.map(i=>({...i,value:long}))), /too large/);
  });
});
