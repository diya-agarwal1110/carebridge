// Real HTTP sessions and an isolated database. No live Gemini calls or real accounts.
const assert=require('node:assert/strict')
const failures=new Set()
const {chromium}=require('playwright-core');
const fs=require('fs'),os=require('os'),path=require('path'),crypto=require('crypto');
const {execFileSync}=require('child_process');
process.env.CAREBRIDGE_DATA_DIR=fs.mkdtempSync(path.join(os.tmpdir(),'cb-edge-'));
const prototype=process.argv.includes('--prototype')
if(prototype)Object.assign(process.env,{npm_lifecycle_event:'dev',CAREBRIDGE_PROTOTYPE:'1',DISABLE_HMR:'true'})
process.env.NODE_ENV=prototype?'development':'production';process.env.APP_URL='';process.env.GEMINI_API_KEY='';
(async()=>{
const {createServer}=await import('../server.ts');
const server=await createServer(0);if(!server.listening)await require('events').once(server,'listening');
const url='http://127.0.0.1:'+server.address().port+'/';
process.env.APP_URL=new URL(url).origin;
const b=await chromium.launch({channel:'msedge',headless:true});
try{
const password=crypto.randomBytes(16).toString('hex');
const cli=(action,value)=>execFileSync(process.execPath,['--import','tsx','server/doctors.ts',action,value,...(action==='approve'?['QA-reference']:[])],{encoding:'utf8'}).trim();
async function page(){
const p=await b.newPage();p.setDefaultTimeout(10000)
p.on('pageerror',e=>failures.add('Page: '+e.message))
p.on('console',m=>{
 if(!['warning','error'].includes(m.type()))return
 const text=m.text()

 if(text==='Failed to load resource: net::ERR_FAILED' && /\/api\/(tasks|appointments\/[^/]+\/ack)$/.test(m.location().url))return
 if(text.startsWith('Failed to load resource: the server responded with a status of'))return // Checked on response.
 failures.add('Console: '+text.slice(0,170))
})
p.on('response',r=>{
 const route=new URL(r.url()).pathname
 const expected=(r.status()===409 && route==='/api/auth/register') || (r.status()===403 && route==='/api/auth/login') ||
   (r.status()===503 && (route.endsWith('/extract')||route==='/api/voice/ask')) || (r.status()===400 && route==='/api/connections')
 if(r.status()>=400&&!expected)failures.add(r.status()+' '+route)
})
await p.addInitScript(()=>{window.print=()=>{window.printRequested=true}})
await p.goto(url,{waitUntil:'domcontentloaded'});return p;}
const email=r=>r+'@example.test';
async function flow(p,r,code){
await p.locator('.access-card.'+r).click();
await p.locator('.access-links a').click();
await p.locator('[name=fullName]').fill(r+' person');
await p.locator('[name=phone]').fill('1234567890');
if(code)await p.locator('[name=invitation]').fill(code);
if(r==='doctor'){assert.equal(await p.locator('[name=invitation]').count(),0);await p.locator('[name=specialization]').fill('General Medicine');if(prototype)await p.locator('[name=hospital]').fill('QA Clinic');else {await p.locator('[name=authority]').fill('Test Council');await p.locator('[name=registration]').fill('TEST-001')}}
await p.locator('[name=email]').fill(email(r));await p.locator('#password').fill(password);await p.locator('#confirm').fill(password);
await p.locator('.access-submit').click();await p.locator('[role=alert]').waitFor()
console.log(r,await p.locator('[role=alert]').textContent());
if(r==='patient'){
 await p.locator('[name=fullName]').fill('patient person')
 await p.locator('[name=phone]').fill('1234567890')
 await p.locator('[name=email]').fill(email(r))
 await p.locator('#password').fill(password)
 await p.locator('#confirm').fill(password)
 await p.locator('.access-submit').click()
 await p.getByText(/email is already registered/).waitFor()
 await p.getByText('Go to login').click()
}else if(r!=='doctor')await p.locator('.access-links a').click();
await p.getByRole('link',{name:'Forgot password?',exact:true}).waitFor();
assert.equal(await p.locator('[name=email]').inputValue(),email(r))
assert.equal(await p.locator('#password').inputValue(),'')
await p.locator('[name=email]').fill(email(r));await p.locator('#password').fill(password);
}
async function login(p){
await p.locator('.access-submit').click();
await p.locator('#dashboard-title').waitFor();
console.log('logged in',await p.locator('#dashboard-title').textContent());
await p.reload({waitUntil:'domcontentloaded'});await p.locator('#dashboard-title').waitFor();
}
const patient=await page()
await patient.getByText('Need help?').click()
await patient.getByLabel('Close',{exact:true}).click()
for(const r of ['patient','doctor','caregiver']){
 await patient.locator('.access-card.'+r).click()
 await patient.locator('.access-forgot').click()
 await patient.getByText('Request reset link',{exact:true}).waitFor()
 assert(await patient.locator('.access-submit').isEnabled())
 await patient.getByText('Back to login').click()
 await patient.getByText('All roles').click()
}
await flow(patient,'patient');await login(patient);
await patient.locator('.dash-sidebar [href$="/invites"]').click();
await patient.locator('.dash-panel input[type=email]').first().fill(email('caregiver'));
await patient.getByText('Generate invitation code').click();const code=await patient.locator('code').first().textContent();
const helper=await page();await flow(helper,'caregiver',code);
await login(helper)
await helper.getByText('Pending patient approval').waitFor()
patient.on('dialog',d=>d.accept())
await patient.getByRole('button',{name:'Reject',exact:true}).click()
await helper.getByText('Request rejected',{exact:true}).waitFor()
await helper.locator('[name=invitation]').fill('invalid')
await helper.getByText('Submit connection request').click()
await helper.getByRole('alert').waitFor()
await patient.locator('.dash-panel input[type=email]').first().fill(email('caregiver'))
await patient.getByText('Generate invitation code').click()
const newCode=await patient.locator('code').first().textContent()
assert(newCode!==code)
await helper.locator('[name=invitation]').fill(newCode)
await helper.getByText('Submit connection request').click()
await helper.getByText('Pending patient approval').waitFor()
await patient.getByRole('button',{name:'Approve',exact:true}).click();
await patient.getByText('Revoke access').first().waitFor();await helper.getByText(/No medical information shared/).waitFor()
const {db}=await import('../server/database.ts');
const doctor=await page();await flow(doctor,'doctor');
if(!prototype){
await doctor.locator('.access-submit').click()
await doctor.getByText(/Pending Verification/).waitFor()

await doctor.getByText('Resume verification',{exact:true}).click()
await doctor.locator('[name=email]').fill(email('doctor'))
await doctor.locator('#password').fill(password)
await doctor.getByText('Open my application').click()
await doctor.getByText('Review doctor registration').waitFor()
assert.equal(await doctor.getByLabel('Medical registration number').inputValue(),'TEST-001')
await doctor.locator('#password').fill(password)
await doctor.locator('#confirm').fill(password)
await doctor.getByText('Resubmit for verification').click()
await doctor.waitForURL('**/#/doctor/login')
await doctor.locator('[name=email]').fill(email('doctor'))
await doctor.locator('#password').fill(password)
const doctorId=db.prepare("SELECT id FROM accounts WHERE role='clinician'").get().id;
cli('reject',doctorId)
await doctor.locator('.access-submit').click()
await doctor.getByText(/Rejected\. /).waitFor()
await doctor.getByLabel('Specialization').fill('Family Medicine')
await doctor.locator('#password').fill(password)
await doctor.locator('#confirm').fill(password)
await doctor.getByText('Resubmit for verification').click()
await doctor.getByText(/Pending Verification/).waitFor()
cli('approve',doctorId)
await doctor.locator('[name=email]').fill(email('doctor'))
await doctor.locator('#password').fill(password)
}
await patient.locator('.dash-panel input[type=email]').nth(1).fill(email('doctor'));
await patient.getByText('Grant doctor access').click();await patient.getByText('Doctor access granted.').waitFor();
const {chart,writeChart}=await import('../server/database.ts');
const {createInitialSeedState}=await import('../server/seedState.ts');
const id=db.prepare("SELECT id FROM accounts WHERE role='patient'").get().id;
const {state,revision}=chart(id);
const fixture=createInitialSeedState().reconciliationCases[0];
state.reconciliationCases=[{...fixture,status:'pending',reviewerName:undefined,reviewerNote:undefined,reviewedAt:undefined}];
writeChart(id,state,revision);
await login(doctor);await doctor.getByText(prototype?/Manage your hospital details/:/Doctor verification.*Approved/).waitFor();await doctor.getByText('Open review queue').waitFor();

async function tab(p,name){await p.locator('.dash-sidebar [href$="/'+name+'"]').click();console.log(name)}
const btn=(p,name)=>p.getByRole('button',{name,exact:true}).first().click()
const field=(p,key,v)=>p.locator('[name="'+key+'"]').fill(v)
for(let i=0;i<3;i++) {
const wait=patient.waitForResponse(r=>r.url().endsWith('/api/consent'));
await btn(patient,'Restricted');await wait;await patient.waitForTimeout(250)
}
await tab(patient,'labs')
for(const [file,date,n] of [['a.csv','2026-01-01',5],['b.csv','2026-01-02',9]]){
await patient.locator('input[name=file]').setInputFiles({name:file,mimeType:'text/csv',buffer:Buffer.from('test,value,unit,low,high\nExample,'+n+',u,1,8')})
await field(patient,'date',date);await btn(patient,'Upload to vault')
await patient.getByText('Saved '+file+' to your vault.').waitFor();
}
await patient.getByText('+4',{exact:true}).waitFor()
await btn(patient,'Preview results with Gemini')
await patient.getByText(/AI extraction is unavailable/).waitFor()
await patient.getByText('+4',{exact:true}).waitFor()
await tab(patient,'records');await patient.getByText(/b.csv .*Lab report/).first().click();await patient.getByText('Original document').waitFor()
await tab(patient,'assistant');await patient.getByText('Multilingual Voice Companion').waitFor()
await patient.locator('label:has-text("Answer using") select').selectOption({index:1})
await btn(patient,'English');await patient.getByText(/Summarize this document/).click()
await patient.getByText(/AI is not configured/).waitFor()
await tab(patient,'reconcile');await patient.locator('textarea').first().fill('Earlier prescription test');await patient.locator('textarea').last().fill('Later prescription test');await patient.getByText('Local text comparison').waitFor()
assert.deepEqual(await patient.locator('section.bg-blue-50 pre').allTextContents(),['Earlier prescription test','Later prescription test'])
assert.equal(await patient.getByText('Run AI Medication Comparison').count(),0)
await btn(patient,'Save text and comparison')
await patient.getByText('Text and comparison saved in Comparison history.').waitFor()
const png=Buffer.from(await patient.evaluate(()=>document.createElement('canvas').toDataURL().split(',')[1]),'base64')
const sheet=await b.newPage()
await sheet.setContent('<p>Test document</p>')
const pdf=await sheet.pdf()
await sheet.close()
const picker=patient.locator('input[type=file]')
const upload=async(i,name,mimeType,buffer)=>{
 const response=patient.waitForResponse(r=>r.url().endsWith('/api/documents')&&r.request().method()==='POST')
 await picker.nth(i).setInputFiles({name,mimeType,buffer})
 return (await response).status()
}
assert.equal(await upload(0,'first.png','image/png',png),201)
assert.equal(await upload(0,'again.png','image/png',png),200)
assert.equal(await upload(1,'second.pdf','application/pdf',pdf),201)
for(const [name,strength] of [['first.png','A'],['second.pdf','B']]){
 const card=patient.locator('article').filter({hasText:name})
 await card.getByText('View / edit details').click()
 await card.getByLabel('Doctor name').fill('Example')
 await card.getByLabel('Prescription date').fill('2026-01-01')
 await card.getByText('Add medicine').click()
 await card.getByLabel('Medicine name').fill('Test entry')
 await card.getByLabel('Strength').fill(strength)
 await card.getByText('Save reviewed details').click()
 await card.getByText(/Doctor · Example/).waitFor()
}
await btn(patient,'Compare saved details')
await patient.getByText(/strength A → B/).waitFor()
await patient.reload()
await patient.locator('summary').filter({hasText:'first.png'}).waitFor()
const otherDevice=await page()
await otherDevice.locator('.access-card.patient').click()
await otherDevice.locator('[name=email]').fill(email('patient'))
await otherDevice.locator('#password').fill(password)
await login(otherDevice)
await tab(otherDevice,'reconcile')
await otherDevice.locator('summary').filter({hasText:'first.png'}).click()
await otherDevice.locator('summary').filter({hasText:'Prior Prescription'}).waitFor()
await otherDevice.getByText(/strength A → B/).waitFor()
const [download]=await Promise.all([otherDevice.waitForEvent('download'),otherDevice.getByText('Download original').first().click()])
assert.deepEqual(fs.readFileSync(await download.path()),pdf)
await otherDevice.close()
console.log('Prescription upload, review, comparison, refresh and second session passed')
await tab(doctor,'clinicalRecords');await doctor.getByText(/a.csv .*Lab report/).first().click();await doctor.getByText('Original document').waitFor()
await tab(doctor,'labReview');await doctor.getByText('Above limit').waitFor()
await tab(doctor,'review');await doctor.getByText('All Cases').waitFor()
for(const label of ['Confirmed','Clarification','Pending','All Cases'])await btn(doctor,label)
await tab(doctor,'verify');await doctor.locator('.clinical-form input').first().waitFor()
for(const input of await doctor.locator('.clinical-form input').all())await input.fill('Test timing')
await btn(doctor,'Clinically Confirm & Publish Schedule')
await doctor.getByText(/Reviewer Log/).waitFor()
await tab(doctor,'medicationReview');await doctor.getByText('Prescription source').first().waitFor()
await tab(doctor,'notes');await field(doctor,'text','Browser note');await btn(doctor,'Save signed note')
await doctor.getByText('Browser note',{exact:true}).first().waitFor()
await tab(doctor,'history');await doctor.getByText('Browser note',{exact:true}).first().waitFor()
await patient.reload({waitUntil:'domcontentloaded'})
await tab(patient,'medicines')
await patient.getByLabel('Medicine name',{exact:true}).fill('Test reminder')
await patient.getByLabel('Prescribed dose and instructions').fill('Test instructions')
await patient.getByLabel('Daily time').fill('08:20')
await btn(patient,'Save medicine')
await patient.getByText('08:20 · Test reminder').waitFor()
await btn(patient,'Mark as taken')
await patient.getByText('Taken today',{exact:true}).waitFor()
await patient.reload()
await patient.getByText('Taken today',{exact:true}).waitFor()
await btn(patient,'Undo taken')
await patient.getByText('Pending today',{exact:true}).waitFor()
await patient.getByText('Remove reminder',{exact:true}).click()
await btn(patient,'Confirm removal')
await patient.getByText('08:20 · Test reminder').waitFor({state:'detached'})
await patient.locator('input[name=reminderTime]').first().fill('13:40');await btn(patient,'Save reminder');await patient.getByText('Saved.',{exact:true}).first().waitFor();await btn(patient,'Missed')
await tab(helper,'alerts');await helper.getByText(/Missed dose alert/).first().waitFor()
await tab(helper,'reminders');await helper.getByText('Personal reminder', {exact:false}).waitFor();await helper.getByText('missed',{exact:true}).first().waitFor()
await tab(patient,'interactions');await patient.getByText('Send names and check labels').waitFor()
await tab(patient,'visit');await field(patient,'doctorName','Doctor');await field(patient,'hospital','Clinic');await field(patient,'dateTime','2031-03-03T11:30');await btn(patient,'Save appointment');await patient.getByText('Saved.',{exact:true}).first().waitFor()
await tab(helper,'appointments');await helper.getByText(/2031-03-03/).waitFor()
await tab(patient,'circle');await patient.locator('select[name=memberId]').selectOption({index:1});await field(patient,'message','Shared test message');await btn(patient,'Share update');await patient.getByText('Saved.',{exact:true}).waitFor()
await tab(helper,'updates');await helper.getByText('Shared test message').waitFor()
await tab(patient,'emergency');await field(patient,'emergencyContactName','Emergency test');await btn(patient,'Save emergency details');await patient.getByText('Saved.',{exact:true}).waitFor();await btn(patient,'View and print emergency card');await patient.getByText('Emergency test',{exact:false}).first().waitFor()
await btn(patient,'Print / Save PDF');assert(await patient.evaluate(()=>window.printRequested))
await patient.getByLabel('Close Medication Passport').click()
await tab(patient,'circle')
const assignee=patient.getByLabel('Task assignee')
const option=assignee.locator('option').filter({hasText:email('caregiver')})
await option.waitFor({state:'attached'})
await assignee.selectOption(await option.getAttribute('value'))
await patient.getByLabel('Task title').fill('Example task')
await patient.getByLabel('Due date').fill('2031-04-05')
await patient.route('**/api/tasks',route=>route.abort('failed'),{times:1})
await btn(patient,'Add')
await patient.getByText(/Could not confirm the update/).waitFor()
assert.equal(await patient.getByLabel('Task title').inputValue(),'Example task')
await btn(patient,'Add')
await patient.getByText('2031-04-05',{exact:true}).waitFor()
const task=patient.getByRole('button',{name:/Example task/})
await task.click()
await patient.locator('button[aria-pressed=true]').filter({hasText:'Example task'}).waitFor()
await helper.reload()
await helper.getByText('Example task',{exact:true}).waitFor()
await helper.getByText(/2031-04-05.*Complete/).waitFor()
await patient.route('**/api/appointments/*/ack',route=>route.abort('failed'),{times:1})
await btn(patient,'Confirm Attendance')
await patient.getByText(/Could not confirm the update/).waitFor()
await btn(patient,'Confirm Attendance')
await patient.getByText('Acknowledged',{exact:true}).first().waitFor()
await tab(patient,'medicines')
for(const action of ['Taken','Skipped','Pending']){
 const saved=patient.waitForResponse(r=>r.url().endsWith('/api/schedule/dose'))
 await btn(patient,action);assert((await saved).ok())
}
await tab(patient,'invites')
for(const permission of ['logDoses','requestVisits','prescriptions','health','recordHealth','emergency']){
 const saved=patient.waitForResponse(r=>r.url().endsWith('/api/consent'))
 await patient.locator('[data-permission="'+permission+'"]').click()
 assert((await saved).ok())
}
await tab(helper,'health')
await helper.locator('select[aria-label=Measurement]').selectOption('Weight')
await field(helper,'value','66')
await btn(helper,'Record observation')
await helper.getByText(/66 kg/).first().waitFor()
await tab(patient,'circle')
await patient.getByText(/66 kg/).first().waitFor()
await tab(helper,'contacts')
await helper.getByText('Emergency test',{exact:true}).waitFor()
await tab(helper,'reminders')
helper.on('dialog',d=>d.accept())
await btn(helper,'Mark taken')
await helper.locator('.pill.taken').first().waitFor()
await tab(helper,'appointments')
await field(helper,'dateTime','2032-02-03T10:15')
await btn(helper,'Request appointment')
await helper.getByText(/book .*pending/).waitFor()
await tab(doctor,'overview')
await btn(doctor,'Accept request')
await helper.getByText(/book .*accepted/).waitFor()
await tab(helper,'alerts')
await btn(helper,'Mark as read')
await helper.getByText('Read',{exact:true}).first().waitFor()
async function navigation(p,role,count,width){
 await p.setViewportSize({width,height:820})
 const mobile=width<=1050
 const menu=p.locator(mobile?'.dash-drawer nav a':'.dash-sidebar nav a')
 assert.equal(await menu.count(),count)
 if(mobile){
   await p.getByLabel('Open navigation').click()
   await p.getByLabel('Close navigation').click()
 }
 for(let i=0;i<count;i++){
  if(mobile)await p.getByLabel('Open navigation').click()
  const link=menu.nth(i),hash=await link.getAttribute('href')
  await link.click()
  await p.waitForFunction(h=>location.hash===h&&document.querySelector('.dash-sidebar a[aria-current]')?.getAttribute('href')===h,hash)
  await p.waitForTimeout(105)
  const layout=await p.evaluate(()=>{
    const overflow=document.documentElement.scrollWidth-innerWidth
    const bad=[...document.querySelectorAll('main button, main input:not(.sr-only),main select,main textarea,main h1,main h2,main a')].filter(el=>{
      const r=el.getBoundingClientRect()
      return r.width && (r.right>innerWidth+2||r.left<0)&& !el.closest('.overflow-x-auto')
    })
    return {overflow,bad:bad.slice(0,3).map(el=>el.tagName+' '+(el.textContent||el.name||'').trim().slice(0,20))}
  })
  if(layout.overflow>1||layout.bad.length)failures.add(width+' '+hash+' '+JSON.stringify(layout))
 }
 console.log(role,width,count,'routes')
 await p.locator('.dash-header a').click()

 for(const label of ['High contrast','Larger text']){
   const toggle=p.getByLabel(label,{exact:true})
   await toggle.check();assert(await toggle.isChecked());await toggle.uncheck()
 }
}
for(const width of [1366,375,768,320]){
 await Promise.all([[patient,'patient',12],[doctor,'doctor',11],[helper,'caregiver',11]].map(([p,role,count])=>navigation(p,role,count,width)))
}
await patient.setViewportSize({width:1366,height:840})
await tab(patient,'invites')
await patient.locator('article').filter({hasText:'caregiver@example.test'}).getByText('Revoke access').click()
await helper.getByLabel('Open navigation').click()
await helper.locator('.dash-drawer [href$="/connected"]').click()
await helper.getByText('Access revoked',{exact:true}).waitFor()
for(const p of [doctor,helper,patient]){
 await btn(p,'Log out');await p.locator('.access-card.patient').waitFor()
 await p.goto(url+'#/doctor/dashboard/overview');await p.locator('.access-forgot').waitFor()
}
// Capture delivery in this isolated process. No request leaves the test server.
const nativeFetch=global.fetch
let resetPath
process.env.RESEND_API_KEY='isolated-key'
process.env.RECOVERY_FROM='app@example.test'
process.env.APP_URL='https://example.test'
global.fetch=async (endpoint,options)=>{
  if(endpoint!=='https://api.resend.com/emails')return nativeFetch(endpoint,options)
  resetPath=JSON.parse(options.body).text.split('/#/')[1]
  return new Response('{}',{status:200})
}
const recoveryPage=await page()
await recoveryPage.goto(url+'#/doctor/forgot')
await recoveryPage.locator('[name=email]').fill(email('doctor'))
// Route the isolated email request through the test API client with the configured HTTPS origin.
await recoveryPage.route('**/api/auth/forgot',async route=>{
  const response=await recoveryPage.request.post(url+'api/auth/forgot',{
    headers:{origin:process.env.APP_URL,'x-carebridge':'1'},data:route.request().postDataJSON()})
  await route.fulfill({response})
})
await recoveryPage.locator('.access-submit').click()
await recoveryPage.getByText(/check your inbox/).waitFor()
assert(resetPath?.startsWith('doctor/reset/'))
process.env.APP_URL=new URL(url).origin
global.fetch=nativeFetch
await recoveryPage.goto(url+'#/'+resetPath)
const replacement=crypto.randomUUID()
await recoveryPage.locator('#password').fill(replacement)
await recoveryPage.locator('#confirm').fill(replacement)
await recoveryPage.locator('.access-submit').click()
await recoveryPage.getByText(/Password updated/).waitFor()
await recoveryPage.locator('[name=email]').fill(email('doctor'))
await recoveryPage.locator('#password').fill(replacement)
await login(recoveryPage)
assert.deepEqual([...failures],[])
console.log('All browser assertions passed')
}finally{
 if(failures.size)console.error('Issues:',[...failures])
 await b.close();server.closeAllConnections();server.close()
}})().catch(error=>{console.error(error.stack);process.exitCode=1})
