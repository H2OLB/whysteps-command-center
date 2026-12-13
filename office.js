(async()=>{
 const openOffice=()=>location.replace('./#now');
 if(!('serviceWorker' in navigator))return openOffice();
 const sw=navigator.serviceWorker;
 let done=false;
 const timeout=setTimeout(()=>{
   done=true;
   document.querySelector('p').textContent='Could not verify the latest version. Check your connection and reload, or open the saved office.';
 },20000);
 function verify(){
   if(done||!sw.controller)return;
   const channel=new MessageChannel();
   channel.port1.onmessage=e=>{
     if(done||e.data!=='office-ready')return;
     clearTimeout(timeout);done=true;openOffice();
   };
   sw.controller.postMessage('check-office',[channel.port2]);
 }
 sw.addEventListener('controllerchange',verify);
 try{
   const reg=await sw.register('./sw.js',{updateViaCache:'none'});
   await reg.update();
   if(!reg.installing&&!reg.waiting)verify();
 }catch{verify()}
})();
