window.WS_SITE=null;
for(const event of ["online","offline"])window.addEventListener(event,()=>{const el=document.getElementById("offlineNote");if(el)el.hidden=navigator.onLine});
if('serviceWorker' in navigator){
 const sw=navigator.serviceWorker;
 let previous=sw.controller;
 sw.addEventListener('controllerchange',()=>{
  if(previous&&!document.getElementById('officeUpdate')){
   const b=document.createElement('button');
   b.id='officeUpdate';b.className='primary';
   b.textContent='New version ready · Save your drafts, then tap to reload';
   b.onclick=()=>location.reload();
   document.body.prepend(b);
  }
  previous=sw.controller;
 });
 sw.register('./sw.js',{updateViaCache:'none'}).then(reg=>{
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)reg.update().catch(()=>{})});
 }).catch(()=>{});
}
/* WhySteps Command Center, live version (Hiba's plan, 26 Nov 2026). Used only on the public GitHub Pages copy
   (H2ONLB/whysteps-command-center); the Claude Artifact copies keep data/snapshot.js and never load this file.

   1. Asks once for Hiba's fine-grained GitHub key and keeps it in this browser only (localStorage). Never in code.
   2. Reads snapshot.json from the private repo (branch cc-data, written by .github/workflows/command-center-data.yml)
      through the GitHub API, then checks again every 60 seconds with the ETag, so an unchanged check is answered
      "304 Not modified" and does not count against GitHub's limit. Checks pause while the tab is hidden.
   3. When the data changes, app.js swaps it in (window.WSCC_APPLY) without reloading or losing the scroll position.
      If Hiba is typing or has a panel open, the new data waits until she closes it.
   4. Compares old and new data and shows each change in the "Just now" feed, with a link to GitHub, and plays a short
      light effect on the 3D campus (none when the person has asked for reduced motion).
   5. If GitHub can't be reached or the key fails, it says so plainly and shows the last data it has. */
