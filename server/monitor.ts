import type {Express} from 'express';
import {randomUUID} from 'node:crypto';
import {context,scope} from './access.ts';
import {fail} from './auth.ts';
import {db,prototype} from './database.ts';
import {notifyConnections} from './connections.ts';
import {validDate} from './records.ts';
import {measurements,type Observation,type CareBridgeState,type VisitRequest} from '../src/types/carebridge.ts';

export function doctors(patient:string){
  return db.prepare(`SELECT a.id,a.fullName,a.specialization,h.name AS hospital
    FROM grants g JOIN accounts a ON a.id=g.member JOIN hospitals h ON h.id=g.hospital AND h.owner=a.id
    WHERE g.patient=? AND g.approved=1 AND g.closed IS NULL AND a.role='clinician' AND a.status='active'
      AND a.prototypeOnly=g.prototypeOnly AND ((a.prototypeOnly=1 AND ?=1) OR
      (a.doctorMode='verified' AND a.verifiedAt IS NOT NULL AND (a.verifiedUntil IS NULL OR a.verifiedUntil>?)))`)
    .all(patient,Number(prototype),Date.now()) as {id:string;fullName:string;specialization:string;hospital:string}[];
}
export function publish(patient:string,s:CareBridgeState){
  notifyConnections(patient);
  for(const m of s.careCircle)notifyConnections(m.id);
  for(const d of doctors(patient))notifyConnections(d.id);
}
export function installMonitor(app:Express){
  db.exec(`CREATE TABLE IF NOT EXISTS care_reads(
    account TEXT NOT NULL REFERENCES accounts(id), event TEXT NOT NULL, seen INTEGER NOT NULL,
    PRIMARY KEY(account,event))`);
  app.get('/api/care/reads',(req,res)=>{
    if(res.locals.user?.role!=='caregiver')return fail(res,403,'Caregiver access required.');
    res.json(db.prepare('SELECT event FROM care_reads WHERE account=? ORDER BY seen DESC LIMIT 2000').all(res.locals.user.id).map(r=>r.event));
  });
  app.post('/api/care/reads',(req,res)=>{
    const events=req.body.events;
    if(res.locals.user?.role!=='caregiver')return fail(res,403,'Caregiver access required.');
    if(!Array.isArray(events)||!events.length||events.length>500||events.some(x=>typeof x!=='string'||!x||x.length>240))
      return fail(res,400,'Invalid notifications.');
    const mark=db.prepare('INSERT OR IGNORE INTO care_reads VALUES(?,?,?)');
    for(const event of events)mark.run(res.locals.user.id,event,Date.now());
    res.sendStatus(204);
  });
  app.post('/api/care/personal',scope('caregiver'),(req,res)=>{
    const {patientId,appState:s,saveState}=context(res),u=res.locals.user;
    const p=s.careCircle.find(m=>m.id===u.id)?.permissions;
    const {status,medId,day}=req.body;
    if(!p?.viewSchedule||!p.logDoses)return fail(res,403,'Dose logging is not permitted.');
    const row=s.personalSchedule?.find(r=>r.id===medId);
    if(!row||!['taken','missed'].includes(status)||day!==new Date().toLocaleDateString('sv-SE')||
        (row.end&&row.end<day)||row.takenOn===day||row.missedOn===day)return fail(res,409,'Refresh the schedule before recording.');
    if(status==='taken')row.takenOn=day;else row.missedOn=day;
    s.auditLogs.unshift({id:randomUUID(),timestamp:new Date().toISOString(),actor:u.fullName,actorRole:u.role,action:'DOSE_LOGGED_'+status.toUpperCase(),detail:row.name+' marked as '+status,entityRef:row.id});
    saveState(s);publish(patientId,s);res.sendStatus(204);
  });
  app.post('/api/care/health',scope('caregiver','patient'),(req,res)=>{
    const {patientId,appState:s,saveState}=context(res),u=res.locals.user;
    const p=s.careCircle.find(m=>m.id===u.id)?.permissions;
    if(u.role==='caregiver'&&!(p?.health&&p.recordHealth))return fail(res,403,'Observation access required.');
    const {metric,value,lower}=req.body;
    const valid=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>0&&v<10000;
    if(typeof metric!=='string'||!Object.hasOwn(measurements,metric)||!valid(value)||
      (metric==='Blood pressure'&&(!valid(lower)||lower>=value)))return fail(res,400,'Check the measurement and units.');
    const row:Observation={id:randomUUID(),metric:metric as Observation['metric'],value,at:new Date().toISOString(),author:u.fullName};
    if(metric==='Blood pressure')row.lower=lower;
    (s.observations??=[]).unshift(row);
    s.auditLogs.unshift({id:randomUUID(),timestamp:row.at,actor:u.fullName,actorRole:u.role,action:'OBSERVATION',detail:metric,entityRef:row.id});
    saveState(s);publish(patientId,s);res.sendStatus(204);
  });
  app.post('/api/care/visits',scope('caregiver'),(req,res)=>{
    const {patientId,appState:s,saveState}=context(res),u=res.locals.user;
    const p=s.careCircle.find(m=>m.id===u.id)?.permissions;
    if(!p?.approveAppointments||!p.requestVisits)return fail(res,403,'Appointment request access required.');
    const {action,visit}=req.body;
    const old=action==='book'?undefined:s.appointments.find(a=>a.id===visit);
    if(!['book','reschedule','cancel'].includes(action)||(action!=='book'&&!old))return fail(res,400,'Select a valid appointment.');
    const doctorId=old?old.doctorId:req.body.doctorId;
    const doctor=doctors(patientId).find(d=>d.id===doctorId);
    if((!old||doctorId)&&!doctor)return fail(res,400,'Choose a connected doctor.');
    const dateTime=action==='cancel'?old?.dateTime:req.body.dateTime;
    if(typeof dateTime!=='string'||!validDate(dateTime.slice(0,10))||!/^.{10}T([01]\d|2[0-3]):[0-5]\d$/.test(dateTime)||
      Date.parse(dateTime)<=Date.now()||(old&&Date.parse(old.dateTime)<=Date.now())||(action==='reschedule'&&old?.dateTime===dateTime))
      return fail(res,400,'Choose a new future time.');
    const requests=s.visitRequests??=[];
    if(requests.some(r=>r.status==='pending'&&(old?r.visit===old.id:r.doctorId===doctorId&&r.dateTime===dateTime)))
      return fail(res,409,'A request is already pending.');
    const row:VisitRequest={id:randomUUID(),member:u.id,author:u.fullName,at:new Date().toISOString(),action,visit:old?.id,original:old?.dateTime,
      doctorId,doctorName:old?.doctorName??doctor!.fullName,specialty:old?.specialty??doctor!.specialization,hospital:old?.hospital??doctor!.hospital,dateTime,status:'pending'};
    requests.unshift(row);
    saveState(s);publish(patientId,s);res.sendStatus(204);
  });
  app.post('/api/care/decision',scope('clinician','patient'),(req,res)=>{
    const {patientId,appState:s,saveState}=context(res),u=res.locals.user;
    const r=s.visitRequests?.find(r=>r.id===req.body.id&&r.status==='pending');
    if(!r||typeof req.body.accept!=='boolean'||(r.doctorId?u.role!=='clinician'||u.id!==r.doctorId:u.role!=='patient'))
      return fail(res,403,'Only the appointment owner can decide this request.');
    const p=s.careCircle.find(m=>m.id===r.member)?.permissions;
    if(req.body.accept){
      const old=s.appointments.find(a=>a.id===r.visit);
      if(!p?.approveAppointments||!p.requestVisits||Date.parse(r.dateTime)<=Date.now()||
        (r.visit&&(!old||old.dateTime!==r.original||old.doctorId!==r.doctorId||Date.parse(old.dateTime)<=Date.now())))
        return fail(res,409,'This request is no longer current. Decline it instead.');
      if(r.action==='cancel')s.appointments=s.appointments.filter(a=>a.id!==r.visit);
      else{
        if(s.appointments.some(a=>a.dateTime===r.dateTime&&a.id!==r.visit))return fail(res,409,'The patient already has an appointment at this time.');
        if(old)Object.assign(old,{dateTime:r.dateTime,acknowledged:false});
        else s.appointments.push({id:randomUUID(),dateTime:r.dateTime,doctorId:r.doctorId,doctorName:r.doctorName,hospital:r.hospital,specialty:r.specialty,acknowledged:false});
        s.appointments.sort((a,b)=>a.dateTime.localeCompare(b.dateTime));
      }
    }
    r.decidedAt=new Date().toISOString();
    r.status=req.body.accept?'accepted':'declined';
    s.auditLogs.unshift({id:randomUUID(),timestamp:new Date().toISOString(),actor:u.fullName,actorRole:u.role,action:'VISIT_DECISION',detail:r.action+' '+r.status,entityRef:r.id});
    saveState(s);publish(patientId,s);res.sendStatus(204);
  });
}
