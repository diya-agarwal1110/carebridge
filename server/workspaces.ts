import {createPublicKey,randomUUID,verify,randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join,isAbsolute} from 'node:path';
import type {Express,Request} from 'express';
import {db,one,prototype,synthetic,emptyChart,token,type Account} from './database.ts';

export const reviewWindow=7*86400000;
export function eligible(req:Request,user:Account){
  if(user.prototypeOnly&&!prototype)return false;
  if(user.role!=='clinician')return true;
  if(!workspace(user.id))return false;
  if(user.prototypeOnly)return prototype;
  return user.doctorMode==='verified'&&!!user.verifiedAt&&
    (user.verifiedUntil==null||user.verifiedUntil>Date.now());
}
export function workspace(owner:string){
  return one<{id:string;name:string;location:string}>('SELECT id,name,location FROM hospitals WHERE owner=?',owner);
}
export function openWorkspace(id:string,name:string,hospitalName?:string){
  db.prepare('INSERT INTO hospitals(id,owner,name) VALUES(?,?,?)').run(randomUUID(),id,hospitalName||name+' Practice');
  if(prototype){
    db.prepare("UPDATE accounts SET status='active',prototypeOnly=1 WHERE id=?").run(id);
    if(!synthetic)return;
    // Unclaimable generated chart in the process-only training database.
    const patient=randomUUID(),fullName='Sample Patient '+patient.slice(0,4);
    db.prepare("INSERT INTO accounts(id,email,fullName,phone,role,passwordHash,status) VALUES(?,?,?,?,'patient',?,'active')")
      .run(patient,patient+'@example.invalid',fullName,'','disabled:'+token()+':'+randomBytes(64).toString('hex'));
    const chart=emptyChart(fullName);
    chart.patient.age=42;
    db.prepare('INSERT INTO charts(patient,body) VALUES(?,?)').run(patient,JSON.stringify(chart));
    db.prepare('INSERT INTO grants(patient,member,approved,hospital,prototypeOnly) VALUES(?,?,1,?,1)').run(patient,id,workspace(id)!.id);
  }
  else db.prepare('UPDATE accounts SET reviewUntil=? WHERE id=?').run(Date.now()+reviewWindow,id);
}
export function expireReviews(){
  const now=Date.now();
  db.prepare(`DELETE FROM sessions WHERE account IN
    (SELECT id FROM accounts WHERE role='clinician' AND verifiedUntil<=?)`).run(now);
  db.prepare(`UPDATE accounts SET status='pending',verifiedAt=NULL,doctorMode=NULL,reviewUntil=?,verifiedUntil=NULL
    WHERE role='clinician' AND status='active' AND verifiedUntil<=?`).run(now+reviewWindow,now);
  db.prepare(`UPDATE accounts SET rejectedAt=?,rejectionReason='Verification window expired. Check your details and resubmit for verification.'
    WHERE role='clinician' AND status='pending' AND rejectedAt IS NULL AND reviewUntil<=?`).run(now,now);
}

// Only a trusted credentialing service can sign a decision. The application never holds its private key.
export function resolveReview(id:string){
  expireReviews();
  const row=one<Record<string,string|number>>(`SELECT id,email,fullName,authority,registration,specialization,reviewUntil
    FROM accounts WHERE id=? AND role='clinician' AND status='pending' AND rejectedAt IS NULL`,id);
  const dir=process.env.DOCTOR_ATTESTATION_DIR,key=process.env.DOCTOR_ISSUER_PUBLIC_KEY;
  if(!row||!dir||!key||!isAbsolute(dir)||!isAbsolute(key))return;
  try{
    const issuer=createPublicKey(readFileSync(key));
    if(issuer.asymmetricKeyType!=='ed25519')return;
    const {payload,signature}=JSON.parse(readFileSync(join(dir,id+'.json'),'utf8'));
    if(typeof payload!=='string'||typeof signature!=='string'||!verify(null,Buffer.from(payload),issuer,Buffer.from(signature,'base64')))return;
    const proof=JSON.parse(payload);
    if(proof.purpose!=='carebridge-doctor' || Object.keys(row).some(k=>proof[k]!==row[k]) ||
       !Number.isSafeInteger(proof.validUntil)||proof.validUntil<=Date.now()||
       typeof proof.reference!=='string'||!proof.reference.trim()||proof.reference.length>200)return;
    db.prepare(`UPDATE accounts SET doctorMode='verified',status='active',verifiedAt=?,verifiedUntil=?,verificationRef=?
      WHERE id=? AND status='pending' AND rejectedAt IS NULL AND reviewUntil=?`)
      .run(Date.now(),proof.validUntil,proof.reference,id,row.reviewUntil);
  }catch{ /* Missing, malformed or untrusted decisions never authorize a session. */ }
}
export function installWorkspace(app:Express){
  app.post('/api/hospital',(req,res)=>{
    const user:Account=res.locals.user;
    if(user.role!=='clinician'||!eligible(req,user))return res.status(403).json({error:'Doctor access required.'});
    const {id,name,location}=req.body??{};
    if(typeof id!=='string'||typeof name!=='string'||!name.trim()||name.length>120||
       typeof location!=='string'||location.length>200||/[\x00-\x1f\x7f]/.test(name+location))
      return res.status(400).json({error:'Check the hospital name and location.'});
    const result=db.prepare('UPDATE hospitals SET name=?,location=? WHERE id=? AND owner=?')
      .run(name.trim(),location.trim(),id,user.id);
    if(!result.changes)return res.status(403).json({error:'Hospital access denied.'});
    res.json(workspace(user.id));
  });
}