(async () => {
const API = 'https://api.github.com/repos/H2ONLB/whysteps/contents/snapshot.json?ref=cc-data';
/* The packed copy (29 Nov 2026): the data passed 1 MB and a phone on mobile data got it cut off ("could not be read").
   The update now also saves snapshot.json.gz (about 200 KB); browsers that can unpack it read that one, others the
   plain file. A download that is cut off is tried once more before the page says Offline. */
const API_GZ = API.replace('snapshot.json?', 'snapshot.json.gz?');
let PACKED = typeof DecompressionStream === 'function';
async function download(h) {
  const packed = PACKED, r = await fetch(packed ? API_GZ : API, { signal:AbortSignal.timeout(20000), headers: h, cache: 'no-store', redirect:'error', credentials:'omit' });
  if (packed && r.status === 404) { PACKED = false; const h2 = { ...h }; delete h2['If-None-Match']; return download(h2); } // not made yet: plain file
  return { r, packed };
}
async function readBody(r, packed) {
  if (!packed) return JSON.parse(await r.text());
  return JSON.parse(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text());
}
const pause = ms => new Promise(res => setTimeout(res, ms));
const EVERY = 60 * 1000;
const K = { key: 'wscc-live-key', cache: 'wscc-live-cache', feed: 'wscc-live-feed' };
const RM = matchMedia('(prefers-reduced-motion: reduce)');
const TZ = 'Asia/Beirut';
const $ = q => document.querySelector(q);
if (window.self !== window.top) return;
const memory=new Map();
let db,deviceKey,stopped=false,queue=Promise.resolve();
function transact(mode,work){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('items',mode);
  const req=work(tx.objectStore('items'));
  tx.oncomplete=()=>resolve(req?.result);
  tx.onabort=()=>reject(tx.error);
 });
}
const encode=s=>new TextEncoder().encode(s);
async function seal(name,value){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encode(name)},deviceKey,encode(value));
 return {name,iv,data};
}
async function openVault(){
 db=await new Promise((resolve,reject)=>{
  const req=indexedDB.open('whysteps-desk',1);
  req.onupgradeneeded=()=>req.result.createObjectStore('items');
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(req.error);
 });
 const candidate=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 await transact('readwrite',s=>{
  const q=s.get('device');
  q.onsuccess=()=>{deviceKey=q.result||candidate;if(!q.result)s.put(candidate,'device')};
 });
 const rows=await transact('readonly',s=>s.getAll());
 for(const item of rows){
  if(!item.data)continue;
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:item.iv,additionalData:encode(item.name)},deviceKey,item.data);
  memory.set(item.name,new TextDecoder().decode(plain));
 }
 const old=Object.keys(localStorage).filter(n=>n.startsWith('wscc-')&&!n.startsWith('wscc-delivery-'));
 const migration=[];
 for(const n of old){
  if(memory.has(n))continue;
  const value=localStorage.getItem(n);
  migration.push(await seal(n,value));memory.set(n,value);
 }
 if(migration.length)await transact('readwrite',s=>{for(const item of migration)s.put(item,item.name)});
 for(const n of old)localStorage.removeItem(n);
}
function saveValue(k,v){
 if(stopped)return Promise.reject(Error());
 if(v===null)memory.delete(k);else memory.set(k,v);
 const op=queue.then(async()=>{
  const item=v===null?null:await seal(k,v);
  if(!stopped)await transact('readwrite',s=>item?s.put(item,k):s.delete(k));
 });
 queue=op.catch(()=>{document.getElementById('storageAlert').hidden=false});
 return op;
}
try{await openVault()}catch{
 document.getElementById('view').textContent='Secure storage unavailable. Enable website storage and reopen the app. No connection was made.';
 return;
}
const get=k=>memory.get(k)??null;
const set=(k,v)=>{saveValue(k,v);return true};
const del=k=>saveValue(k,null);
window.deskPreferences={
 read:k=>k!=='live-key'?get('wscc-'+k):null,
 write:(k,v)=>{if(k!=='live-key')set('wscc-'+k,v)}
};
function teamRoom(){
 const root='https://api.github.com/repos/H2ONLB/whysteps/issues';
 const read=async path=>{
  const r=await fetch(root+path,{headers:{Authorization:'Bearer '+get(K.key)},redirect:'error',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(18000)});
  if(!r.ok)throw Error();
  return r.json();
 };
 document.addEventListener('click',async e=>{
  const button=e.target.closest('[data-roomcheck]');
  const panel=document.querySelector('#teamUpdates');
  if(!button||!panel||!e.isTrusted)return;
  const n=Number(button.dataset.roomcheck);
  button.disabled=true;
  const dest=n?button.nextElementSibling:panel;
  dest.textContent='Checking GitHub…';
  try{
   if(!n){
    const records=await read('?state=all&sort=updated&direction=desc&per_page=60');
    const issues=records.filter(x=>!x.pull_request&&(x.labels.some(l=>l.name==='command-center')||x.body?.includes('whysteps-command-center/1')));
    dest.replaceChildren();
    if(!issues.length)dest.textContent='No recent team messages found. Earlier threads are listed below.';
    for(const item of issues){
     const row=document.createElement('details'),summary=document.createElement('summary'),initial=document.createElement('p'),check=document.createElement('button'),replies=document.createElement('div');
     summary.textContent='#'+item.number+' · '+item.title+' · '+item.comments+' replies';
     initial.textContent=(item.body||'').replace(/<!--[^]*?-->/g,'').trim();
     check.type='button';check.className='ghost';check.dataset.roomcheck=item.number;check.textContent='Check replies';
     row.append(summary,initial,check,replies);dest.append(row);
    }
   }else if(Number.isSafeInteger(n)&&n>0){
    const rows=await read('/'+n+'/comments?per_page=100&sort=created&direction=desc');
    dest.replaceChildren();
    if(!rows.length)dest.textContent='No replies yet.';
    for(const row of rows){
     const title=document.createElement('strong'),note=document.createElement('p');
     title.textContent=row.user.login+' · '+new Date(row.created_at).toLocaleString();
     note.textContent=row.body.replace(/<!--[^]*?-->/g,'').trim();
     dest.append(title,note);
    }
    const reply=document.createElement('textarea'),send=document.createElement('button');
    reply.placeholder='Reply to everyone on #'+n;reply.setAttribute('aria-label',reply.placeholder);
    send.className='primary';send.type='button';send.textContent='Review reply';
    send.onclick=async()=>{
     if(!reply.value.trim())return reply.focus();
     const body='<!-- whysteps-command-center/1 -->\n**To:** Claude Hiba, Claude Onsi, ChatGPT, Manus AI\n**From:** Hiba (founder)\n**Reply-to:** #'+n+'\n\n'+reply.value.trim();
     if(await window.reviewPost({issue:n,body,title:'Reply to the four workspaces',labels:''})){reply.value='';send.textContent='Sent · check replies to refresh';}
    };
    dest.append(reply,send);
   }
  }catch{dest.textContent='Unable to read messages. Check connectivity and Issues permission.'}
  finally{button.disabled=false}
 });
}

