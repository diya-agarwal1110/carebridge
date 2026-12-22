import {useEffect,useState} from 'react';
import {UsersRound,Pill,CheckCircle2,Clock3,CalendarDays,Bell,Plus,Phone,HeartPulse} from 'lucide-react';
import {api,request,selectedPatient,type User} from '../utils/api';
import {measurements,type Observation,type CareBridgeState} from '../types/carebridge';
import {DashboardDetails,type SharedCare} from './DashboardDetails';
import {CaregiverConnections} from './CaregiverConnections';
import {href,type Page} from './DashboardShell';
import './monitor.css';

const day=(d=new Date())=>d.toLocaleDateString('sv-SE');
const route=(page:Page)=>href('caregiver',page);
const dateLabel=(date:string)=>new Date(date.replace(' ','T')).toLocaleString(undefined,{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'});
type Send=(path:string,body:object)=>Promise<boolean>;
function useAction(user:User,refresh:()=>void){
  const [message,set]=useState(''),[busy,wait]=useState(false);
  const send:Send=async(path,body)=>{
    if(busy)return false;
    wait(true);set('');
    try{
      const res=await api('/api/'+path,{method:'POST',headers:{'content-type':'application/json','x-patient-id':selectedPatient(user)?.id??user.id},body:JSON.stringify(body)});
      if(!res.ok)throw Error((await res.json()).error||'Unable to save.');
      set(path==='care/visits'?'Request sent for review.':'Saved.');refresh();return true;
    }catch(e){set((e as Error).message);return false}
    finally{wait(false)}
  };
  return {send,busy,message};
}
export function Incoming(){
  const [count,set]=useState(0);
  useEffect(()=>{
    let active=true;
    const load=()=>request<{members:{approved:number}[]}>('/api/access').then(r=>{if(active)set(r.members.filter(m=>!m.approved).length)}).catch(()=>{});
    void load();window.addEventListener('chart-refresh',load);
    return ()=>{active=false;window.removeEventListener('chart-refresh',load)};
  },[]);
  return count?<a href={href('patient','invites')} className="dash-action">{count} caregiver requests · Review access</a>:null;
}
function Health({rows,write,send}:{rows:Observation[];write:boolean;send:Send}){
  const [metric,select]=useState<Observation['metric']>(rows[0]?.metric??'Blood pressure');
  const [focus,point]=useState('');
  const series=rows.filter(r=>r.metric===metric),recent=series.slice(0,12).reverse();
  const range=recent.flatMap(r=>[r.value,r.lower??r.value]),min=Math.min(...range),max=Math.max(...range);
  const x=(i:number)=>recent.length===1?150:12+i*276/(recent.length-1);
  const y=(n:number)=>max===min?60:110-(n-min)*98/(max-min);
  const current=recent.find(r=>r.id===focus)??recent.at(-1);
  const label=(r:Observation)=>r.value+(r.lower?'/'+r.lower:'')+' '+measurements[r.metric];
  return <section className="dash-panel">
    <h2>Health observations</h2>
    <label>Measurement<select aria-label="Measurement" value={metric} onChange={e=>select(e.target.value as Observation['metric'])}>
      {Object.keys(measurements).map(k=><option key={k}>{k}</option>)}</select></label>
    {write&&<form key={metric} onSubmit={async e=>{
      e.preventDefault();const form=e.currentTarget,d=new FormData(form);
      if(await send('care/health',{metric,value:Number(d.get('value')),lower:Number(d.get('lower'))}))form.reset();
    }}>
      <label>{metric==='Blood pressure'?'Systolic':metric} ({measurements[metric]})<input required type="number" min="0.01" step="0.01" name="value"/></label>
      {metric==='Blood pressure'&&<label>Diastolic (mmHg)<input required type="number" min="1" name="lower"/></label>}
      <button>Record observation</button>
    </form>}
    {!current?<p>No {metric.toLowerCase()} readings shared yet.</p>:<>
      <h3>{label(current)} · {dateLabel(current.at)}</h3>
      <svg className="trend" viewBox="0 0 300 124" aria-label={metric+' recent readings'}>
        {[15,60,109].map(y=><path key={y} d={'M0 '+y+' H300'} stroke="#d9e8f4"/>)}
        {(['value','lower'] as const).map((key,k)=>current[key]!=null&&<g key={key} fill={k?'#13786d':'#235bc6'}>
          <polyline fill="none" stroke={k?'#13786d':'#235bc6'} strokeWidth="2" points={recent.map((r,i)=>x(i)+','+y(r[key]!)).join(' ')}/>
          {recent.map((r,i)=><circle key={r.id} cx={x(i)} cy={y(r[key]!)} r={current.id===r.id?5:3.5} tabIndex={0} onFocus={()=>point(r.id)} onClick={()=>point(r.id)} onMouseEnter={()=>point(r.id)}><title>{label(r)} · {dateLabel(r.at)}</title></circle>)}
        </g>)}
      </svg>
      <p>Oldest to newest · {recent.length} readings{metric==='Blood pressure'?' · Blue systolic, teal diastolic':''}</p>
      <details><summary>Measurement history ({series.length})</summary>{series.map(r=><article key={r.id}><b>{label(r)}</b> · {dateLabel(r.at)} · {r.author}</article>)}</details>
    </>}
  </section>
}
export function ReviewCare({user,state,refresh,showHealth}:{user:User;state:CareBridgeState;refresh:()=>void;showHealth:boolean}){
  const {send,busy,message}=useAction(user,refresh);
  const requests=(state.visitRequests??[]).filter(r=>r.status==='pending'&&(user.role==='patient'||r.doctorId===user.id));
  return <div className="monitor">
    {!!requests.length&&<section className="dash-panel"><h2>Appointment requests</h2>
      {requests.map(r=><article key={r.id}><b>{r.author} · {r.action}</b><p>{r.doctorName} · {r.hospital} · {dateLabel(r.dateTime)}</p>
        {r.original&&r.action==='reschedule'&&<p>Originally {dateLabel(r.original)}</p>}
        {(r.doctorId?user.id===r.doctorId:user.role==='patient')?[true,false].map(accept=><button disabled={busy} key={String(accept)} onClick={()=>send('care/decision',{id:r.id,accept})}>{accept?'Accept request':'Decline request'}</button>):'Waiting for the scheduling doctor'}
      </article>)}</section>}
    {showHealth&&<Health rows={state.observations??[]} write={user.role==='patient'} send={send}/>}
    <p role="status">{message}</p>
  </div>
}
function Calendar({s,send}:{s:SharedCare;send:Send}){
  const [filter,set]=useState(''),[month,change]=useState(()=>new Date());
  const year=month.getFullYear(),m=month.getMonth(),start=new Date(year,m,1).getDay();
  const [edit,choose]=useState('');
  const can=s.permissions.requestVisits;
  const today=day();
  const visits=s.appointments.filter(a=>!filter||a.dateTime.startsWith(filter));
  return <section className="dash-panel">
    <div className="month"><button aria-label="Previous month" onClick={()=>{change(new Date(year,m-1,1));set('')}}>‹</button>
    <b>{month.toLocaleDateString(undefined,{month:'long',year:'numeric'})}</b>
    <button aria-label="Next month" onClick={()=>{change(new Date(year,m+1,1));set('')}}>›</button></div>
    <div className="days">{['Su','Mo','Tu','We','Th','Fr','Sa'].map(d=><b key={d}>{d}</b>)}
      {Array.from({length:new Date(year,m+1,0).getDate()},(_,i)=>{
        const d=day(new Date(year,m,i+1)),has=s.appointments.some(a=>a.dateTime.startsWith(d));
        return <button key={d} style={!i?{gridColumnStart:start+1}:undefined} className={has?'booked':''} aria-label={d+(has?' scheduled':'')} aria-pressed={filter===d} onClick={()=>set(d===filter?'':d)}>{i+1}</button>
      })}
    </div>
    {filter&&<button onClick={()=>set('')}>Show all dates</button>}
    {can&&s.doctors.length>0&&<form onSubmit={async e=>{
      e.preventDefault();const form=e.currentTarget;
      if(await send('care/visits',{action:'book',...Object.fromEntries(new FormData(form))}))form.reset();
    }}><label>Doctor<select name="doctorId">{s.doctors.map(d=><option key={d.id} value={d.id}>{d.fullName} · {d.hospital}</option>)}</select></label>
      <label>Preferred time<input key={filter} name="dateTime" type="datetime-local" min={today+'T00:00'} defaultValue={filter?filter+'T09:00':''} required/></label><button>Request appointment</button></form>}
    {can&&!s.doctors.length&&<p>Ask the patient to connect a doctor to request a new visit.</p>}
    <p>Times are local to the clinic. Requests require confirmation.</p>
    {[true,false].map(upcoming=><div key={String(upcoming)}><h3>{upcoming?'Upcoming':'Previous'}</h3>
      {visits.filter(a=>(Date.parse(a.dateTime)>Date.now())===upcoming).map(a=><article key={a.id}>
        <b>{a.dateTime.replace('T',' · ')} · {a.doctorName}</b><p>{a.hospital} · {a.specialty} · {a.acknowledged?'Confirmed':'Awaiting confirmation'}</p>
        {upcoming&&can&&!s.visits.some(r=>r.visit===a.id&&r.status==='pending')&&<>
          <button onClick={()=>choose(edit===a.id?'':a.id)}>Reschedule</button>
          <button onClick={()=>confirm('Request cancellation of this appointment?')&&send('care/visits',{visit:a.id,action:'cancel'})}>Request cancellation</button>
          {edit===a.id&&<form onSubmit={async e=>{e.preventDefault();if(await send('care/visits',{action:'reschedule',visit:a.id,dateTime:new FormData(e.currentTarget).get('dateTime')}))choose('')}}>
            <label>New time<input type="datetime-local" required name="dateTime"/></label><button>Send change request</button></form>}
        </>}
      </article>)}
      {!visits.some(a=>(Date.parse(a.dateTime)>Date.now())===upcoming)&&<p>No visits for this period.</p>}</div>)}
    {s.visits.map(v=><article key={v.id}>{v.action} · {v.doctorName} · {dateLabel(v.dateTime)} · {v.status}</article>)}
  </section>
}

function clock(time:string){
  const parts=time.trim().match(/^(\d{1,2}):(\d{2})\s*(am|pm)?$/i);
  if(!parts)return '';
  let h=Number(parts[1]);
  if(parts[3])h=h%12+(parts[3].toLowerCase()==='pm'?12:0);
  return h<24&&Number(parts[2])<60?String(h).padStart(2,'0')+':'+parts[2]:'';
}
function slot(time:string,group:string){
  if(!time)return group;
  return time<'05:00'?'Night':time<'12:00'?'Morning':time<'17:00'?'Afternoon':time<'21:00'?'Evening':'Night';
}
function schedule(s:SharedCare,today:string){
  const meds=s.medicines.map(m=>({...m,time:clock(m.reminderTime||m.scheduledTime),personal:false}));
  const personal=s.personal.filter(r=>!r.end||r.end>=today).map(r=>({
    name:r.name,id:r.id,scheduledTime:r.time,reminderTime:'',time:r.time,strength:r.dose,frequency:'Daily',personal:true,
    timingSlot:'As prescribed',instructions:r.end?'Through '+r.end:'Personal reminder',doseStatus:r.takenOn===today?'taken':r.missedOn===today?'missed':'pending',lastUpdatedAt:today+'T'+r.time
  }));
  return [...meds,...personal].sort((a,b)=>a.time.localeCompare(b.time));
}
function Tracker({s,send,today}:{s:SharedCare;send:Send;today:string}){
  const [query,search]=useState(''),[status,filter]=useState('');
  const rows=schedule(s,today).filter(m=>m.name.toLowerCase().includes(query.toLowerCase())&&(!status||m.doseStatus===status));
  return <section className="dash-panel">
    <div className="tools"><input placeholder="Search medicines" aria-label="Search medicines" value={query} onChange={e=>search(e.target.value)}/>
    <select aria-label="Dose status" value={status} onChange={e=>filter(e.target.value)}><option value="">All doses</option>{['taken','missed','pending','skipped'].map(k=><option key={k} value={k}>{k} doses</option>)}</select></div>
    {!rows.length&&<p>No matching doses. Check the filters or ask the patient to share their schedule.</p>}
    {Array.from(new Set(rows.map(m=>slot(m.time,m.timingSlot)))).map(group=><div key={group}><h3>{group}</h3>
      {rows.filter(m=>slot(m.time,m.timingSlot)===group).map(m=><article key={m.id}>
        <b>{m.scheduledTime} · {m.name}</b> <span className={'pill '+m.doseStatus}>{m.doseStatus}</span>
        <p>{m.strength} · {m.frequency}</p><p>{m.instructions}</p>
        {(m.reminderTime||m.personal)&&<p>Personal reminder · {m.time}</p>}
        {s.permissions.logDoses&&m.doseStatus==='pending'&&(['taken','missed'] as const).map(value=>
          <button key={value} onClick={()=>confirm('Record '+m.name+' as '+value+' for '+s.patientName+' today?')&&send(m.personal?'care/personal':'schedule/dose',{medId:m.id,status:value,version:s.current,day:today})}>Mark {value}</button>)}
      </article>)}</div>)}
  </section>
}
function Progress({s}:{s:SharedCare}){
  const [highlight,set]=useState('');
  const series=s.adherence.slice(-14);
  const active=series.find(r=>r.day===highlight)??series.at(-1);
  return <section className="dash-panel"><h2>Prescribed dose adherence</h2>
    {!active?<p>Daily progress appears after doses are logged.</p>:<>
    <b>{active.day} · {active.taken} of {active.scheduled} taken · {active.rate}%</b>
    <div className="bars">{series.map(r=><button key={r.day} aria-label={r.day+' '+r.rate+'%'} title={r.day+' · '+r.rate+'%'} onMouseEnter={()=>set(r.day)} onFocus={()=>set(r.day)} onClick={()=>set(r.day)} aria-pressed={r===active}>
      <span style={{height:Math.max(2,r.rate)+'%'}}/></button>)}</div>
    <small>{series[0].day} — {series.at(-1)?.day} · Days with entries</small></>}
  </section>
}
type Notice={id:string;title:string;at:string;page:Page};
function notices(user:User,s:SharedCare|undefined,today:string){
  const rows:Notice[]=user.requests.filter(r=>r.requestedAt).map(r=>({id:'request-'+r.requestedAt+r.status,title:'Patient link · '+r.status,at:new Date(r.requestedAt!).toISOString(),page:'connected'}));
  if(s){
    const push=(id:string,title:string,at:string,page:Page)=>rows.push({id:selectedPatient(user)!.id+'-'+id,title,at,page});
    for(const n of s.notifications)push(n.id,n.message,n.sentAt,'reminders');
    for(const v of s.versions)push('rx'+v.version,'Prescription update · '+v.summary,v.createdAt,'shared');
    for(const o of s.observations)push(o.id,'New observation · '+o.metric+' by '+o.author,o.at,'health');
    for(const u of s.updates)push(u.id,u.message,u.sentAt,'updates');
    for(const r of s.visits)push(r.id+r.status,'Visit request · '+r.status+' · '+r.doctorName,r.decidedAt??r.at,'appointments');
    for(const a of s.appointments)if(Date.parse(a.dateTime)>Date.now())push(a.id+a.dateTime,'Visit · '+a.doctorName+' · '+a.hospital,a.dateTime,'appointments');
    for(const m of schedule(s,today)){
      if(m.doseStatus==='pending'&&m.time){
        const at=today+'T'+m.time,due=Date.parse(at)<=Date.now();
        push(m.id+at+due,(due?'Due · check status':'Upcoming dose')+' · '+m.name,at,'reminders');
      }
      if(m.doseStatus==='missed'&&s.permissions.receiveEscalations&&!s.notifications.some(n=>n.message.includes(m.name)&&n.sentAt.startsWith(today)))
        push(m.id+m.lastUpdatedAt,'Missed dose alert · '+m.name,m.lastUpdatedAt,'reminders');
    }
  }
  return rows.sort((a,b)=>Math.abs(Date.parse(a.at)-Date.now())-Math.abs(Date.parse(b.at)-Date.now()));
}
export function Monitor({user,shared:s,page,refresh}:{user:User;shared?:SharedCare;page:Page;refresh:()=>void}){
  const {send,busy,message}=useAction(user,refresh);
  const [read,setRead]=useState<string[]>([]),[error,setError]=useState(false),[unreadOnly,filter]=useState(false);
  const [,tick]=useState(0);
  useEffect(()=>{
    const timer=setInterval(()=>{tick(n=>n+1);refresh()},60000);
    request<string[]>('/api/care/reads').then(setRead).catch(()=>setError(true));
    return ()=>clearInterval(timer);
  },[]);
  const today=day(),p=s?.permissions,events=notices(user,s,today),unread=events.filter(e=>!read.includes(e.id));
  const mark=async(events:Notice[])=>{
    const ids=events.slice(0,500).map(e=>e.id);
    if(await send('care/reads',{events:ids}))setRead(old=>[...old,...ids]);
  };
  const locked=<section className="dash-panel"><h2>Sharing is off</h2><p>Ask the patient to enable this permission in Family Care Circle.</p><a href={route('connected')}>View connections →</a></section>;
  function panel(){
    if(page==='alerts')return <section className="dash-panel">
      <h2>{unread.length} unread</h2>
      {error&&<p role="alert">Read status unavailable. Reload to retry.</p>}
      <button onClick={()=>filter(!unreadOnly)}>{unreadOnly?'Show all':'Unread only'}</button>
      {!!unread.length&&<button onClick={()=>mark(unread)}>Mark as read ({Math.min(500,unread.length)})</button>}
      {!(unreadOnly?unread:events).length&&<p>No notifications to show.</p>}
      {(unreadOnly?unread:events).map(e=><article key={e.id}><a href={route(e.page)}>{e.title}</a><p>{dateLabel(e.at)}</p>
        {read.includes(e.id)?<small>Read</small>:<button onClick={()=>mark([e])}>Mark as read</button>}</article>)}
    </section>;
    if(page==='connected'||!s)return <>
      <section className="dash-panel"><h2>{user.patients.length} linked patients</h2>
        <p>{user.patients.length?'Select a patient to see their shared information.':'Send a request or use a patient invitation. Health information appears once a patient approves and shares it.'}</p>
      </section>
      <CaregiverConnections user={user} shared={s}/>
    </>;
    if(page==='health')return p?.health?<Health rows={s.observations} write={!!p.recordHealth} send={send}/>:locked;
    if(page==='appointments')return p?.approveAppointments?<Calendar s={s} send={send}/>:locked;
    if(page==='reminders')return p?.viewSchedule?<><Progress s={s}/><Tracker s={s} send={send} today={today}/></>:locked;
    if(page==='shared')return <>
      {p?.prescriptions?<section className="dash-panel"><h2>Connected doctors</h2>
        {!s.doctors.length&&<p>No current doctor connections.</p>}
        {s.doctors.map(d=><article key={d.id}><b>{d.fullName}</b><p>{d.specialization} · {d.hospital}</p></article>)}
        <h3>Prescription history</h3>
        {!s.versions.length&&<p>No prescriptions recorded.</p>}
        {[...s.versions].reverse().map(v=><details key={v.version}><summary>{dateLabel(v.createdAt)} · {v.summary}</summary><p>{v.confirmedBy}</p>
          {v.medications.map((m,i)=><p key={i}>{m.name} · {m.strength} · {m.frequency}</p>)}</details>)}
      </section>:locked}
      {!!s.records.length&&<DashboardDetails role="caregiver" page={page} shared={s}/>}
    </>;
    if(page==='contacts'){
      const e=s.emergency;
      if(!e)return locked;
      const phone=e.phone.replace(/[^+0-9]/g,'');
      return <section className="dash-panel"><h2>{e.name||'No emergency contact saved'}</h2>
        {/^\+?\d{5,15}$/.test(phone)&&<a className="dash-action" href={'tel:'+phone}><Phone size={18}/> Call {e.phone}</a>}
        <p>This opens your phone dialer. CareBridge does not dispatch emergency services.</p>
        <h3>Essential information</h3><p>Blood group · {e.bloodGroup||'Not recorded'}</p>
        <p>Allergies · {e.allergies.join(', ')||'Not recorded'}</p><p>Conditions · {e.conditions.join(', ')||'Not recorded'}</p></section>;
    }
    if(page!=='overview')return <DashboardDetails role="caregiver" page={page} shared={s}/>;
    const meds=schedule(s,today),taken=meds.filter(m=>m.doseStatus==='taken').length;
    const missed=meds.filter(m=>m.doseStatus==='missed').length;
    const cards:[Page,string,number|undefined,typeof Pill][]=[
      ['connected','Linked patients',user.patients.length,UsersRound],['reminders','Scheduled today',p?.viewSchedule?meds.length:undefined,Pill],
      ['reminders','Taken',p?.viewSchedule?taken:undefined,CheckCircle2],['reminders','Missed',p?.viewSchedule?missed:undefined,Clock3],
      ['appointments','Upcoming visits',p?.approveAppointments?s.appointments.filter(a=>Date.parse(a.dateTime)>Date.now()).length:undefined,CalendarDays],
      ['alerts','Unread',unread.length,Bell]];
    return <>
      <div className="metrics">{cards.map(([to,label,value,Icon])=><a key={label} href={route(to)}><Icon size={21}/><strong>{value??'—'}</strong>{label}</a>)}</div>
      {!s.access.length&&<p>No medical information shared. Ask {s.patientName} to choose permissions in Family Care Circle.</p>}
      <div className="monitorGrid">
        <section className="dash-panel"><h2>Reminders & alerts</h2>
          {!unread.length&&<p>You’re up to date.</p>}
          {unread.slice(0,4).map(e=><article key={e.id}><a href={route(e.page)}>{e.title}</a><p>{dateLabel(e.at)}</p></article>)}
          <a href={route('alerts')}>All notifications →</a>
        </section>
        {p?.viewSchedule?<Progress s={s}/>:locked}
      </div>
      <section className="dash-panel"><h2>Recent activity</h2>
        {s&&schedule(s,today).filter(m=>m.doseStatus!=='pending').map(m=><article key={m.id}>{m.name} · {m.doseStatus} · {m.scheduledTime}</article>)}
        {events.filter(e=>Date.parse(e.at)<=Date.now()).slice(0,5).map(e=><article key={e.id}>{e.title} · {dateLabel(e.at)}</article>)}
        {!meds.some(m=>m.doseStatus!=='pending')&&!events.some(e=>Date.parse(e.at)<=Date.now())&&<p>No recent shared activity.</p>}
        <a href={route('updates')}>View shared tasks & updates →</a>
      </section>
    </>
  }
  return <div className="monitor">
    {page==='overview'&&<header className="welcome"><HeartPulse/><h2>Welcome, {user.fullName}</h2>
      <p>{s?'Today’s care for '+s.patientName:'Link a patient to start monitoring shared care.'}</p>
      <div className="tools"><a href={route('connected')}><Plus size={17}/> Link Patient</a>
      {s&&<><a href={route('reminders')}>Track doses</a><a href={route('appointments')}>Visits</a></>}
      <a href={route('alerts')}><Bell size={16}/> {unread.length} unread</a></div></header>}
    {message&&<p role="status">{message}</p>}
    <fieldset disabled={busy}>{panel()}</fieldset>
  </div>
}
