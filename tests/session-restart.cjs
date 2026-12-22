const {fork}=require('node:child_process');
const {once}=require('node:events');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
async function main(){
  if(process.send){
    const {createServer}=await import('../server.ts');
    const server=await createServer(0);
    if(!server.listening)await once(server,'listening');
    process.on('disconnect',()=>process.exit(0));
    process.send(server.address().port);
    return;
  }
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'cb-persistent-'));
  const password=randomUUID(), credentials={fullName:'QA Patient',phone:'1234567890',password,confirm:password,email:randomUUID()+'@example.org',role:'patient',remember:true};
  let cookie='',patient;
  for(let i=0;i<2;i++){
    const child=fork(__filename,[],{execArgv:['--import','tsx'],env:{...process.env,NODE_ENV:'production',APP_URL:'',GEMINI_API_KEY:'',CAREBRIDGE_DATA_DIR:folder}});
    try{
      const [port]=await once(child,'message',{signal:AbortSignal.timeout(20000)});
      async function call(route,data,status=200){
        const r=await fetch('http://127.0.0.1:'+port+'/api/'+route,{method:data?'POST':'GET',headers:{cookie,'x-carebridge':'1','content-type':'application/json'},body:JSON.stringify(data)});
        assert.equal(r.status,status,route);
        if(route==='auth/login')cookie=r.headers.getSetCookie().find(h=>h.startsWith('__Host-carebridge=')).split(';')[0];
        if(status!==204)return r.json();
      }
      if(!i){
        await call('auth/register',credentials,201);
        patient=(await call('auth/login',credentials)).user.id;
        await call('profile',{...credentials,fullName:'Saved name'});
        await call('personal-schedule',{action:'add',name:'QA medication',time:'15:40',today:'2026-12-22',dose:'test'});
      }else{
        assert.equal((await call('auth/session')).user.id,patient);
        assert.equal((await call('state')).state.patient.name,'Saved name');
        await call('auth/logout',{},204);
        await call('state',undefined,401);
        assert.equal((await call('auth/login',credentials)).user.id,patient);
        assert.equal((await call('state')).state.personalSchedule.length,1);
      }
    }finally{child.disconnect();await once(child,'exit')}
  }
  const db=new (require('node:sqlite').DatabaseSync)(path.join(folder,'carebridge.sqlite'),{readOnly:true});
  assert.equal(db.prepare('SELECT count(*) n FROM charts').get().n,1);
  db.close();
  console.log('Restart, remembered patient session, logout, profile, single chart and medication persistence passed.');
}
main().catch(e=>{console.error(e.message);process.exit(1)});
