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

  const doctors=[1,2].map(n=>({...credentials,role:'doctor',email:randomUUID()+'@example.org',authority:'QA Council',registration:'A'+n,specialization:'General'}));
  for(const stage of ['before','prototype','after']){
    const local=stage==='prototype';
    const child=fork(__filename,[],{execArgv:['--import','tsx'],env:{...process.env,NODE_ENV:local?'development':'production',npm_lifecycle_event:local?'dev':'start',CAREBRIDGE_PROTOTYPE:'1',APP_URL:'',GEMINI_API_KEY:'',DISABLE_HMR:'true',CAREBRIDGE_DATA_DIR:folder}});
    try{
      const [port]=await once(child,'message',{signal:AbortSignal.timeout(30000)});
      async function call(route,data,status=200,cookie='',patient=''){
        const r=await fetch('http://127.0.0.1:'+port+'/api/'+route,{method:data?'POST':'GET',headers:{cookie,'x-patient-id':patient,'x-carebridge':'1','content-type':'application/json'},body:JSON.stringify(data)});
        assert.equal(r.status,status,stage+' '+route+' '+r.status+' expected '+status);
        if(status!==200)return;
        if(route==='auth/login')return {id:(await r.json()).user.id,cookie:r.headers.getSetCookie().find(h=>h.startsWith('carebridge_dev=')).split(';')[0]};
        return r.json();
      }
      if(stage==='before'){
        for(const user of [credentials,...doctors])await call('auth/register',user,201);
      }else if(local){
        const [p,a,b]=await Promise.all([credentials,...doctors].map(u=>call('auth/login',u)));
        const chart=(d,status)=>call('state',undefined,status,d.cookie,p.id);
        await chart(a,403);
        await call('access/doctors',{email:doctors[0].email},204,p.cookie);
        await chart(a,200);
        await chart(b,403);
        const helper={...credentials,role:'caregiver',email:randomUUID()+'@example.org'};
        const {code}=await call('access/invitations',{email:helper.email},200,p.cookie);
        await call('auth/register',{...helper,invitation:code},201);
        const h=await call('auth/login',helper);
        const share=(route,data,status=204)=>call(route,data,status,h.cookie,p.id);
        const get=()=>share('shared',undefined,200);
        await share('shared',undefined,403);
        await call('access/'+h.id+'/approve',{},204,p.cookie);
        const grant=permissions=>call('consent',{memberId:h.id,permissions},200,p.cookie);
        const health={metric:'Blood pressure',value:120,lower:76};
        await share('care/health',health,403);
        await share('care/visits',{action:'book'},403);
        const initial=await get();
        assert.equal(initial.emergency,null);
        assert.deepEqual(initial.doctors,[]);
        await grant({health:true,recordHealth:true,requestVisits:true,approveAppointments:true,viewSchedule:true,logDoses:true,prescriptions:true,emergency:true});
        await share('care/health',{...health,lower:123},400);
        await share('care/health',health);
        assert.equal((await chart(a,200)).state.observations[0].lower,76);
        assert.equal((await get()).doctors[0].id,a.id);
        await share('clinical/prescriptions',{},403);
        const day=new Date().toLocaleDateString('sv-SE');
        await call('personal-schedule',{action:'add',name:'QA',dose:'QA',time:'09:10',today:day},200,p.cookie);
        const dose={day,medId:(await get()).personal[0].id,status:'missed'};
        await share('care/personal',dose);
        await share('care/personal',dose,409);
        assert.equal((await chart(a,200)).state.auditLogs[0].actorRole,'caregiver');
        for(const action of ['book','reschedule','cancel']){
          const visit=(await get()).appointments[0]?.id;
          const dateTime=action==='book'?'2035-05-10T11:30':'2035-05-12T12:30';
          await share('care/visits',{action,doctorId:a.id,dateTime,visit});
          const decision={id:(await get()).visits[0].id,accept:true};
          await share('care/decision',decision,403);
          await call('care/decision',decision,403,p.cookie);
          await call('care/decision',decision,204,a.cookie,p.id);
          assert.equal((await get()).appointments[0]?.dateTime,action==='cancel'?undefined:dateTime);
        }
        await share('care/reads',{events:['test-event']});
        assert.deepEqual(await share('care/reads',undefined,200),['test-event']);
        for(const byId of [true,false]){
          const person={...credentials,email:randomUUID()+'@example.org'};
          await call('auth/register',person,201);
          const q=await call('auth/login',person);
          await share('connections/link',{target:byId?q.id:person.email});
          await call('shared',undefined,403,h.cookie,q.id);
          await call('access/'+h.id+'/approve',{},204,q.cookie);
          assert.deepEqual((await call('shared',undefined,200,h.cookie,q.id)).observations,[]);
        }
        await grant({recordHealth:false});
        await share('care/health',health,403);
        await call('access/'+h.id+'/revoke',{},204,p.cookie);
        await share('shared',undefined,403);
        await share('care/personal',dose,403);
        console.log('Caregiver linking, observations, consent, visits, receipts, dose audit and revocation passed.');
        await call('access/'+a.id+'/revoke',{},204,p.cookie);
        await chart(a,403);
        const user={...doctors[0],email:randomUUID()+'@example.org',authority:undefined};
        await call('auth/register',user,400);
        await call('auth/register',{...user,hospital:'QA Hospital'},201);
        await call('auth/login',user);
      }else{
        for(const d of doctors)await call('auth/login',d,403);
      }
    }finally{child.disconnect();await once(child,'exit')}
  }
  const db=new (require('node:sqlite').DatabaseSync)(path.join(folder,'carebridge.sqlite'),{readOnly:true});
  assert.equal(db.prepare("SELECT count(*) n FROM accounts WHERE prototypeOnly=1 AND status='active' AND verifiedAt IS NULL AND doctorMode IS NULL").get().n,3);
  db.close();
  console.log('Prototype activation, hospital validation, consent, isolation, revocation and production denial passed.');
}
main().catch(e=>{console.error(e);process.exit(1)});
