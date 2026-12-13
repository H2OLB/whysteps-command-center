window.startStudio=key=>{
 const $=s=>document.querySelector(s),root=$('#studio'),view=$('#studioView'),list=$('#studioList'),status=$('#studioStatus'),badge=$('#studioBadge');
 const node=(tag,text,cls='')=>{const e=document.createElement(tag);e.textContent=text;e.className=cls;return e};
 const read=async path=>{
  const r=await fetch('https://api.github.com/repos/H2ONLB/whysteps/issues'+path,{headers:{Authorization:'Bearer '+key()},cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error();
  return r.json();
 };
 const clean=s=>(s||'').replace(/<!--[\s\S]*?-->/g,'').trim();
 const field=(x,k)=>clean(x.body).split('\n').find(l=>l.toLowerCase().startsWith(k.toLowerCase()+':'))?.slice(k.length+1).trim()||'';
 const stage=x=>field(x,'Stage')||'Unclassified';
 const needs=x=>/^(concept|final) review$/i.test(stage(x))||/^Hiba\b/i.test(field(x,'Waiting for'));
 const filters={
  'All proposals':()=>true,'My desk':needs,'New ideas':x=>/idea|research/i.test(stage(x)),
  Curriculum:x=>/curriculum|both/i.test(field(x,'Area')),Explore:x=>/explore|both/i.test(field(x,'Area')),
  'Interactive learning':x=>/interactive|game|simulation|3D/i.test(x.title+' '+field(x,'Type')),
  'Visual proposals':x=>/visual/i.test(field(x,'Type')),
  'Simulation Lab':x=>!/^not applicable\s+\S/i.test(field(x,'Math')),
  'Private prototypes':x=>/prototype|validation|final review/i.test(stage(x)),
  'Blocked or waiting':x=>[field(x,'Waiting for'),field(x,'Blocker')].some(v=>v&&!/^none$/i.test(v)),
  'Approved':x=>/^approved$/i.test(stage(x)),'Related jobs':()=>false
 };
 for(const name of Object.keys(filters))view.add(new Option(name,name));
 let items=[],loading=false,last='';
 function card(x){
  const row=node('details',''),v=field(x,'Version'),title=x.title.replace(/^\[Studio\]\s*/i,'');
  row.append(node('summary',(needs(x)?'Your decision · ':'')+title+' · '+stage(x)),
   node('p','Owner · '+(field(x,'Owner')||'Unassigned')+' | Waiting for · '+(field(x,'Waiting for')||'Unknown')),
   node('p',field(x,'Question')||'No decision question supplied','ask'),
   node('p','Blocker · '+(field(x,'Blocker')||'Unspecified')),
   node('p','Maths · '+(field(x,'Math')||'Needs assessment')+' | Validation · '+(field(x,'Validation')||'Unverified')),
   node('div',clean(x.body),'paper'));
  const replies=node('button','Read replies','ghost'),history=node('div','');
  replies.onclick=async()=>{
   try{
    history.textContent='Reading…';
    const a=await read('/'+x.number+'/comments?per_page=100&sort=created&direction=desc');
    history.textContent=a.length?'Latest replies':'No replies yet';
    for(const c of a)history.append(node('p',c.user.login+' · '+c.created_at+'\n'+clean(c.body),'paper'));
   }catch{history.textContent='Could not read replies.'}
  };
  const select=node('select',''),note=node('textarea',''),send=node('button','Review response','primary'),msg=node('p','');
  select.setAttribute('aria-label','Decision');note.placeholder='Your instructions or feedback';note.setAttribute('aria-label',note.placeholder);
  const choices=['Reply','Request changes','Combine ideas','Postpone','Reject','Prioritise now','Delegate review','Queue for Manus','Request private prototype'];
  if(v&&/^concept review$/i.test(stage(x)))choices.push('Approve concept');
  const ready=v&&!/^(pending|unknown|none|tbd|n\/a)$/i.test(v)&&/^(required|not applicable with |not applicable because )/i.test(field(x,'Math'))&&/^final review$/i.test(stage(x))&&/^passed$/i.test(field(x,'Validation'))&&['Concept approval','Preview','Evidence','Math'].every(k=>field(x,k)&&!/^(none|pending|tbd|unknown|n\/a)$/i.test(field(x,k)));
  if(ready)choices.push('Approve final version');
  if(/^final review$/i.test(stage(x)))row.append(node('p',ready?'Verify the concept decision, evidence, accuracy review and private preview yourself before approval.':'Final approval needs a version, concept decision, preview, maths assessment, evidence and passed validation.'));
  for(const c of choices)select.add(new Option(c,c));
  send.onclick=async()=>{
   if(!note.value.trim()&&!select.value.startsWith('Approve'))return note.focus();
   send.disabled=true;
   try{
    const current=await read('/'+x.number);
    if(current.updated_at!==x.updated_at||current.body!==x.body||current.state!=='open'){msg.textContent='Proposal changed. Copy your draft and refresh before responding.';return}
    const body=select.value+' · #'+x.number+' · '+title+' · '+(v||x.updated_at)+'\n'+note.value.trim()+'\nNo automatic merge, launch or spending. Concept approval covers the concept only.';
    if(await window.reviewPost({issue:x.number,title:'Studio decision',body,labels:'',verify:async()=>{const latest=await read('/'+x.number);return latest.state==='open'&&latest.body===x.body&&latest.updated_at===x.updated_at&&latest.title===x.title}})){
     note.value='';msg.textContent='Sent. Waiting for the owner to update this proposal.';return;
    }
   }catch{msg.textContent='Could not verify the proposal. Check the thread before trying again.'}
   send.disabled=false;
  };
  row.append(replies,history,select,note,send,msg);
  return row;
 }
 function draw(){
  list.replaceChildren();
  if(view.value==='Related jobs'){
   const jobs=(window.WS_SNAPSHOT.jobs?.jobs||[]).filter(j=>/curricul|lesson|explore|math|physics|3d|simulation|learning|geometry/i.test(j.title));
   list.append(node('p','Matched by job title · '+jobs.length));
   for(const j of jobs){const b=node('button',j.title+' · '+j.owner+' · '+j.status,'ghost');b.dataset.cxjob=j.id;list.append(b)}
   return;
  }
  const a=items.filter(filters[view.value]);
  if(!a.length)list.append(node('p','No matching open [Studio] proposals. Existing work is under Related jobs.'));
  for(const x of a)list.append(card(x));
 }
 const dirty=()=>Array.from(list.querySelectorAll('textarea')).some(t=>t.value.trim());
 async function reload(force=false){
  if(loading)return;
  loading=true;
  try{
   const next=[],replies=[];
   for(let page=1;;page++){
    const a=await read('?state=open&per_page=100&page='+page);
    replies.push(...a.filter(x=>x.title?.startsWith("[Job reply] ")));
    next.push(...a.filter(x=>!x.pull_request&&/^\[Studio\]/i.test(x.title)));
    if(a.length<100)break;
   }
   document.dispatchEvent(new CustomEvent("jobReplies",{detail:replies}));
   const stamp=JSON.stringify(next.map(x=>[x.number,x.updated_at]));
   badge.textContent=next.filter(needs).length+' need you · '+next.length+' open proposals';
   if(!force&&stamp!==last&&(dirty()||list.querySelector('details[open]'))){status.textContent='Changes available. Finish your reply and refresh.';return}
   status.textContent='Private GitHub proposals · '+new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
   if(force||last!==stamp||view.value==='Related jobs'){items=next.sort((a,b)=>Number(needs(b))-Number(needs(a)));last=stamp;draw()}
  }catch{badge.textContent='Could not check proposals';status.textContent='Refresh to verify current decisions. Any displayed items may be outdated.'}
  finally{loading=false}
 }
 let previous=view.value;
 view.onchange=()=>{if(dirty()&&!confirm('Discard the unsent reply?')){view.value=previous;return}previous=view.value;draw()};
 $('#studioReload').onclick=()=>{if(!dirty()||confirm('Discard the unsent reply and reload?'))reload(true)};
 $('#rules').ontoggle=async()=>{
  if(!$('#rules').open)return;
  const box=$('#rules div');box.className='paper';
  try{box.textContent=clean((await read('/447')).body)}catch{box.textContent='Unable to load team rules. Reopen to retry.'}
 };
 const template='Area: Both\nType: Lesson\nStage: Idea\nOwner: Claude Hiba\nWaiting for: Claude Hiba\nBlocker: None\nQuestion: \nMath: Required\nValidation: Pending\nEvidence: \nVersion: \nPreview: \nConcept approval: \n\nAge and learner need: \nBenefits and curriculum links: \nIdea and implementation: \nAlternatives and recommendation: \nEffort and cost: ';
 const idea=$('#idea textarea'),name=$('#idea input');idea.value=template;
 $('#idea button').onclick=async()=>{
  if(!name.value.trim())return name.focus();
  if(!idea.value.trim()||idea.value===template)return idea.focus();
  if(await window.reviewPost({title:'[Studio] '+name.value.trim(),body:idea.value,labels:''})){
   name.value='';idea.value=template;$('#idea').open=false;reload();
  }
 };
 root.hidden=false;
 document.addEventListener('boardchecked',()=>reload());
 reload();
};
