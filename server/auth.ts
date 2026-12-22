import {installRecovery} from './recovery.ts';
import {eligible,installWorkspace,openWorkspace,resolveReview,reviewWindow,workspace} from './workspaces.ts';
import {completeEnrollment,installClinical,installEnrollment} from './clinical.ts';
import {consumeInvite,prototype,synthetic,chart,writeChart} from './database.ts';
import {addRequest,redeem,decideConnection,notifyConnections,observeConnections} from './connections.ts';
import express,{type Express,type Request,type Response,type RequestHandler} from 'express';
import {randomUUID,scrypt,timingSafeEqual} from 'node:crypto';
import {db,one,digest,token,transaction,emptyChart,emailAddress,invite,type Account} from './database.ts';
import type {UserRole} from '../src/types/carebridge.ts';

const production=process.env.NODE_ENV==='production';
const cookie=synthetic?'carebridge_isolated':production?'__Host-carebridge':'carebridge_dev';
const lifetime=8*3600000;
const idle=30*60000;
const rememberedLife=30*86400000,rememberedIdle=7*86400000;
const preference=cookie+'_email';
const options={httpOnly:true,sameSite:'strict' as const,secure:production,path:'/'};
const roleOf=(role:unknown)=>role==='doctor'?'clinician':role==='patient'||role==='caregiver'?role:null;
const field=(v:unknown,max=120)=>typeof v==='string' && v.trim().length<=max && !/[\x00-\x1f\x7f]/.test(v)?v.trim():'';
function derive(password:string,salt:string) {
  return new Promise<Buffer>((resolve,reject)=>scrypt(password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024},
    (error,hash)=>error?reject(error):resolve(hash)));
}
async function hashPassword(password:string){
  const salt=token();
  return 'scrypt-v1:'+salt+':'+(await derive(password,salt)).toString('hex');
}
const council=(s:string)=>s.normalize('NFKC').trim().replace(/\s+/g,' ').toUpperCase();
const license=(s:string)=>council(s).replace(/\s+/g,'');
db.function('council_key',{deterministic:true},v=>typeof v==='string'?council(v):null);
db.function('license_key',{deterministic:true},v=>typeof v==='string'?license(v):null);
function checkRegistration(authority:string,registration:string,except=''){
  if(one(`SELECT id FROM accounts WHERE role='clinician' AND id<>? AND council_key(authority)=? AND license_key(registration)=?`,except,authority,registration))
    throw Error('Registration reserved');
}
const reserved='This council and registration number are already on file. Use your original email to log in or resume verification.';
function sessionId(req:Request,name=cookie) {
  const value=req.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1);
  return digest(value || '');
}
export function identify(req:Request) {
  const now=Date.now();
  const key=sessionId(req);
  const account=one<Account>(`SELECT a.id,a.fullName,a.email,a.phone,a.role,a.status,a.prototypeOnly,a.doctorMode,a.verifiedAt,a.verifiedUntil FROM accounts a JOIN sessions s ON a.id=s.account
    WHERE s.digest=? AND s.expires>? AND s.lastSeen>CASE WHEN s.remembered=1 THEN ? ELSE ? END AND a.status='active'`,key,now,now-rememberedIdle,now-idle);
  if(account&&!eligible(req,account))return;
  if(account && !req.originalUrl.startsWith('/api/auth/session')) db.prepare('UPDATE sessions SET lastSeen=? WHERE digest=?').run(now,key);
  return account;
}
function profile(user:Account) {
  const hospital=user.role==='clinician'?workspace(user.id):undefined;
  const patients=db.prepare(`SELECT a.id,a.fullName FROM accounts a JOIN grants g ON a.id=g.patient
    WHERE g.member=? AND g.approved=1 AND g.closed IS NULL AND a.status='active' AND g.hospital IS ? AND g.prototypeOnly=?`).all(user.id,hospital?.id??null,user.prototypeOnly??0);
  // Never disclose patient identifiers for pending or closed requests.
  const requests=user.role==='caregiver'?db.prepare(`SELECT requestedAt,coalesce(closed,'pending') AS status
    FROM grants WHERE member=? AND approved=0 ORDER BY requestedAt DESC`).all(user.id):[];
  return {id:user.id,fullName:user.fullName,email:user.email,phone:user.phone,role:user.role,patients,requests,hospital,doctorMode:user.doctorMode};
}
export function fail(res:Response,status:number,error:string){res.status(status).json({error});}
const limits=new Map<string,{until:number;count:number}>();
function limited(key:string,max:number) {
  const now=Date.now();
  if(limits.size>5000) for(const [k,v] of limits) if(v.until<=now) limits.delete(k);
  let counter=limits.get(key);
  if(!counter || counter.until<=now) {
    counter={until:now+600000,count:0};
    limits.set(key,counter);
  }
  return ++counter.count>max;
}
let busy=0;
async function authenticate(req:Request,res:Response,register:boolean,resubmit=false) {
  const body=req.body??{};
  const email=emailAddress(body.email);
  const originalEmail=resubmit?emailAddress(body.originalEmail):email;
  if(resubmit&&(!originalEmail||body.role!=='doctor'))return fail(res,400,'Enter your registered doctor email.');
  const role=roleOf(body.role);
  if(prototype&&resubmit)return fail(res,400,'Log in with your doctor account.');
  const password=body.password;
  if(limited('ip:'+req.ip,60)|| (originalEmail && limited('email:'+originalEmail,12)) ||busy>=4)
    return fail(res,429,'Too many attempts. Please try again later.');
  if(!email||!role||typeof password!=='string'||!password.trim()||password.length>256)
    return fail(res,400,'Enter a valid email, password and account type.');
  busy++;
  try {
    if(register){
      const fullName=field(body.fullName);
      const phone=field(body.phone,32).replace(/ /g,'');
      if(fullName.length<2||!/^\+?\d{7,15}$/.test(phone)||password.length<15||body.confirm!==password)
        return fail(res,400,'Check your name, phone and matching passwords of 15 to 256 characters.');
      const specialization=role==='clinician'?field(body.specialization):null;
      const academic=prototype&&role==='clinician';
      const hospital=academic?field(body.hospital):undefined;
      if(academic&&(!hospital||!/[\p{L}\p{N}]/u.test(hospital)))return fail(res,400,'Enter your hospital name.');
      const authority=role==='clinician'&&!academic?council(field(body.authority)):null;
      const registration=role==='clinician'?license(field(body.registration,64))||null:null;
      if(academic&&body.registration&&(!registration||registration.length>64||!/[\p{L}\p{N}]/u.test(registration)))
        return fail(res,400,'Check your registration number or leave it blank.');
      if(academic&&(!specialization||!/[\p{L}]/u.test(specialization)||!/[\p{L}]/u.test(fullName)))
        return fail(res,400,'Enter a full name and specialization.');
      if(role==='clinician' && !academic && (!authority||!registration||!specialization||
          !/\p{L}/u.test(fullName)||!/^.*\p{L}.*$/u.test(authority)||!/\p{L}/u.test(specialization)||
          authority.length>120||registration.length>64||!/[\p{L}\p{N}]/u.test(registration)))
        return fail(res,400,'Check the name, medical council, registration number and specialization.');
      if(resubmit){
        const row=one<Account & {rejectedAt:number|null}>("SELECT * FROM accounts WHERE email=? AND role='clinician' AND status='pending'",originalEmail);
        const [,salt,expected]=row?.passwordHash.split(':')??['',token(),'0'.repeat(128)];
        const matches=timingSafeEqual(await derive(password,salt),Buffer.from(expected,'hex'));
        if(!row||!matches)return fail(res,403,'Check the existing password and application status.');
        try{
          const result=transaction(()=>{
            checkRegistration(authority!,registration!,row.id);
            const saved=db.prepare(`UPDATE accounts SET fullName=?,email=?,phone=?,authority=?,registration=?,specialization=?,
            rejectedAt=NULL,rejectionReason=NULL,verifiedAt=NULL,reviewUntil=?,doctorMode=?,status=? WHERE id=? AND role='clinician' AND status='pending' AND rejectedAt IS ? AND reviewUntil IS ? AND passwordHash=?`)
            .run(fullName,email,phone,authority,registration,specialization,Date.now()+reviewWindow,null,'pending',row.id,row.rejectedAt,row.reviewUntil??null,row.passwordHash);
            if(saved.changes){
              if(!workspace(row.id))openWorkspace(row.id,fullName);
              db.prepare('DELETE FROM password_resets WHERE account=?').run(row.id);
            }
            return saved;
          });
          if(!result.changes)return fail(res,409,'Application changed. Check its status again.');
        }catch(error){
          if(error instanceof Error&&error.message==='Registration reserved')return fail(res,409,reserved);
          if(error instanceof Error&&error.message.includes('UNIQUE constraint'))return fail(res,409,'Email or professional registration already in use.');
          throw error;
        }
        res.json({pending:true});return;
      }
      const key=role==='caregiver'?digest(field(body.invitation,64)):'';
      const invitation=()=>one<{patient:string|null}>('SELECT patient FROM invitations WHERE digest=? AND email=? AND role=? AND patient IS NOT NULL AND usedAt IS NULL AND cancelledAt IS NULL AND expires>?',key,email,role,Date.now());
      if(role==='caregiver'&&!invitation()) return fail(res,400,'This invitation is invalid or expired.');
      const hash=await hashPassword(password);
      const id=randomUUID();
      try {
        const patient=transaction(()=>{
          if(role==='clinician'&&!academic)checkRegistration(authority!,registration!);
          const grant=role==='caregiver'?invitation():null;
          if(role==='caregiver' && !grant) throw Error('Invalid invitation');
          db.prepare(`INSERT INTO accounts(id,email,fullName,phone,role,passwordHash,authority,registration,specialization,status)
            VALUES(?,?,?,?,?,?,?,?,?,?)`).run(id,email,fullName,phone,role,hash,authority,registration,specialization,role==='clinician'?'pending':'active');
          if(role==='clinician')openWorkspace(id,fullName,hospital);
          if(role==='patient'){
            db.prepare('INSERT INTO charts(patient,body) VALUES(?,?)').run(id,JSON.stringify(emptyChart(fullName)));
            if(body.enrollment)completeEnrollment(body.enrollment,email,id,body.share);
          }
          else if(role==='caregiver'){
              consumeInvite(key,id);
              if(!grant?.patient||!addRequest(grant.patient,id))throw Error('Invalid connection');
              return grant.patient;
          }
        });
        if(patient)notifyConnections(patient);
       } catch (error) {
        const reason=error instanceof Error ? error.message : '';
        if(reason==='Invalid enrollment')return fail(res,400,'Registration link expired or patient consent missing.');
        if(reason.includes('UNIQUE constraint failed: accounts.email'))
          return fail(res,409,'This email is already registered. Log in with your existing account or use a different email.');
        if(reason==='Registration reserved'||reason.includes('UNIQUE constraint failed: accounts.authority, accounts.registration'))
          return fail(res,409,reserved);
        if(reason==='Invalid invitation'||reason==='Invalid connection')
          return fail(res,400,'This invitation is no longer valid. Request a new code.');
        return fail(res,503,'Account registration is temporarily unavailable. Please try again later.');
      }
      res.status(201).json({pending:role==='clinician'?!prototype:role==='caregiver'});return;
    }
    const row=one<Account>('SELECT * FROM accounts WHERE email=?',email);
    const [,salt,expected]=row?.passwordHash.split(':')??['',token(),'0'.repeat(128)];
    const matches=timingSafeEqual(await derive(password,salt),Buffer.from(expected,'hex'));
    if(!row||!matches||row.role!==role||!one('SELECT 1 FROM accounts WHERE id=? AND passwordHash=?',row.id,row.passwordHash)) return fail(res,401,'The email, password or selected role is incorrect.');
    if(role==='clinician'&&!prototype){
      if(row.status==='pending'||(row.verifiedUntil!=null&&row.verifiedUntil<=Date.now()))resolveReview(row.id);
      if(body.resume===true){
        const application=one(`SELECT email,fullName,phone,authority,registration,specialization,rejectionReason,reviewUntil
          FROM accounts WHERE id=? AND role='clinician' AND status='pending'`,row.id);
        if(application){res.status(403).json({error:'Review your saved application.',application});return;}
      }
      const rejected=one<{rejectionReason:string|null}>(`SELECT email,fullName,phone,authority,registration,specialization,rejectionReason
        FROM accounts WHERE id=? AND status='pending' AND rejectedAt IS NOT NULL`,row.id);
      if(rejected){
        res.status(403).json({error:'Rejected. Correct your details and resubmit for verification.',application:rejected});return;
      }
      const waiting=one<{reviewUntil:number}>("SELECT reviewUntil FROM accounts WHERE id=? AND status='pending'",row.id);
      if(waiting)return fail(res,403,'Pending Verification. Contact hospital credentialing with application ID '+row.id+'. Review expires '+new Date(waiting.reviewUntil).toISOString().slice(0,10)+'. You can then correct and resubmit.');
    }
    const active=one<Account>("SELECT * FROM accounts WHERE id=? AND status='active'",row.id);
    if(!active||!eligible(req,active)) return fail(res,403,'Account access is unavailable.');
    const secret=token(),now=Date.now();
    const remember=role!=='caregiver'&&body.remember===true;
    const age=remember?rememberedLife:lifetime;
    db.prepare('DELETE FROM sessions WHERE digest=? OR expires<=? OR lastSeen<=CASE WHEN remembered=1 THEN ? ELSE ? END').run(sessionId(req),now,now-rememberedIdle,now-idle);
    db.prepare('INSERT INTO sessions(digest,account,expires,lastSeen,remembered) VALUES(?,?,?,?,?)').run(digest(secret),active.id,now+age,now,Number(remember));
    if(role!=='caregiver'){
      db.prepare('DELETE FROM login_preferences WHERE digest=? OR expires<=?').run(sessionId(req,preference),now);
      if(remember){
        const hint=token();
        db.prepare('INSERT INTO login_preferences VALUES(?,?,?)').run(digest(hint),active.id,now+age);
        res.cookie(preference,hint,{...options,maxAge:age});
      }else res.clearCookie(preference,options);
    }
    res.cookie(cookie,secret,remember||role==='caregiver'?{...options,maxAge:age}:options).json({user:profile(active)});
  } finally {busy--;}
}

