import {doctors} from './monitor.ts';
import {workspace} from './workspaces.ts';
import type {Request,RequestHandler,Response} from 'express';
import {one,chart,writeChart,type Account} from './database.ts';
import {fail,identify} from './auth.ts';
import type {CareBridgeState,UserRole} from '../src/types/carebridge.ts';

function patientFor(req:Request,account:Account) {
  const requested=req.get('x-patient-id');
  if(account.role==='patient') return !requested||requested===account.id?account.id:null;
  const hospital=account.role==='clinician'?workspace(account.id):undefined;
  if(account.role==='clinician'&&!hospital)return null;
  if(!requested || !one('SELECT 1 FROM grants WHERE member=? AND patient=? AND approved=1 AND closed IS NULL AND hospital IS ? AND prototypeOnly=?',account.id,requested,hospital?.id??null,account.prototypeOnly??0))
    return null;
  return requested;
}

export function scope(...roles:UserRole[]):RequestHandler {
  return (req,res,next)=>{
    const user:Account=res.locals.user;
    if(!roles.includes(user.role)) return fail(res,403,'This action is not available for your role.');
    const id=patientFor(req,user);
    if(!id) return fail(res,403,'Patient access is unavailable.');
    const {state,revision}=chart(id);
    const today=new Date().toLocaleDateString('sv-SE');
    for(const medicine of state.activeSchedule){
      if(medicine.lastUpdatedAt.slice(0,10)!==today)medicine.doseStatus='pending';
    }
    const authorized=()=>{
      const current=identify(req);
      return !!current && current.id===user.id && patientFor(req,current)===id;
    };
    res.locals.chart={patientId:id,authorized,appState:state,saveState:(updated:CareBridgeState)=>{
      if(!authorized()) throw Error('Access changed');
      writeChart(id,updated,revision);
    }};
    next();
  };
}
export function context(res:Response):{patientId:string;authorized:()=>boolean;appState:CareBridgeState;saveState:(s:CareBridgeState)=>void}{
  return res.locals.chart;
}
export function sharedCare(_req:Request,res:Response) {
  const {appState:s,patientId}=context(res);
  const member=s.careCircle.find(m=>m.id===res.locals.user.id);
  if(!member) return fail(res,403,'Patient access is unavailable.');
  const p=member.permissions;
  res.json({
    patientName:s.patient.name,permissions:p,
    doctors:p.prescriptions||(p.approveAppointments&&p.requestVisits)?doctors(patientId):[],
    versions:p.prescriptions?s.versions.map(({version,summary,createdAt,medications,confirmedBy})=>({version,summary,createdAt,medications,confirmedBy})):[],
    observations:p.health?s.observations??[]:[],
    emergency:p.emergency?{allergies:s.patient.allergies,conditions:s.patient.conditions,bloodGroup:s.patient.bloodGroup,
      name:s.patient.emergencyContactName,phone:s.patient.emergencyContactPhone}:null,
    visits:p.approveAppointments&&p.requestVisits?s.visitRequests?.filter(r=>r.member===member.id)??[]:[],
    adherence:p.viewSchedule?s.adherenceHistory:[],
    personal:p.viewSchedule?s.personalSchedule??[]:[],
    current:p.viewSchedule?s.currentVersion:undefined,
    access:[
      p.health&&'Health observations', p.emergency&&'Emergency details',p.prescriptions&&'Prescriptions',
      p.viewSchedule && 'Medicine schedule',
      p.approveAppointments && 'Appointments',
      p.viewSchedule && p.receiveEscalations && 'Missed-dose alerts',
      p.viewSchedule && p.exportPassport && 'Schedule history'
    ].filter(Boolean),
    medicines:p.viewSchedule?s.activeSchedule.map(({id,name,scheduledTime,reminderTime,doseStatus,strength,frequency,instructions,timingSlot,lastUpdatedAt})=>({id,name,scheduledTime,reminderTime,doseStatus,strength,frequency,instructions,timingSlot,lastUpdatedAt})):[],
    notifications:p.receiveEscalations?s.notifications.filter(n=>n.channel==='Escalation' && p.viewSchedule && n.recipients?.includes(member.id))
      .map(({id,channel,message,sentAt,status})=>({id,channel,message,sentAt,status})):[],
    appointments:p.approveAppointments?s.appointments.map(({id,dateTime,doctorName,specialty,hospital,acknowledged})=>({id,dateTime,doctorName,specialty,hospital,acknowledged})):[],
    records:p.exportPassport && p.viewSchedule?s.versions.map(v=>({id:v.version,title:v.version,excerpt:v.summary})):[],
    updates:member.updates??[],tasks:s.tasks.filter(t=>t.assigneeId===member.id)
      .map(({id,title,assignee,category,dueDate,completed})=>({id,title,assignee,category,dueDate,completed})),members:[{id:member.id,name:member.name,relation:member.relation}]
  });
}
