import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evaluate} from './private.mjs';

const table = {v:1, currency:'USD', period:'month', bands:[
  {from:1,to:10,label:'Starter',unitCents:1000},
  {from:11,to:50,label:'Team',unitCents:2000}
]};
const band = table.bands[0];
const bad = (t, count = 1, budget = 0) =>
  assert.throws(() => evaluate(t, count, budget), TypeError);

test('private values determine a signed difference, including exact affordability', () => {
  assert.deepEqual(evaluate(table, 12, 25000),
    {label:'Team', totalCents:24000, fits:true, remainingCents:1000});
  assert.deepEqual(evaluate(table, 12, 23000),
    {label:'Team', totalCents:24000, fits:false, remainingCents:-1000});
  assert.deepEqual(evaluate(table, 10, 10000),
    {label:'Starter', totalCents:10000, fits:true, remainingCents:0});
});

test('inclusive boundaries and largest valid integer total', () => {
  assert.equal(evaluate(table, 1, 0).totalCents, 1000);
  assert.equal(evaluate(table, 11, 0).totalCents, 22000);
  assert.equal(evaluate(table, 50, 1e9).totalCents, 100000);
  assert.equal(evaluate({...table, bands:[{...band,to:100000,unitCents:1e8}]},100000,0).totalCents,1e13);
  assert.equal(evaluate({...table, bands:[{...band,unitCents:0}]},1,0).fits,true);
});

test('reject out-of-range and noninteger local inputs', () => {
  for (const value of [0, -1, 1.5, 51, 100001, '1', NaN, Infinity, null]) bad(table,value);
  for (const value of [-1, 0.2, 1e9+1, '1000', NaN, Infinity, null]) bad(table,1,value);
});

test('validate every band, contiguous ranges and bounded array size', () => {
  const second = table.bands[1];
  for (const change of [{from:10}, {from:12}, {to:10}, {to:100001}, {to:11.1},
    {unitCents:-1}, {unitCents:1e8+1}, {unitCents:1.5}, {unitCents:'0'}]) {
    bad({...table,bands:[band,{...second,...change}]});
  }
  const bands = Array.from({length:32}, (_,i) => ({...band,from:i+1,to:i+1}));
  assert.equal(evaluate({...table,bands},32,0).totalCents,32000);
  for (const invalid of [[], [second], null, new Array(1), [...bands,{...band,from:33,to:33}]]) {
    bad({...table,bands:invalid});
  }
});

test('reject unknown fields, non-data properties, malformed labels and unsupported units', () => {
  for (const change of [{v:2}, {period:'year'}, {currency:'EUR'}, {extra:true}]) bad({...table,...change});
  for (const label of ['', '  ', 'A'.repeat(51), 'Hello\n', '<script>', 'Téam', 'https://invalid']) {
    bad({...table,bands:[{...band,label}]});
  }
  bad({...table,bands:[{...band,callback:()=>0}]});
  bad({...table,bands:[{...band,get label(){throw Error('unexpected getter')}}]});
  bad(Object.assign(Object.create({extra:true}),table));
  bad(null);
});