const signedIn:RequestHandler=(req,res,next)=>{
  const user=identify(req);
  if(!user || (req.get('x-account-id') && req.get('x-account-id')!==user.id)) return fail(res,401,'Please log in.');
  res.locals.user=user;
  next();
};
export function requireRole(role:UserRole):RequestHandler {
  return (_req,res,next)=>res.locals.user.role===role?next():fail(res,403,'Access denied.');
}

export function installAuth(app:Express) {
  app.disable('x-powered-by');
  app.use((req,res,next)=>{
    res.set({'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer'});
    const configured=process.env.APP_URL;
    const hosts=['localhost','127.0.0.1','[::1]'];
    if(configured && /^https?:\/\//.test(configured))hosts.push(new URL(configured).hostname);
    if(!hosts.includes(req.hostname)) return fail(res,403,'Unknown host.');
    next();
  });
  app.use('/api',(req,res,next)=>{
    res.set('Cache-Control','no-store');
    const site=req.get('sec-fetch-site');
    if(site && site!=='none' && site!=='same-origin') return fail(res,403,'Cross-site request blocked.');
    if(req.method!=='GET'&&req.method!=='HEAD'){
      const origin=req.get('origin');
      const expected=!synthetic && process.env.APP_URL && /^https?:\/\//.test(process.env.APP_URL)
        ? new URL(process.env.APP_URL).origin : (production?'https://':'http://')+req.get('host');
      if((origin && origin!==expected)||req.get('x-carebridge')!=='1')
        return fail(res,403,'Invalid request origin.');
    }
    next();
  });
  app.get('/api/auth/options',(req,res)=>{
    const saved=one<{email:string}>(`SELECT a.email FROM login_preferences p JOIN accounts a ON a.id=p.account
      WHERE p.digest=? AND p.expires>? AND a.role=? AND a.status='active'`,sessionId(req,preference),Date.now(),roleOf(req.query.role)||'');
    res.json({email:saved?.email??''});
  });
  app.use('/api/auth',express.json({limit:'8kb'}));
  installRecovery(app,limited,hashPassword);
  installEnrollment(app);
  for(const action of ['register','login','resubmit']){
    app.post('/api/auth/'+action,(req,res,next)=>{authenticate(req,res,action!=='login',action==='resubmit').catch(next);});
  }
  app.post('/api/auth/logout',(req,res)=>{
    db.prepare('DELETE FROM sessions WHERE digest=?').run(sessionId(req));
    res.clearCookie(cookie,options).sendStatus(204);
  });
  app.get('/api/auth/session',(req,res)=>{
    const user=identify(req);
    res.json({user:user?profile(user):null,prototype});
  });
  app.use('/api',signedIn,express.json({limit:'15mb'}));
  installWorkspace(app);
  installClinical(app);
  app.post('/api/profile',requireRole('patient'),async(req,res,next)=>{
    try{
      const account:Account=res.locals.user;
      const name=field(req.body.fullName),phone=field(req.body.phone,32).replace(/ /g,''),email=emailAddress(req.body.email);
      if(name.length<2||!/^\+?\d{7,15}$/.test(phone)||!email)return fail(res,400,'Check your name, email and phone number.');
      const age=req.body.age;
      if(age!==undefined&&age!==''&&(typeof age!=='string'||!/^\d{1,3}$/.test(age)||Number(age)>130))
        return fail(res,400,'Check the age.');
      if(email!==account.email){
        const current=one<Account>('SELECT * FROM accounts WHERE id=?',account.id)!;
        const [,salt,expected]=current.passwordHash.split(':');
        const pw=req.body.password;
        if(typeof pw!=='string'||pw.length>256||limited('profile:'+account.id,8)||!timingSafeEqual(await derive(pw,salt),Buffer.from(expected,'hex'))||identify(req)?.id!==account.id)
          return fail(res,403,'Confirm your current password to change email.');
      }
      transaction(()=>{
        const {state,revision}=chart(account.id);
        state.patient.name=name;
        if(age!==undefined)state.patient.age=Number(age);
        db.prepare('UPDATE accounts SET fullName=?,phone=?,email=? WHERE id=?').run(name,phone,email,account.id);
        writeChart(account.id,state,revision);
      });
      res.json({saved:true});
    }catch(e){if(e instanceof Error&&e.message.includes('UNIQUE constraint'))return fail(res,409,'Email already registered.');next(e)}
  });
  app.get('/api/connections/events',observeConnections);
  app.post('/api/connections/link',requireRole('caregiver'),(req,res)=>{
    const member=res.locals.user.id, target=field(req.body?.target,254);
    if(!target||(!emailAddress(target)&&!/^[-a-f0-9]{36}$/i.test(target)))return fail(res,400,'Enter a patient ID or email address.');
    if(limited('link:'+member,10))return fail(res,429,'Please wait before sending more requests.');
    const patient=one<{id:string}>("SELECT id FROM accounts WHERE role='patient' AND status='active' AND (id=? OR email=?)",target,target.toLowerCase());
    if(patient&&!one('SELECT 1 FROM grants WHERE patient=? AND member=?',patient.id,member)&&addRequest(patient.id,member))notifyConnections(patient.id);
    // Do not expose whether an address is registered.
    res.sendStatus(204);
  });
  app.post('/api/connections',requireRole('caregiver'),(req,res)=>{
    const user:Account=res.locals.user;
    if(limited('redeem:'+user.id,20))return fail(res,429,'Too many codes. Please try again later.');
    const patient=redeem(digest(field(req.body?.invitation,64)),user);
    if(!patient)return fail(res,400,'Invalid, expired or already used invitation. Check the email and code.');
    notifyConnections(patient);
    res.status(201).json({status:'pending'});
  });
  app.use('/api/access',requireRole('patient'));
  app.post('/api/access/invitations',(req,res)=>{
    const email=emailAddress(req.body?.email);
    if(!email) return fail(res,400,'Enter a valid caregiver email.');
    if(limited('invite:'+res.locals.user.id,20)) return fail(res,429,'Please wait before inviting more caregivers.');
    if(one(`SELECT 1 FROM grants g JOIN accounts a ON a.id=g.member WHERE g.patient=? AND a.email=? AND g.closed IS NULL`,
      res.locals.user.id,email))return fail(res,409,'This connection is already pending or approved.');
    if(one("SELECT id FROM accounts WHERE email=? AND (role!='caregiver' OR status!='active')",email))
      return fail(res,400,'This email cannot receive a caregiver invitation.');
    res.json({code:invite(email,res.locals.user.id)});
  });
  app.get('/api/access',(req,res)=>{
    const members=db.prepare(`SELECT a.id,a.fullName,a.email,a.role,g.approved FROM accounts a JOIN grants g ON a.id=g.member
      WHERE g.patient=? AND g.closed IS NULL AND a.status!='revoked'`).all(res.locals.user.id);
    const invitations=db.prepare(`SELECT email,expires,usedAt,cancelledAt FROM invitations
      WHERE patient=? AND role='caregiver' ORDER BY rowid DESC`).all(res.locals.user.id);
    const closed=db.prepare(`SELECT a.email,a.role,g.closed FROM grants g JOIN accounts a ON a.id=g.member
      WHERE g.patient=? AND g.closed IS NOT NULL`).all(res.locals.user.id);
    res.json({members,invitations,closed});
  });
  app.post('/api/access/doctors',(req,res)=>{
    const doctor=one<Account>("SELECT * FROM accounts WHERE role='clinician' AND email=? AND status='active'",emailAddress(req.body?.email));
    if(!doctor||!eligible(req,doctor)) return fail(res,404,'No active doctor found for this email.');
    db.prepare('INSERT INTO grants(patient,member,approved,hospital,prototypeOnly) VALUES(?,?,1,?,?) ON CONFLICT(patient,member) DO UPDATE SET approved=1,closed=NULL,hospital=excluded.hospital,prototypeOnly=excluded.prototypeOnly').run(res.locals.user.id,doctor.id,workspace(doctor.id)!.id,doctor.prototypeOnly??0);
    res.sendStatus(204);
  });
  app.post('/api/access/:member/:action',decideConnection);
}
