import {logout,selectedPatient,type User} from '../utils/api';
import {useEffect,useRef,type ReactNode} from 'react';
import {Activity,ArrowRight,Bell,CalendarDays,ClipboardCheck,ClipboardList,Contact,FileClock,FileSearch,FolderHeart,HeartPulse,House,Menu,MessagesSquare,NotebookPen,Pill,ScanHeart,Settings,ShieldAlert,Stethoscope,UserPlus,Users,UsersRound,X,type LucideIcon} from 'lucide-react';
import type {UserRole} from '../types/carebridge';
import './dashboard.css';

export const portals = {patient:'Patient',clinician:'Doctor',caregiver:'Caregiver'};
const pages = {
  overview:[House,'Overview','Your day at a glance.'],
  records:[FolderHeart,'Smart Medical Records Vault','Your prescription documents and reports will appear here.'],
  assistant:[MessagesSquare,'AI Medical Record Assistant','Ask about a saved document, your medicines or appointments.'],
  reconcile:[FileSearch,'Prescription Comparison','Compare an earlier prescription with a new one and review changes.'],
  labs:[ScanHeart,'Lab Report Analysis','Lab reports and their findings will appear here when available.'],
  medicines:[Pill,'Medication Management','Your verified schedule and daily dose checklist will appear here.'],
  interactions:[ShieldAlert,'Medicine Interaction Alerts','Search medicine labels for mentions to review with your pharmacist.'],
  visit:[ClipboardList,'Doctor Visit Preparation','Prepare questions and review appointments before your visit.'],
  emergency:[Contact,'Emergency Medical Card','Your allergies, medicines and emergency contact belong on this printable card.'],
  circle:[UsersRound,'Family Care Circle','Coordinate appointments and care tasks with family members.'],
  invites:[UserPlus,'Caregiver Invitation & Approval','Manage sharing permissions for members of your care circle.'],
  profile:[Settings,'Profile & Settings','Choose how this dashboard looks on your device.'],
  patients:[Users,'Patient Management','Find a patient to open their records and care history.'],
  assigned:[Stethoscope,'Assigned Patients','Patients assigned to you will appear here.'],
  review:[ClipboardList,'Clinician Review Queue','Review pending changes and requests for clarification.'],
  clinicalRecords:[FolderHeart,'Medical Records Review','Read source documents for the selected patient.'],
  verify:[ClipboardCheck,'Prescription Review & Verification','Compare prescription changes and record your decision.'],
  labReview:[ScanHeart,'Lab Report Review','Patient lab reports will appear here for review.'],
  medicationReview:[Pill,'Medication Review','Check the current schedule and prescribing instructions.'],
  history:[FileClock,'Patient Health History','Review conditions, allergies and medication changes over time.'],
  notes:[NotebookPen,'Doctor Visit Notes','Read review notes or prepare a visit note.'],
  health:[Activity,'Health Monitoring','Record and review shared measurements.'],
  contacts:[Contact,'Emergency Contacts','Patient-approved emergency details.'],
  connected:[Users,'My Patients','Patients who approve your connection will appear here.'],
  shared:[FolderHeart,'Prescriptions','Only records explicitly shared with you will appear here.'],
  reminders:[Pill,'Medication Tracker','See scheduled doses when a patient shares their schedule.'],
  appointments:[CalendarDays,'Appointments','Upcoming appointments shared with you will appear here.'],
  alerts:[Bell,'Notifications','See missed-dose alerts and other notifications shared with you.'],
  updates:[Activity,'Care Updates','Follow shared tasks and schedule changes.']
} satisfies Record<string,[LucideIcon,string,string]>;
export type Page = keyof typeof pages;
const menus: Record<UserRole,Page[]> = {
  patient:['overview','records','assistant','reconcile','labs','medicines','interactions','visit','emergency','circle','invites','profile'],
  clinician:['overview','patients','assigned','review','clinicalRecords','verify','labReview','medicationReview','history','notes','profile'],
  caregiver:['overview','connected','reminders','shared','appointments','health','alerts','contacts','updates','circle','profile']
};
export const slug = (role:UserRole) => portals[role].toLowerCase();
export const href = (role:UserRole,page:Page) => '#/'+slug(role)+'/dashboard/'+page;
export function currentPage(role:UserRole,hash:string):Page {
  return menus[role].find(page => href(role,page)===hash) ?? 'overview';
}
const featured:Record<UserRole,Page[]> = {
  patient:['records','medicines','assistant','visit','reconcile','emergency'],
  clinician:['assigned','review','verify','clinicalRecords','history','notes'],
  caregiver:['connected','reminders','appointments','alerts','updates','circle']
};
export function Shortcuts({role}:{role:UserRole}) {
  return <div className="dash-grid">{featured[role].map(id=>{
    const [Icon,title,description]=pages[id];
    return <a className="dash-panel" key={id} href={href(role,id)}>
      <span><Icon size={23}/></span><ArrowRight size={19}/>
      <h2>{title}</h2><p>{description}</p>
    </a>;
  })}</div>;
}
export function Empty({page,children}:{page:Page;children?:ReactNode}) {
  const [Icon,title,description]=pages[page];
  return <section className="dash-panel dash-empty">
    <span><Icon size={28}/></span><h2>{title}</h2><p>{description}</p>
    {children}
  </section>;
}
export function DashboardShell({role,page,user,children,large,contrast}:{
  role:UserRole;page:Page;user:User;children:ReactNode;large:boolean;contrast:boolean;
}) {
  const drawer=useRef<HTMLDialogElement>(null);
  const title=page==='overview' ? (role==='patient'?'Health Dashboard':portals[role]+' Overview') : pages[page][1];
  useEffect(()=>{
    document.title=title+' | CareBridge AI';
    window.scrollTo(0,0);
    document.getElementById('dashboard-title')?.focus({preventScroll:true});
  },[title]);
  const navigation=<nav aria-label={portals[role]+' navigation'}>
    <div className="dash-brand"><HeartPulse/> CareBridge <b>AI</b></div>
    <strong>{portals[role]} dashboard</strong>
    {menus[role].map(id=>{
      const [Icon,label]=pages[id];
      return <a key={id} href={href(role,id)} onClick={()=>drawer.current?.close()} aria-current={page===id?'page':undefined}>
        <Icon size={19}/>{role==='caregiver'&&id==='overview'?'Dashboard':label}
      </a>;
    })}
  </nav>;
  return <div className={'dashboard'+(large?' dash-large':'')+(contrast?' dash-contrast':'')}>
    <aside className="dash-sidebar no-print">{navigation}</aside>
    <dialog ref={drawer} className="dash-drawer">
      <button aria-label="Close navigation" onClick={()=>drawer.current?.close()}><X/></button>{navigation}
    </dialog>
    <div className="dash-body">
      <header className="dash-header no-print">
        <button aria-label="Open navigation" onClick={()=>drawer.current?.showModal()}><Menu/></button>
        <span>{portals[role]} portal</span>
        <a href={href(role,'profile')}><Settings size={18}/> Settings</a>
        <button type="button" className="dash-logout" onClick={logout}>Log out</button>
      </header>
      <main className="dash-main">
        <h1 tabIndex={-1} id="dashboard-title">{title}</h1>
        {(role==='clinician' || user.patients.length>1) && user.patients.length>0 &&
          <label>{role==='clinician'?'Assigned patient':'Connected patient'} <select className="bg-white p-2 border rounded-xl max-w-full" value={selectedPatient(user)?.id}
            onChange={e=>{sessionStorage.setItem('patient:'+user.id,e.target.value);location.reload();}}>
            {user.patients.map(p=><option key={p.id} value={p.id}>{p.fullName}</option>)}
          </select></label>}
        {children}
      </main>
    </div>
  </div>;
}
