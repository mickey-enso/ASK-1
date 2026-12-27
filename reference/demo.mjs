import { discover } from './client.mjs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createInterface } from 'node:readline/promises';

export async function fixture(run) {
  const proc=spawn('python3',['-B',fileURLToPath(new URL('./server.py',import.meta.url)),'--port','0'],
    {stdio:['ignore','pipe','inherit']});
  const exit=once(proc,'exit');
  try{
    const url=await Promise.race([once(proc.stdout,'data').then(([data])=>data.toString().trim()),
      exit.then(()=>{throw Error('Demo server did not start')})]);
    await run(url);
  } finally { proc.kill(); await exit; }
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  await fixture(async base=>{
    const output=t=>console.log(JSON.stringify(t,null,2));
    const site=await discover(base+'/docs');
    console.log('Website descriptor'); output(site.card);
    output(await site.start('Explain how this website works.'));
    const agent=await discover(base+'/assistant');
    console.log('Assistant descriptor'); output(agent.card);
    let task=await agent.start('Draft a note for me.',{mode:'propose'});
    output(task);
    const answer='Review the draft on Monday.';
    task=await agent.follow(task,'answer',{answer});
    console.log('Proposal from '+base+agent.endpoint);
    output(task);
    const effect=task.proposal?.effect;
    if(!effect || effect.type!=='note.create' || effect.text!==answer || Object.keys(effect).length!==2)
      throw new Error('Unrecognized proposal. No approval was sent.');
    let approve=false;
    if(process.stdin.isTTY) {
      const io=createInterface({input:process.stdin,output:process.stdout});
      try {approve=(await io.question('Create exactly this note in temporary memory? Type yes to approve. '))==='yes'}
      finally {io.close()}
    }
    output(await agent.follow(task,approve?'approve':'cancel',{confirmed:approve}));
    console.log('Local session complete. All demo state will be discarded.');
  });
}
