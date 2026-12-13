// Keep the destination fixed. Only a deliberate tap in the review dialog can write.
window.makeSender = readKey => function(o) {
 if(/github_pat_|gh[pousr]_[a-zA-Z0-9]{20,}|sk-ant-|password\s*[:=]/i.test(o.body+' '+o.title)||!readKey()||(o.body+' '+o.title).includes(readKey())){
  alert('Check your connection and remove any keys or passwords. Nothing sent.');return Promise.resolve(false);
 }
 if (window.top!==window.self || document.getElementById('reviewPost')) return Promise.resolve(false);
 const thread=Number(o.issue)||0;
 if(o.issue&&(!Number.isSafeInteger(thread)||thread<1))return Promise.resolve(false);
 const root='https://api.github.com/repos/H2ONLB/whysteps/issues';
 const url=thread?root+'/'+thread+'/comments':root;
 const dialog=document.createElement('dialog');
 dialog.id='reviewPost';
 dialog.setAttribute('aria-labelledby','postHeading');
 dialog.innerHTML=`<h2 id="postHeading">Review before sending</h2><p class="destination"></p><strong></strong><pre></pre>
 <p role="status" aria-live="polite"></p>
 <details><summary>Set up sending once</summary>
 <p>In <a href="https://github.com/settings/personal-access-tokens" target="_blank" rel="noopener">GitHub key settings</a>, edit your existing fine-grained key. Limit it to H2ONLB/whysteps. Keep Contents read-only and allow Issues read and write. Save the changes, then return here. Never send your key in a message.</p></details>
 <div class="row"><button class="ghost" type="button">Cancel</button><button class="primary" type="button">Send now</button></div>`;
 const status=dialog.querySelector('[role=status]'),cancel=dialog.querySelector('.ghost'),send=dialog.querySelector('.primary');
 dialog.querySelector('.destination').textContent='Private · H2ONLB/whysteps · '+(thread?'Reply to #'+thread:'New issue');
 dialog.querySelector('strong').textContent=o.title||'';
 dialog.querySelector('pre').textContent=o.body.replace(/^<!-- whysteps-command-center\/1 -->\s*/,'');
 document.body.append(dialog);
 dialog.showModal();
 return new Promise(resolve=>{
  let busy=false,done=false;
  const finish=()=>{if(!busy){dialog.close();dialog.remove();resolve(done)}};
  cancel.onclick=finish;
  dialog.oncancel=e=>{e.preventDefault();finish()};
  const report=(msg,setup=false)=>{
   busy=false;cancel.disabled=false;send.disabled=false;send.textContent='Try again';status.textContent=msg;
   dialog.querySelector('details').open=setup;
  };
  const success=n=>{
   o.onConfirmed?.(n);
   busy=false;done=true;send.hidden=true;cancel.disabled=false;cancel.textContent='Done';
   status.textContent='Sent · GitHub confirmed #'+n+'. The board will update after the next sync.';
   dialog.querySelector('details').hidden=true;cancel.focus();
  };
  send.onclick=async e=>{
   if(!e.isTrusted||busy||done)return;
   busy=true;send.disabled=cancel.disabled=true;status.textContent='Checking delivery…';
   try{
    const key=readKey();
    if(!key)return report('Reconnect your GitHub key first.',true);
    if(!navigator.onLine)return report('Offline. Nothing sent. Reconnect to send.');
    const headers={Authorization:'Bearer '+key,Accept:'application/vnd.github+json','Content-Type':'application/json'};
    const opts={headers,cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',credentials:'omit'};
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(o.requestVersion?[thread,o.title,o.body,o.requestVersion]:[thread,o.title,o.body])));
    const id=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
    const receipt='wscc-delivery-'+id,marker='<!-- wscc:'+id+' -->';
    const prior=localStorage.getItem(receipt);
    if(prior&&Number(prior)>0)return success(Number(prior));
    if(prior==='pending'){
     const recent=await fetch(url+(thread?'?per_page=100&sort=created&direction=desc':'?state=all&per_page=100&sort=created&direction=desc'),{...opts,signal:AbortSignal.timeout(20000)});
     if(!recent.ok)return report('Unable to verify the previous attempt. Check Issues permission.',true);
     const match=(await recent.json()).find(i=>i.body?.includes(marker));
     if(match){const n=thread||match.number;localStorage.setItem(receipt,String(n));return success(n)}
     return report('Previous delivery is uncertain. Check the thread before sending again. No duplicate sent.');
    }
    if(o.verify&&!await o.verify().catch(()=>false))return report('Proposal changed or could not be verified. Nothing sent. Cancel and refresh the Studio.');
    localStorage.setItem(receipt,'pending');
    status.textContent='Sending…';
    const body=o.body+'\n\n'+marker+(o.requestVersion?'\n<!-- request:'+o.requestVersion+' -->':'');
    const payload=thread?{body}:{title:o.title,body,labels:o.labels.split(',').filter(Boolean)};
    const res=await fetch(url,{...opts,method:'POST',signal:AbortSignal.timeout(25000),body:JSON.stringify(payload)});
    if([401,403,404,422,429].includes(res.status)){
     localStorage.removeItem(receipt);
     if(res.status===422)return report('GitHub declined the content. Check the title and message.');
     if(res.status===429||res.headers.get('x-ratelimit-remaining')==='0')return report('GitHub is limiting requests. Try again later.');
     return report('Not sent. Check that your GitHub key is valid and allows Issues read and write.',true);
    }
    if(res.status!==201)throw Error();
    const result=await res.json(),n=thread||result.number;
    if(!Number.isSafeInteger(n)||n<1||!result.id||!result.body?.includes(marker))throw Error();
    localStorage.setItem(receipt,String(n));success(n);
   }catch{report('Delivery unconfirmed. Try again to check for a receipt before resending.')}
  };
 });
};
