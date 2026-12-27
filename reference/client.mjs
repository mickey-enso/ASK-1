// ASK/1 by enso. Reference client for loopback fixtures, Node 20+.
// There is no model, registry, domain vocabulary or vendor SDK here.
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
export const relation = 'https://enso.bot/rel/ask/1';
const check = (condition, why) => { if (!condition) throw new Error(why) };
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value);
const nonblank = s => typeof s === 'string' && s.trim() && !/\p{Cs}/u.test(s) && [...s].length <= 2000;
const supported = x => x === 'read' || x === 'propose';
const exact = (obj, fields) => plain(obj) && Object.keys(obj).length === fields.length &&
  fields.every(k=>Object.hasOwn(obj,k));

export function pathOnly(s) {
  check(typeof s === 'string' && /^\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(s) && s.length<=512,
    'Expected a same-origin path');
  return s;
}

export function parse(bytes){
  check(bytes.byteLength<=65536,'Reply too large');
  check(!(bytes[0]===0xef && bytes[1]===0xbb && bytes[2]===0xbf),'Unexpected byte order mark');
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  const obj=JSON.parse(text);
  // After checking JSON syntax, walk key tokens to reject duplicate members.
  const stack=[];
  for(const token of text.matchAll(/"(?:[^"\\]|\\.)*"|[{}]/g)) {
    const str=token[0];
    if(str==='{') stack.push(new Set());
    else if(str==='}') stack.pop();
    else if(/^\s*:/.test(text.slice(token.index+str.length))){
      const key=JSON.parse(str), seen=stack.at(-1);
      check(!seen.has(key),'Duplicate JSON member');
      seen.add(key);
    }
  }
  return obj;
}