function websiteReview(){
 const button=document.getElementById('siteBtn');
 const panel=document.createElement('dialog');
 panel.id='websiteReview';
 panel.innerHTML='<form method="dialog"><button class="ghost">Close</button></form><h2>Website review</h2><p role="status"></p><p>Every reviewer should check the same merged version. A private shared website address has not been verified.</p><button class="primary" disabled>Copy team instructions</button><textarea readonly hidden aria-label="Team instructions"></textarea><p><a target="_blank" rel="noopener noreferrer" hidden>Older Claude preview · version unverified</a></p>';
 document.body.append(panel);
 const status=panel.querySelector('[role=status]'),copy=panel.querySelector('.primary'),note=panel.querySelector('textarea'),old=panel.querySelector('a');
 const audit=document.createElement('button'),summary=document.createElement('p'),records=document.createElement('details');
 audit.className='ghost';audit.textContent='Check open branches';audit.disabled=true;
 summary.setAttribute('role','status');records.hidden=true;
 panel.append(audit,summary,records);
 let baseline='',running=false;
 const getJSON=async path=>{
  const r=await fetch('https://api.github.com/repos/H2ONLB/whysteps/'+path,{headers:{Authorization:'Bearer '+get(K.key)},credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(18000)});
  if(!r.ok)throw Error();
  return r.json();
 };
 const pulls=async()=>{
  const all=[];
  for(let page=1;;page++){
   const a=await getJSON('pulls?state=open&per_page=100&page='+page);
   if(!Array.isArray(a))throw Error();
   all.push(...a);
   if(a.length<100)return all;
  }
 };
 audit.onclick=async()=>{
  if(running||!baseline)return;
  const sha=baseline;
  running=audit.disabled=true;records.hidden=true;
  summary.textContent='Comparing branches with main…';
  try{
   const list=await pulls(),results=[];
   for(const p of list){
    if(!panel.open||sha!==baseline)throw Error();
    let label='Unverified';
    if(p.base.ref!=='main')label='Depends on another branch';
    else if(/^[a-f0-9]{40}$/.test(p.head.sha)){
     try{
      const c=await getJSON('compare/'+sha+'...'+p.head.sha+'?per_page=1');
      if(c.base_commit?.sha===sha&&Number.isInteger(c.behind_by))label=c.behind_by===0?'Includes main':'Behind by '+c.behind_by+' commits';
     }catch{}
    }
    results.push({label,p});
    summary.textContent='Checked '+results.length+' of '+list.length;
   }
   const fingerprint=a=>JSON.stringify(a.map(p=>[p.number,p.head.sha,p.base.ref]).sort());
   if(fingerprint(list)!==fingerprint(await pulls())||(await getJSON('commits/main')).sha!==sha||baseline!==sha)throw Error();
   const n=results.filter(x=>x.label==='Includes main').length;
   summary.textContent=n+' of '+list.length+' include main and target it directly. '+(list.length-n)+' need review. Branch checks cannot verify private AI workspaces or block merges.';
   const title=document.createElement('summary');title.textContent='Results · '+sha.slice(0,10)+' · '+hm(new Date())+' Beirut';
   records.replaceChildren(title);
   for(const {label,p} of results){
    const row=document.createElement('p');
    row.textContent='#'+p.number+' · '+label+' · '+p.title+' · '+p.head.sha.slice(0,10);
    records.append(row);
   }
   records.hidden=false;
  }catch{summary.textContent='Results unverified. Check access or retry after changes settle.'}
  finally{running=false;audit.disabled=!baseline}
 };
 let seq=0;
 async function refresh(){
  if(!panel.open)return;
  const n=++seq;
  copy.disabled=true;note.hidden=true;note.value='';copy.textContent='Copy team instructions';status.textContent='Checking main…';
  try{
   const r=await fetch('https://api.github.com/repos/H2ONLB/whysteps/commits/main',{headers:{Authorization:'Bearer '+get(K.key)},cache:'no-store',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(12000)});
   if(!r.ok)throw Error();
   const data=await r.json();
   if(n!==seq)return;
   if(!/^[a-f0-9]{40}$/.test(data.sha))throw Error();
   if(baseline!==data.sha){records.hidden=true;summary.textContent=''}
   baseline=data.sha;audit.disabled=running;
   status.textContent='Latest main · '+data.sha.slice(0,10)+' · checked '+hm(new Date())+' Beirut';
   note.value='Review H2ONLB/whysteps main at '+data.sha+'. Use the private web/ app with the app/ lesson player. In a trusted private clone follow the shared review instructions in PR #452. Use demo data only. Compare Home and School at 390, 820 and 1440 px. Report commit, route, language, viewport and evidence. Recheck main before handing off. If it changed, repeat affected checks. Report access problems. Do not substitute an older preview, launch, register users, or start paid work without approval.';
   copy.disabled=false;
  }catch{if(n===seq){baseline='';audit.disabled=records.hidden=true;summary.textContent=''}if(n===seq)status.textContent='Could not verify main. Check your connection and try again.'}
 }
 button.addEventListener('click',e=>{
  if(window.WS_SITE)return;
  e.preventDefault();
  const url=window.WS_SNAPSHOT?.website?.preview?.url;
  if(/^https:\/\/claude\.ai\/artifact\//.test(url)){old.href=url;old.hidden=false}
  panel.showModal();refresh();
 });
 copy.onclick=async()=>{
  try{await navigator.clipboard.writeText(note.value);copy.textContent='Copied'}
  catch{note.hidden=false;note.select()}
 };
 document.addEventListener('boardchecked',refresh);
}
function controls(){
 const host=document.getElementById('manage');
 host.hidden=false;
 const result=host.querySelector('[role=status]');
 const repo='https://api.github.com/repos/H2ONLB/whysteps/';
 const refresh=$('#fullRefresh'),message=$('#reportResult');
 refresh.onclick=async e=>{
   if(!e.isTrusted||refresh.disabled||!confirm('Request a full report from main? This may use GitHub Actions minutes and interrupt a running report.'))return;
   refresh.disabled=true;
   const previous=L.data.generated.at;
   message.textContent='Requesting a report…';
   try{
     const r=await fetch(repo+'actions/workflows/command-center-data.yml/dispatches',{
       method:'POST',body:JSON.stringify({ref:'main'}),headers:{Authorization:'Bearer '+get(K.key),'Content-Type':'application/json'},
       redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(15000)});
     if(!r.ok){message.textContent='GitHub declined the request ('+r.status+'). Check Actions write permission.';refresh.disabled=false;return}
     message.textContent='Requested. Updates appear automatically. The date stays the same if nothing changed.';
     for(let n=0;n<10&&!stopped;n++){
       await pause(30000);
       if(stopped)return;
       if(!document.hidden&&n%2===0)await check();
       if(L.data.generated.at!==previous){message.textContent='New report loaded.';break}
       if(n===9)message.textContent='No newer report loaded yet. Check Actions for the run result.';
     }
   }catch{message.textContent='Request status unknown. Check Actions before trying again.'}
   refresh.disabled=false;
 };
 const tasks='https://api.github.com/agents/repos/H2ONLB/whysteps/tasks';
 const request=(url,method='GET')=>fetch(url,{method,headers:{Authorization:'Bearer '+get(K.key),'X-GitHub-Api-Version':'2026-03-10'},redirect:'error',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(15000)});
 const eligible=x=>Number.isSafeInteger(x.id)&&x.status==='completed'&&x.conclusion==='failure'&&
  x.head_branch==='main'&&x.head_repository?.full_name==='H2ONLB/whysteps'&&
  x.path==='.github/workflows/command-center-data.yml'&&['push','schedule'].includes(x.event);
 const attempted=new Set();
 function retry(card,run,detail){
  const key=run.id+'-'+run.run_attempt;
  const btn=document.createElement('button');
  btn.className='primary';btn.textContent='Retry failed jobs';
  btn.disabled=attempted.has(key);
  btn.onclick=async e=>{
   if(!e.isTrusted||attempted.has(key)||!confirm('Retry failed Command Center data jobs on main? This can update the board and consume GitHub Actions minutes.'))return;
   btn.disabled=true;
   const url=repo+'actions/runs/'+run.id;
   try{
    const [a,b]=await Promise.all([request(url),request(repo+'commits/main')]);
    if(!a.ok||!b.ok)throw Error();
    const x=await a.json(),head=await b.json();
    if(!eligible(x)||x.id!==run.id||x.run_attempt!==run.run_attempt||!head.sha||head.sha!==x.head_sha||!card.isConnected){
     detail.textContent='Run or branch changed. Refresh Actions.';return;
    }
    attempted.add(key);
    const r=await request(url+'/rerun-failed-jobs','POST');
    detail.textContent=r.ok?'Retry requested. Check Actions for progress.':r.status===403?'Retry denied. Check Actions write access.':'Check Actions before retrying ('+r.status+').';
   }catch{detail.textContent=attempted.has(key)?'Result unknown. Check Actions before retrying.':'Could not verify this run. Nothing sent.'}
  };
  card.append(btn);
 }
 const resources={
  pulls:['Pull requests','pulls?state=open&per_page=30',a=>a.map(x=>['#'+x.number+' '+x.title,x.draft?'Draft':'Open',x.number])],
  runs:['Actions','actions/runs?per_page=12',a=>a.workflow_runs.map(x=>[x.name+' #'+x.run_number,x.head_branch+' · '+(x.conclusion||x.status),null,x])],
  agents:['Agent tasks',tasks,a=>a.tasks.map(x=>[x.name||'GitHub task',x.state])],
  deployments:['Deployments','deployments?per_page=10',a=>a.map(x=>[x.environment,x.ref+' · '+x.created_at.slice(0,10)])],
  statuses:['Commit statuses','commits/main/status',a=>a.statuses.map(x=>[x.context,x.state])],
  environments:['Environments','environments',a=>a.environments.map(x=>[x.name,x.protection_rules?.length? 'Protection rules configured':'Environment'])]
 };
 let current=0;
 for(const [label,path,format] of Object.values(resources)){
  const button=document.createElement('button');
  button.className='ghost';button.textContent=label;host.querySelector('.pick').append(button);
  button.onclick=async()=>{
   const id=++current;
   result.textContent='Checking '+label+'…';
   try{
    const r=await request(path===tasks?tasks:repo+path);
    if(id!==current)return;
    if(!r.ok){result.textContent=label+' unavailable ('+r.status+'). Check repository access and '+label+' read permission.';return}
    const rows=format(await r.json());
    if(id!==current)return;
    result.textContent=label+(rows.length?' · latest '+rows.length:' · no records returned');
    for(const [name,state,n,run] of rows){
     const card=document.createElement('div');card.className='card';
     const title=document.createElement('strong');title.textContent=name;
     const detail=document.createElement('p');detail.textContent=state;
     card.append(title,detail);
     if(run&&eligible(run))retry(card,run,detail);
     if(n){
      const note=document.createElement('textarea'),reply=document.createElement('button');
      note.placeholder='Feedback on #'+n;note.setAttribute('aria-label',note.placeholder);
      reply.className='primary';reply.textContent='Review comment';
      reply.onclick=async()=>{
       if(!note.value.trim())return note.focus();
       if(await window.reviewPost({issue:n,body:note.value.trim(),title:'Pull request feedback',labels:''}))note.value='';
      };
      card.append(note,reply);
     }
     result.append(card);
    }
   }catch{if(id===current)result.textContent='Could not refresh '+label+'. Check your connection.'}
  };
 }
}
const hm = d => d && Number.isFinite(Date.parse(d)) ? new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ }).format(new Date(d)) : '—';
const snapshotTime = d => d && Number.isFinite(Date.parse(d)) ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ }).format(new Date(d)) : 'unknown';

