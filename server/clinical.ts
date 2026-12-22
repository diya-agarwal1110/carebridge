import {randomUUID} from 'node:crypto';
import type {Express} from 'express';
import {db,digest,emailAddress,one,token,prototype} from './database.ts';
import {context,scope} from './access.ts';
import {fail,requireRole} from './auth.ts';
import {workspace} from './workspaces.ts';
import {notifyConnections} from './connections.ts';

const text=(v:unknown,max=160)=>typeof v==='string'&&v.length<=max?v.trim():'';
function findEnrollment(code:unknown){
  if(typeof code!=='string'||code.length!==43)return;
  return one<{prototypeOnly:number;hospital:string;doctor:string;doctorName:string;fullName:string;email:string;phone:string;clinic:string}>(
    `SELECT a.prototypeOnly,e.doctor,e.hospital,e.fullName,e.phone,e.email,a.fullName AS doctorName,h.name AS clinic
     FROM enrollments e JOIN hospitals h ON e.hospital=h.id AND h.owner=e.doctor JOIN accounts a ON a.id=e.doctor
     WHERE e.digest=? AND e.expires>? AND a.role='clinician' AND a.status='active' AND ((a.prototypeOnly=1 AND ?=1) OR
     (a.prototypeOnly=0 AND a.doctorMode='verified' AND a.verifiedAt IS NOT NULL AND (a.verifiedUntil IS NULL OR a.verifiedUntil>?)))`,digest(code),Date.now(),Number(prototype),Date.now());
}
export function installEnrollment(app:Express){
  app.post('/api/auth/enrollment',(req,res)=>{
    const entry=findEnrollment(req.body?.code);
    if(!entry)return fail(res,404,'This link is no longer available. Ask your doctor for a new link.');
    const {doctorName,fullName,email,phone,clinic}=entry;
    res.json({doctorName,fullName,email,phone,clinic});
  });
}
export function completeEnrollment(code:string,email:string,id:string,share:unknown){
  const entry=findEnrollment(code);
  if(!entry||entry.email!==email||share!=='yes')throw Error('Invalid enrollment');
  db.prepare('INSERT INTO grants(patient,member,approved,hospital,requestedAt,prototypeOnly) VALUES(?,?,1,?,?,?)')
    .run(id,entry.doctor,entry.hospital,Date.now(),entry.prototypeOnly);
  db.prepare('DELETE FROM enrollments WHERE email=?').run(email);
}
export function installClinical(app:Express){
  app.post('/api/patients',requireRole('clinician'),(req,res)=>{
    const doctor=res.locals.user.id, hospital=workspace(doctor);
    const email=emailAddress(req.body.email),fullName=text(req.body.fullName,120),phone=text(req.body.phone,32).replace(/ /g,'');
    if(!hospital||!email||fullName.length<2||!/^\+?\d{7,15}$/.test(phone))return fail(res,400,'Check patient name, email and phone.');
    if(one('SELECT 1 FROM accounts WHERE email=?',email))return fail(res,409,'For existing accounts, ask the patient to grant access under Manage access.');
    const code=token();
    db.prepare('DELETE FROM enrollments WHERE expires<=?').run(Date.now());
    db.prepare(`INSERT INTO enrollments(digest,doctor,hospital,fullName,email,phone,expires) VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(doctor,email) DO UPDATE SET digest=excluded.digest,fullName=excluded.fullName,phone=excluded.phone,expires=excluded.expires`)
      .run(digest(code),doctor,hospital.id,fullName,email,phone,Date.now()+86400000);
    res.status(201).json({code});
  });
  app.post('/api/clinical/history',scope('clinician'),(req,res)=>{
    const {appState:s,saveState}=context(res),doctor=res.locals.user;
    const history=text(req.body.history,4000),diagnosis=text(req.body.diagnosis,500);
    if((req.body.history&&!history)||(req.body.diagnosis&&!diagnosis))return fail(res,400,'Check the length of your clinical entry.');
    if(!history&&!diagnosis)return fail(res,400,'Enter medical history or a diagnosis.');
    if(diagnosis&&!s.patient.conditions.includes(diagnosis))s.patient.conditions.push(diagnosis);
    const note=[history,diagnosis&&'Diagnosis · '+diagnosis].filter(Boolean).join('\n');
    (s.visitNotes??=[]).unshift({id:randomUUID(),author:doctor.fullName,authorId:doctor.id,createdAt:new Date().toISOString(),text:note});
    saveState(s);res.json({state:s});
  });
  app.post('/api/clinical/prescriptions',scope('clinician'),(req,res)=>{
    const {appState:s,saveState}=context(res),doctor=res.locals.user;
    const {id,version,action}=req.body;
    if(version!==s.currentVersion)return fail(res,409,'The schedule changed. Refresh before editing.');
    const previous=s.activeSchedule.find(m=>m.id===id);
    if(id&&!previous)return fail(res,404,'Prescription unavailable.');
    if(action!=='save'&&!(action==='stop'&&previous))return fail(res,400,'Invalid action.');
    const name=text(req.body.name),strength=text(req.body.strength),frequency=text(req.body.frequency),
      scheduledTime=text(req.body.scheduledTime),instructions=text(req.body.instructions,1000);
    if(action==='save'&&(!name||!strength||!frequency||!scheduledTime||!instructions))
      return fail(res,400,'Enter the medicine, dose, frequency, timing and instructions.');
    const next='v'+(s.versions.length+1),now=new Date().toISOString();
    const summary=(action==='stop'?'Stopped ':previous?'Updated ':'Prescribed ')+(action==='stop'?previous!.name:name);
    if(action==='stop')s.activeSchedule=s.activeSchedule.filter(m=>m.id!==id);
    else{
      const medication={id:previous?.id??randomUUID(),name,strength,frequency,scheduledTime,instructions,
        timingSlot:'As prescribed' as const,doseStatus:previous?.doseStatus??'pending' as const,
        lastUpdatedAt:now,sourceVersion:next,citationPassage:doctor.fullName+' · '+instructions,
        reminderTime:previous?.reminderTime};
      if(previous)Object.assign(previous,medication);else s.activeSchedule.push(medication);
    }
    s.currentVersion=next;
    s.versions.push({version:next,createdAt:now,confirmedBy:doctor.fullName,summary,
      medications:s.activeSchedule.map(({name,strength,frequency})=>({name,strength,frequency}))});
    (s.visitNotes??=[]).unshift({id:randomUUID(),author:doctor.fullName,authorId:doctor.id,createdAt:now,
      text:summary+(action==='save'?' · '+[strength,frequency,scheduledTime,instructions].join(' · '):'')});
    saveState(s);
    notifyConnections(context(res).patientId);
    for(const m of s.careCircle)if(m.permissions.viewSchedule||m.permissions.prescriptions)notifyConnections(m.id);
    res.json({state:s});
  });
}