function validProposal(p) {
  if(!exact(p,['summary','effect','expires_at']) || !nonblank(p.summary) || !plain(p.effect) ||
    !Object.keys(p.effect).length || typeof p.expires_at!=='string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(p.expires_at)) return false;
  const t=Date.parse(p.expires_at);
  return Number.isFinite(t) && new Date(t).toISOString()===p.expires_at.slice(0,-1)+'.000Z';
}

export function validate(task) {
  const extras={working:[],input:['question'],approval:['proposal'],done:['result'],failed:['error'],canceled:[]};
  check(plain(task) && typeof task.state==='string' && Object.hasOwn(extras,task.state),'Unknown state');
  const {state,links,mode}=task;
  check(exact(task,['ask','task','mode','revision','state','links',...extras[state]]) &&
    task.ask==='1' && supported(mode) && Number.isSafeInteger(task.revision) && task.revision>=1,
    'Invalid task');
  pathOnly(task.task);
  const next={working:['cancel'],input:['answer','cancel'],approval:['approve','cancel']}[state]||[];
  check(exact(links,next) && new Set(Object.values(links)).size===next.length,'Invalid controls');
  for(const href of Object.values(links)) check(pathOnly(href)!==task.task,'Action URL conflict');
  if(state==='approval') check(mode==='propose' && validProposal(task.proposal),'Invalid proposal');
  if(state==='input') check(nonblank(task.question),'Invalid question');
  if(state==='done') check(plain(task.result),'Invalid result');
  if(state==='failed') check(nonblank(task.error),'Invalid failure');
  return task;
}

export function command(t, action, {id=randomUUID(),answer,confirmed=false}={}) {
  validate(t);
  check(typeof id==='string' && /^[A-Za-z0-9_-]{8,80}$/.test(id),'Invalid request ID');
  // Only a literal control name may select a URL or dispatch a consent check.
  check(typeof action==='string' && Object.hasOwn(t.links,action),'Action unavailable');
  const body={ask:'1',id,revision:t.revision};
  if(action==='answer'){
    check(nonblank(answer),'Answer required');
    body.answer=answer;
  }
  // The caller is a trusted UI, never a model. Production approval needs server-side
  // authentication and explicit user confirmation. This flag is only a local guard.
  if(action==='approve'){
    check(confirmed===true && Date.parse(t.proposal.expires_at)>Date.now(),'Explicit current confirmation required');
  }
  return body;
}

// Loopback only. Use a policy-aware transport and separate authorization in deployment.
export async function discover(resource){
  const u=new URL(resource);
  check(u.protocol==='http:' && u.hostname==='127.0.0.1' && u.href===u.origin+u.pathname,
    'Demo accepts only loopback URLs');
  const http=(url,init={})=>fetch(url,{redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',
    cache:'no-store',signal:AbortSignal.timeout(4000),...init});
  const page=await http(u);
  await page.body?.cancel();
  const line=page.headers.get('link') || '';
  const end=line.indexOf('>'), endpoint=pathOnly(line.slice(1,end));
  check(page.ok && line==='<'+endpoint+'>; rel="'+relation+'"','Expected one canonical ASK discovery link');
  async function send(path,body) {
    const headers={Accept:'application/json'};
    const init={headers};
    if(body!==undefined) {
      init.body=JSON.stringify(body);
      check(Buffer.byteLength(init.body)<=16384,'Request too large');
      init.method='POST';
      headers['Content-Type']='application/json';
    }
    const res=await http(u.origin+pathOnly(path),init);
    if(res.status!==200){ await res.body?.cancel(); throw Error('HTTP '+res.status); }
    check(res.headers.get('content-type')?.split(';')[0].trim()==='application/json' &&
      /(?:^|,)\s*no-store\s*(,|$)/i.test(res.headers.get('cache-control')||''),'Unexpected headers');
    let size=0;
    const chunks=[];
    for await(const chunk of res.body) {
      size+=chunk.length;
      check(size<=65536,'Reply too large');
      chunks.push(chunk);
    }
    const obj=parse(Buffer.concat(chunks));
    if(body!==undefined) check(res.headers.get('location')===obj.task,'Invalid task location');
    return obj;
  }
  const card=await send(endpoint);
  check(exact(card,['ask','name','description','modes']) && card.ask==='1' && nonblank(card.name) &&
    nonblank(card.description) && Array.isArray(card.modes) && card.modes.length>0 &&
    new Set(card.modes).size===card.modes.length && card.modes.every(supported),'Invalid descriptor');
  const issued=new WeakSet();
  const seen=new Map();
  function freeze(o){if(plain(o)||Array.isArray(o)){Object.values(o).forEach(freeze);Object.freeze(o)}return o}
  function bind(t,mode,previous,action) {
    validate(t);
    check(t.mode===mode,'Mode changed');
    if(previous) check(t.task===previous.task && t.revision>=previous.revision,'Unexpected task or stale response');
    if(action) {
      check(t.revision>previous.revision,'Action did not advance the revision');
      if(action==='cancel') check(t.state==='canceled','Cancellation was not confirmed');
      if(action==='approve') check(t.state==='done' || t.state==='failed','Approval outcome is uncertain');
      // A retried answer can return a later snapshot, including a cancellation.
    }
    const latest=seen.get(t.task);
    if(latest){
      check(latest.mode===t.mode && latest.revision<=t.revision,'Mode changed or stale response');
      if(latest.revision===t.revision)check(isDeepStrictEqual(latest,t),'Conflicting revision');
      else check(!['done','canceled','failed'].includes(latest.state),'Terminal state changed');
    }
    seen.set(t.task,t);
    issued.add(t);
    return freeze(t);
  }
  return {
    card:freeze(card),endpoint,
    async start(goal,{mode='read',data,id=randomUUID()}={}) {
      check(typeof id==='string' && /^[A-Za-z0-9_-]{8,80}$/.test(id),'Invalid request ID');
      check(card.modes.includes(mode) && nonblank(goal),'Unsupported goal or mode');
      const body={ask:'1',id,mode,goal};
      if(data!==undefined){check(plain(data),'Invalid data');body.data=data}
      return bind(await send(endpoint,body),mode);
    },
    // A new session reads the existing task. It never inherits an approval.
    async resume(taskURL,mode='read'){
      check(typeof taskURL==='string' && taskURL.startsWith(u.origin+'/'),'Wrong task origin');
      const path=pathOnly(taskURL.slice(u.origin.length));
      check(card.modes.includes(mode),'Unsupported resume mode');
      const t=await send(path);
      check(t?.task===path,'Unrelated task returned');
      return bind(t,mode);
    },
    async status(task){
      check(issued.has(task),'Task belongs to another client');
      return bind(await send(task.task),task.mode,task);
    },
    async follow(task,action,options) {
      check(issued.has(task),'Task belongs to another client');
      const body=command(task,action,options);
      return bind(await send(task.links[action],body),task.mode,task,action);
    }
  };
}