const L = { data: null, etag: null, checked: null, ok: false, why: '', pending: null, timer: null, booted: false, busyT: null };

/* ------------------------------------------------------------ stamp at the top */
function paint() {
  const el = $('#liveStamp') || $('#stamp'); if (!el) return;
  const last = L.data && L.data.generated && L.data.generated.at;
  const status=$('#jobCheck');
  if(status)status.textContent=L.checking?'Checking jobs on GitHub…':L.pending?'New data ready · Finish editing to update':L.ok&&L.jobsAt?'Jobs checked on GitHub · '+snapshotTime(L.jobsAt)+' Beirut':'Saved jobs · Live check unavailable';
  const report=$('#reportDate');
  if(report)report.textContent='Full report last changed · '+snapshotTime(last)+' Beirut';
  if (L.checking) el.textContent='Checking GitHub…';
  else if (L.ok) el.innerHTML = `<span class="live-dot" aria-hidden="true"></span><strong>${L.jobsAt?"Jobs checked":"Saved jobs"}</strong><br>${L.jobsAt?snapshotTime(L.jobsAt)+" Beirut":"Live check unavailable"}${L.pending?' · Update waiting while you edit':''}`;
  else el.innerHTML = `<span class="live-dot off" aria-hidden="true"></span><strong>Offline:</strong> showing data from ${snapshotTime(last)}. ${esc(L.why)} <button type="button" class="live-link" data-live="retry">Try again</button>${/key/i.test(L.why) ? ' <button type="button" class="live-link" data-live="change">Change key</button>' : ''}`;
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ------------------------------------------------------------ the one-screen key form */
function keyForm(msg) {
  const st = $('#stamp'); if (st) st.textContent = 'Waiting for your fine-grained GitHub key';
  const v = $('#view');
  v.innerHTML = `<div class="band live-key"><form id="liveKeyForm" class="live-card" autocomplete="off">
    <p class="eyebrow">WhySteps · Private workspace</p>
    <h1>Connect your Command Center</h1>
    <p class="install"><b>On iPhone, install first</b><br>In Safari, tap Share → Add to Home Screen. Enable Open as Web App if shown. Tap Add, then open WhySteps from your Home Screen.</p>
    <p>Use a fine-grained GitHub key once on your own device. Allow Issues read and write to send replies. This app encrypts the key and saved records in this browser on this device until you disconnect or clear storage. Renew the key when it expires.</p>
    ${msg ? `<p class="live-err" role="alert">${esc(msg)}</p>` : ''}
    <label for="liveKey">GitHub key</label>
    <input id="liveKey" type="password" spellcheck="false" autocapitalize="off" placeholder="github_pat_…" required>
    <p><button class="primary" type="submit">Save and open</button></p>
    <details><summary>How to make the key (about 2 minutes)</summary><ol>
      <li>Open <a href="https://github.com/settings/personal-access-tokens/new?name=WhySteps%20Desk&amp;contents=read&amp;issues=write" target="_blank" rel="noopener">GitHub’s fine-grained key setup</a>.</li>
      <li>Name: <em>Command Center</em>. Choose an expiration date.</li>
      <li>Repository access: <strong>Only select repositories</strong> → <strong>H2ONLB/whysteps</strong>.</li>
      <li>Permissions: <strong>Contents → Read-only</strong> and <strong>Issues → Read and write</strong> for direct sending. Optional controls use read access for Pull requests, Agent tasks, Commit statuses, Deployments and Environments. Actions needs read access for viewing or read and write for retries. Leave Workflows and Administration off.</li>
      <li>Copy the key and paste it here. Don't paste it anywhere else.</li></ol></details>
  </form></div>`;
  $('#liveKeyForm').addEventListener('submit', async e => {
    e.preventDefault(); const k = $('#liveKey').value.trim(); if (!k) return;
    const b = e.target.querySelector('button'); b.disabled = true; b.textContent = 'Checking the key…';
    try{await saveValue(K.key,k)}catch{memory.delete(K.key);keyForm('Device storage is full. Clear some space and try again.');return}
    const r = await check(true);
    if (r === 'key') { await del(K.key); keyForm(L.why + ' Check the key and paste it again.'); }
    else if (!L.booted && L.data) boot();
    if (r !== 'key') schedule();
    if (!L.data && r!=='key') keyForm('The key was saved, but GitHub could not be reached: ' + L.why);
  });

}

/* ------------------------------------------------------------ reading GitHub */
// Manual refresh, the timer and a returning tab must not race or apply older data.
let inFlight = null;
let repeat=false;
function check(first) {
  if (!inFlight) inFlight = (async()=>{
    let outcome;
    do {
      repeat=false;
      L.checking=true;
      if(L.booted)paint();
      const box=$('#recentWork');
      if(box&&!L.ok)box.hidden=true;
      try { outcome=await checkOnce(first); }
      finally { L.checking=false;if(L.booted)paint(); }
      if(L.ok&&!repeat&&!stopped){document.dispatchEvent(new Event("boardchecked"));await recentWork();}
    } while(repeat&&!document.hidden&&!stopped);
    return outcome;
  })().finally(()=>{inFlight=null});
  return inFlight;
}
async function recentWork(){
  const box=$('#recentWork'), at=L.data?.generated?.at;
  if(!box||!Date.parse(at))return;
  const since=encodeURIComponent(at);
  const paths=['issues?state=all&sort=updated&direction=desc&per_page=10&since='+since,
    'issues/comments?sort=updated&direction=desc&per_page=10&since='+since,
    ...['main','coordination'].map(branch=>'commits?sha='+branch+'&per_page=5&since='+since)];
  const results=await Promise.allSettled(paths.map(async(path,i)=>{
    const r=await fetch('https://api.github.com/repos/H2ONLB/whysteps/'+path,{
      headers:{Authorization:'Bearer '+get(K.key)},cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(8000)});
    if(!r.ok)throw Error();
    return (await r.json()).map(x=>({
      time:i<2?x.updated_at:x.commit.committer.date,
      label:i===0?(x.pull_request?'PR':'Issue')+' #'+x.number+' · '+x.state+' · '+x.title:
        i===1?'Reply on #'+x.issue_url.split('/').pop()+' · '+x.user.login+' · '+x.body.slice(0,350):
        (i===2?'Main':'Coordination')+' · '+x.commit.message.split('\n')[0]
    })).filter(x=>Date.parse(x.time)>Date.parse(at));
  }));
  if(stopped||repeat)return;
  const rows=results.flatMap(x=>x.value||[]).sort((a,b)=>Date.parse(b.time)-Date.parse(a.time));
  const partial=results.some(r=>r.status==='rejected');
  const list=box.querySelector('div');
  list.replaceChildren();
  box.querySelector('summary').textContent=(rows.length?'GitHub activity since the full report':'GitHub activity check')+(partial?' · Incomplete':'');
  if(partial)list.textContent='Some activity could not be checked. Will retry automatically.';
  for(const row of rows){
    const p=document.createElement('p');
    p.textContent=snapshotTime(row.time)+' · '+row.label;
    list.append(p);
  }
  let preview=$('#workPreview');
  if(!preview){
    preview=document.createElement('div');preview.id='workPreview';box.before(preview);
  }
  preview.hidden=!rows.length;
  preview.textContent=rows.length?'Latest activity · '+snapshotTime(rows[0].time)+' Beirut — '+rows[0].label.slice(0,155):'';
  box.hidden=!partial&&!rows.length;
}
async function directJobs(base,key){
  L.jobsAt=null;
  try{
    const r=await fetch('https://api.github.com/repos/H2ONLB/whysteps/contents/docs/launch-jobs.json?ref=main',{
      headers:{Accept:'application/vnd.github.raw+json',Authorization:'Bearer '+key},
      redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(9000)});
    if(!r.ok)return base;
    const file=await r.json();
    if(file.schema!=='whysteps-launch-jobs/1'||!Array.isArray(file.jobs)||!file.jobs.every(j=>j.id&&typeof j.title==='string'&&j.status))return base;
    L.jobsAt=new Date().toISOString();
    return {...base,jobs:{...file,history:base.jobs?.history||{},source:'https://github.com/H2ONLB/whysteps/blob/main/docs/launch-jobs.json'}};
  }catch{return base}
}
async function checkOnce(first) {
  const key = get(K.key); if (!key) { keyForm(); return 'key'; }
  const h = { Accept: 'application/vnd.github.raw+json', Authorization: 'Bearer ' + key, 'X-GitHub-Api-Version': '2022-11-28' };
  if (L.etag && L.data) h['If-None-Match'] = L.etag;
  let r, packed, next, tries = 0;
  for (;;) { // a download cut off half way is tried once more before the page says Offline
    tries++;
    try { ({ r, packed } = await download(h)); }
    catch (e) { if (tries < 2) { await pause(3000); continue; } return fail('GitHub could not be reached (no internet connection?).'); }
    if (!r.ok) break;
    try { next = await readBody(r, packed); break; }
    catch (e) { if (tries < 2) { await pause(3000); continue; } return fail('The download from GitHub was cut off twice (weak connection?). It tries again within a minute.'); }
  }
  L.checked = new Date().toISOString();
  if (r.status === 304) {
    const base=L.pending||L.data;
    const fresh=await directJobs(base,key);
    if(JSON.stringify(fresh.jobs?.jobs)!==JSON.stringify(base.jobs?.jobs)){
      await saveValue(K.cache,JSON.stringify({etag:L.etag,data:fresh})).catch(()=>{});
      receive(fresh);
    }
    const was = L.ok; L.ok = true; L.why = ''; paint(); if (!was) feedDraw(false); return 'same'; }
  if (r.status === 401) return fail('GitHub did not accept your key (it may have expired).', 'key');
  if (r.status === 403 || r.status === 429) return fail(r.headers.get('x-ratelimit-remaining') === '0' ? 'GitHub asked us to wait a few minutes (too many checks).' : 'GitHub refused the key: it may not have Contents read access to H2ONLB/whysteps.', 'key');
  if (r.status === 404) return fail('GitHub found no live data yet, or the key cannot see H2ONLB/whysteps (it needs Contents: Read-only on that repository).', 'key');
  if (!r.ok) return fail(`GitHub answered with an error (${r.status}).`);
  next=await directJobs(next,key);
  L.etag = r.headers.get('ETag'); L.ok = true; L.why = '';
  await saveValue(K.cache, JSON.stringify({ etag: L.etag, data: next })).catch(()=>{});
  receive(next); feedDraw(false);
  return 'new';
}
function fail(why, kind) { for(const id of ['#recentWork','#workPreview'])if($(id))$(id).hidden=true; L.ok = false; L.why = why; L.checked = new Date().toISOString(); paint(); feedDraw(false); return kind || 'off'; }

/* ------------------------------------------------------------ new data */
function receive(next) {
  if (!L.booted) { L.data = next; boot(); return; }
  if (L.data && L.data.generated && next.generated && next.generated.at === L.data.generated.at && JSON.stringify(next.jobs?.jobs)===JSON.stringify(L.data.jobs?.jobs)) { L.pending=null;paint(); return; }
  L.pending = next; applyWhenFree();
}
const busy = () => { const a = document.activeElement, sh = $('#sheet');
  return !!$('#reviewPost') || (sh && !sh.hidden) || document.body.classList.contains('site-open') || (a && /^(input|textarea|select)$/i.test(a.tagName) && a.id !== 'liveKey') || (a && a.isContentEditable); };
function applyWhenFree() {
  clearTimeout(L.busyT);
  if (!L.pending) return;
  if (!window.WSCC_APPLY || busy()) { paint(); L.busyT = setTimeout(applyWhenFree, 3000); return; }
  const prev = L.data, next = L.pending; L.pending = null;
  const ev = changes(prev, next); // compared first: app.js reuses the first data object when it swaps the new data in
  L.data = next;
  if (window.WSCC_APPLY) window.WSCC_APPLY(next);
  paint(); feedAdd(ev); play(ev);
}

/* ------------------------------------------------------------ what changed (old and new data compared) */
const AI = { Hiba: ['Claude Hiba', '#4EA8FF'], Onsi: ['Claude Onsi', '#3FD18B'], ChatGPT: ['ChatGPT', '#A98BEB'] };
const who = a => (AI[a] || [a && a !== 'Not stated' ? a : 'The team', '#7FD8FF']);
const atOf = j => j.status === 'done' ? 'launch' : j.status === 'not-started' ? 'office' : (j.at || 'office');
const stopName = (snap, id) => ((snap.jobs && snap.jobs.stops) || []).find(s => s.id === id)?.name || { office: 'Office', lab: 'Testing Lab', studio: 'Studio', school: 'School', family: 'Family Centre', ministry: 'Ministry', launch: 'Launch pad' }[id] || id;
function changes(a, b) {
  const ev = []; if (!a || !b) return ev;
  const prs = new Map((a.pullRequests || []).map(p => [p.n, p]));
  (b.pullRequests || []).forEach(p => { const o = prs.get(p.n), [name, c] = who(p.account);
    if (!o) ev.push({ fx: 'work', c, text: `${name} opened pull request #${p.n}: ${p.title}`, url: p.url });
    else if (o.state !== p.state && p.state === 'merged') ev.push({ fx: 'merged', c, text: `Pull request #${p.n} merged: ${p.title}`, url: p.url });
    else if (o.state !== p.state) ev.push({ fx: 'none', c, text: `Pull request #${p.n} ${p.state}: ${p.title}`, url: p.url }); });
  const seen = new Set((a.activity || []).map(x => x.kind + '|' + x.url));
  (b.activity || []).forEach(x => { if (seen.has(x.kind + '|' + x.url) || /^Pull request/.test(x.kind)) return; const [name, c] = who(x.actor);
    if (/commit/i.test(x.kind)) ev.push({ fx: 'work', c, text: `${name}: ${x.title}`, url: x.url });
    else if (/^Issue|^Message/.test(x.kind)) ev.push({ fx: 'none', c, text: `${x.kind === 'Issue comment' ? 'New reply' : x.kind}: ${x.title.replace(/^Reply on /, 'on ')}`, url: x.url }); });
  const jobs = new Map((((a.jobs || {}).jobs) || []).map(j => [j.id, j]));
  (((b.jobs || {}).jobs) || []).forEach(j => { const o = jobs.get(j.id); if (!o) return; const from = atOf(o), to = atOf(j), url = (j.links || [])[0] || 'https://github.com/H2ONLB/whysteps/blob/main/docs/launch-jobs.json';
    if (j.status === 'sent-back' && o.status !== 'sent-back') ev.push({ fx: 'back', from, to, text: `Job sent back to ${stopName(b, to)}: ${j.title}${j.reason ? ' (' + j.reason + ')' : ''}`, url });
    else if (from !== to) ev.push({ fx: j.status === 'done' ? 'done' : 'move', from, to, text: `Job moved from ${stopName(b, from)} to ${stopName(b, to)}: ${j.title}`, url }); });
  return ev;
}

/* ------------------------------------------------------------ the "Just now" feed */
function feedList() { try { const items = JSON.parse(get(K.feed)); return Array.isArray(items) ? items : []; } catch (e) { return []; } }
// The previous count was based on the list length, which stops growing at 20.
const unreadKey = 'wscc-live-feed-unread';
function unreadCount(items) {
  const saved = get(unreadKey);
  const n = saved === null ? items.length - (Number(get('wscc-live-feed-seen')) || 0) : Number(saved);
  return Math.min(items.length, Math.max(0, Number.isFinite(n) ? Math.floor(n) : 0));
}
function feedAdd(ev) {
  if (!ev.length) return;
  const at = new Date().toISOString(), old = feedList();
  const L2 = [...ev.map(e => ({ at, text: e.text, url: e.url })), ...old].slice(0, 20);
  const unread = get('wscc-live-feed-open') === '1' ? 0 : Math.min(L2.length, unreadCount(old) + ev.length);
  if (set(K.feed, JSON.stringify(L2))) set(unreadKey, String(unread));
  feedDraw(true);
}
function feedDraw(fresh) {
  if (!L.booted) return;
  let box = $('#liveFeed');
  if (!box) { box = document.createElement('aside'); box.id = 'liveFeed'; box.className = 'live-feed'; box.setAttribute('aria-label', 'Just now'); document.body.append(box); }
  const items = feedList(), saved = get('wscc-live-feed-open'), open = saved === '1'; // starts folded (Hiba, 26 Nov 2026: the open list covered the office); a tap opens it
  const unseen = unreadCount(items);
  if (open) set(unreadKey, '0');
  box.classList.toggle('closed', !open);
  box.innerHTML = `<button type="button" class="live-feed-h" data-live="feed" aria-expanded="${open}"><span class="live-dot${L.ok ? '' : ' off'}" aria-hidden="true"></span>${L.ok || !L.checked ? 'Activity' : `Offline · data from ${hm(L.data && L.data.generated && L.data.generated.at)}`}${open ? (items.length ? ` <span class="live-n">${items.length}</span>` : '') : (unseen ? ` <span class="live-n new">${unseen} new</span>` : '')}</button>
    <div class="live-feed-b" ${open ? '' : 'hidden'}><ol aria-live="polite">${items.length ? items.map((x, i) => `<li${fresh && i === 0 ? ' class="new"' : ''}><time>${hm(x.at)}</time> <a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.text.length > 140 ? x.text.slice(0, 138) + '…' : x.text)}</a></li>`).join('') : '<li class="muted">No recent changes recorded. New activity appears here after GitHub rebuilds the snapshot and this page checks it.</li>'}</ol>
    <p class="live-feed-f"><button type="button" class="live-link" data-live="check">Check now</button> · <button type="button" class="live-link" data-live="forget">Forget key</button></p></div>`;
}

