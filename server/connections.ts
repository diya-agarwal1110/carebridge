import type {RequestHandler} from 'express';
import {consumeInvite,db,one,chart,writeChart,transaction,type Account} from './database.ts';

// Only invalidation events cross this channel. Re-read grants on every HTTP request.
const streams=new Map<string,Set<()=>void>>();
export const observeConnections:RequestHandler=(req,res)=>{
  const id:string=res.locals.user.id;
  res.set({'Content-Type':'text/event-stream','X-Accel-Buffering':'no','Cache-Control':'no-store'});
  res.write(': ready\n\n');
  const notify=()=>res.write('data: refresh\n\n');
  const subscribers=streams.get(id)??new Set();
  subscribers.add(notify);
  streams.set(id,subscribers);
  const heartbeat=setInterval(()=>res.write(': keepalive\n\n'),25000);
  res.on('close',()=>{
    clearInterval(heartbeat);
    subscribers.delete(notify);
    if(!subscribers.size)streams.delete(id);
  });
};
export function notifyConnections(id:string){
  streams.get(id)?.forEach(send=>send());
}

// Called inside the same transaction as code consumption.
export function addRequest(patient:string,member:string) {
  const result=db.prepare(`INSERT INTO grants(patient,member,requestedAt) VALUES(?,?,?)
    ON CONFLICT(patient,member) DO UPDATE SET approved=0,closed=NULL,requestedAt=excluded.requestedAt
    WHERE grants.closed IS NOT NULL`).run(patient,member,Date.now());
  return result.changes===1;
}
export function redeem(key:string,user:Account) {
  return transaction(()=>{
    const invitation=one<{patient:string}>(`SELECT patient FROM invitations
      WHERE digest=? AND email=? AND role='caregiver' AND usedAt IS NULL AND cancelledAt IS NULL AND expires>? AND patient IS NOT NULL`,key,user.email,Date.now());
    if(!invitation || !addRequest(invitation.patient,user.id))return null;
    consumeInvite(key,user.id);
    return invitation.patient;
  });
}

export const decideConnection:RequestHandler=(req,res)=>{
  const member=String(req.params.member);
  const action=String(req.params.action);
  const patient:string=res.locals.user.id;
  const outcome=transaction(()=>{
    const account=one<Account & {approved:number}>(`SELECT a.id,a.email,a.role,a.fullName,a.phone,g.approved
      FROM grants g JOIN accounts a ON g.member=a.id
      WHERE g.patient=? AND g.member=? AND g.closed IS NULL AND a.status='active'`,patient,member);
    if(!account)return 404;
    if(account.role==='clinician'){
      if(action!=='revoke')return 400;
      db.prepare("UPDATE grants SET approved=0,closed='revoked' WHERE patient=? AND member=?").run(patient,member);
      return 204;
    }
    if(account.role!=='caregiver'||(account.approved ? action!=='revoke' : !['approve','reject'].includes(action)))return 400;
    const approve=action==='approve';
    const closed=approve?null:action==='reject'?'rejected':'revoked';
    db.prepare('UPDATE grants SET approved=?,closed=? WHERE patient=? AND member=?')
      .run(approve?1:0,closed,patient,member);
    db.prepare('UPDATE invitations SET cancelledAt=? WHERE patient=? AND email=? AND usedAt IS NULL AND cancelledAt IS NULL AND expires>?').run(Date.now(),patient,account.email,Date.now());
    const {state,revision}=chart(patient);
    if(!approve)for(const r of state.visitRequests??[])if(r.member===member&&r.status==='pending')r.status='declined';
    // Never re-share old assignments after a new grant.
    if(!approve)for(const task of state.tasks)if(task.assigneeId===member){
      task.assigneeId=patient;task.assignee=state.patient.name;
    }
    state.careCircle=state.careCircle.filter(m=>m.id!==member);
    if(approve)state.careCircle.push({
      id:member,name:account.fullName,phone:account.phone,relation:'Caregiver',role:'caregiver',avatarUrl:'',
      permissions:{viewSchedule:false,receiveEscalations:false,approveAppointments:false,exportPassport:false}
    });
    writeChart(patient,state,revision);
    return 204;
  });
  if(outcome!==204){
    res.status(outcome).json({error:outcome===404?'Connection not found.':'Invalid connection action.'});
    return;
  }
  notifyConnections(member);
  res.sendStatus(204);
};
