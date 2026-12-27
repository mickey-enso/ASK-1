// A JavaScript client starts a task. A second client written from the draft
// receives just two URLs and decides to cancel. Both use a single mock user.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { fixture } from './demo.mjs';
import { discover, validate, parse } from './client.mjs';
import assert from 'node:assert/strict';

const runFile=promisify(execFile);
const script=fileURLToPath(new URL('./resume.py',import.meta.url));

async function otherClient(resource, url, cancel=false) {
  const args=[script,resource,url];
  if (cancel) args.push('--cancel');
  const {stdout}=await runFile('python3',args,{timeout:8000,encoding:'buffer',maxBuffer:65536});
  return validate(parse(stdout));
}

export async function handoff(base, log=()=>{}) {
  const resource=base+'/assistant';
  const first=await discover(resource);
  const input=await first.start('Prepare a note for review.',{mode:'propose'});
  const proposal=await first.follow(input,'answer',{answer:'Review the public draft on Friday.'});
  assert.equal(proposal.state,'approval');
  const url=base+proposal.task;
  log('Assistant A (JavaScript) received a proposal at revision '+proposal.revision+'.');
  log('Handoff to B using only the original resource and task URLs.');
  const read=await otherClient(resource,url);
  assert.deepEqual(read,proposal);
  log('Assistant B (Python) retrieved the same proposal. Approval is still required.');
  const canceled=await otherClient(resource,url,true);
  assert.equal(canceled.state,'canceled');
  assert.equal(canceled.task,proposal.task);
  assert.equal(canceled.revision,proposal.revision+1);
  log('Assistant B canceled the pending proposal.');
  assert.deepEqual(await first.status(proposal),canceled);
  log('Assistant A sees the cancellation at revision '+canceled.revision+'. No note was saved.');
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  await fixture(base=>handoff(base,console.log));
}