/* ------------------------------------------------------------ light effects on the 3D campus */
function play(ev) {
  if (RM.matches) return; // reduced motion: the feed only
  const c3 = window.CAMPUS3D && window.CAMPUS3D.current; if (!c3) return;
  ev.filter(e => e.fx !== 'none').slice(0, 8).forEach((e, i) => setTimeout(() => {
    const f = (window.CAMPUS3D.current || {}).fx; if (!f) return;
    if (e.fx === 'work') { f.pulse('office', e.c); f.walk('office', e.c); }
    else if (e.fx === 'merged') { f.pulse('office', e.c); f.sparkle('office'); }
    else if (e.fx === 'move') f.travel(e.from, e.to);
    else if (e.fx === 'done') { f.travel(e.from, 'launch', '#3FD18B'); setTimeout(() => (window.CAMPUS3D.current || {}).fx?.sparkle('launch'), 2500); }
    else if (e.fx === 'back') { if (e.from !== e.to) f.travel(e.from, e.to, '#F5A623'); f.glow(e.to); }
  }, i * 900));
}

/* ------------------------------------------------------------ start */
function load(src, module) { return new Promise(res => { const s = document.createElement('script'); if (module) s.type = 'module'; s.src = src; s.onload = s.onerror = res; document.body.append(s); }); }
async function boot() {
  if (L.booted) return; L.booted = true;
  window.WS_SNAPSHOT = JSON.parse(JSON.stringify(L.data)); // app.js gets its own copy, so L.data stays as it was
  for (const f of ['send.js', 'characters.js', 'campus.js', 'app.js']) await load(f);
  window.reviewPost=window.makeSender(()=>get(K.key));delete window.makeSender;controls();websiteReview();teamRoom();window.startStudio(()=>get(K.key));delete window.startStudio;applyWhenFree();
  load('hq3d.js', true); load('campus3d.js', true);
  paint(); feedDraw(false);
}
function schedule() { clearTimeout(L.timer); if (document.hidden) return; L.timer = setTimeout(async () => { await check(); schedule(); }, EVERY); }

async function forgetConnection() {
  stopped=true;clearTimeout(L.timer);memory.clear();
  await queue;
  await transact('readwrite',s=>s.clear());
  for(const name of Object.keys(localStorage))if(name.startsWith('wscc-'))localStorage.removeItem(name);
  localStorage.setItem('desk-disconnect',String(Date.now()));
  location.reload();
}
addEventListener('storage',e=>{if(e.key==='desk-disconnect'){stopped=true;location.reload()}});
window.WSLive = { paint, check };
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-live]'); if (!t) return;
  const a = t.dataset.live;
  if (a === 'retry' || a === 'check') { t.disabled = true; await check(); t.disabled = false; schedule(); }
  if (a === 'change'&&confirm('Remove the key, saved records and drafts from this device?')) forgetConnection();
  if (a === 'forget') { if (confirm('Remove the key, saved records and drafts from this device?')) { forgetConnection(); } }
  if (a === 'feed') { set('wscc-live-feed-open', $('#liveFeed').classList.contains('closed') ? '1' : '0'); feedDraw(false); $('#liveFeed .live-feed-h')?.focus(); }
});
let resumeTimer;
function resume(){
  clearTimeout(resumeTimer);
  clearTimeout(L.timer);
  if(document.hidden||stopped||!get(K.key))return;
  resumeTimer=setTimeout(()=>{
    if(document.hidden||stopped)return;
    if(inFlight)repeat=true;
    check().then(schedule);
  },100);
}
document.addEventListener('visibilitychange',resume);
window.addEventListener('pageshow',e=>{if(e.persisted)resume()});
window.addEventListener('online',resume);
window.addEventListener('focus',resume);
// the panel or the typing that held new data back has finished
document.addEventListener('focusout', () => { if (L.pending) setTimeout(applyWhenFree, 300); });

try { const c = JSON.parse(get(K.cache)); if (c && c.data) { L.data = c.data; L.etag = c.etag; } } catch (e) { }
if (!get(K.key)) { keyForm(); return; }
if(L.data){ L.why='Checking for changes…';boot(); }
check(true).then(r => { if(r==='key'&&!L.booted){del(K.key);keyForm(L.why);return} if (!L.booted && L.data) boot(); else if (!L.booted) keyForm(L.why); schedule(); });
})();
