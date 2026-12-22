import {ChartForm} from './CareForms';
import {useState,type ReactNode} from 'react';
import type {CareBridgeState,UserRole,CareCirclePermissions,Observation,VisitRequest} from '../types/carebridge';
import {Empty,href,type Page} from './DashboardShell';

// Never derive grants from a display name or from the current URL.
export interface SharedCare {
  access:string[];
  permissions:CareCirclePermissions;
  personal:NonNullable<CareBridgeState['personalSchedule']>;
  current?:string;
  versions:CareBridgeState['versions'];
  doctors:{id:string;fullName:string;specialization:string;hospital:string}[];
  observations:Observation[];
  adherence:CareBridgeState['adherenceHistory'];
  emergency:{allergies:string[];conditions:string[];bloodGroup:string;name:string;phone:string}|null;
  visits:VisitRequest[];
  updates:{id:string;message:string;sentAt:string}[];
  patientName:string;
  appointments:CareBridgeState['appointments'];
  tasks:CareBridgeState['tasks'];
  notifications:CareBridgeState['notifications'];
  medicines:Pick<CareBridgeState['activeSchedule'][number],'id'|'name'|'scheduledTime'|'reminderTime'|'doseStatus'|'strength'|'instructions'|'frequency'|'timingSlot'|'lastUpdatedAt'>[];
  records:{id:string;title:string;excerpt:string}[];
  members:{id:string;name:string;relation:string}[];
}

function Panel({title,children}:{title:string;children:ReactNode}) {
  return <section className="dash-panel"><h2>{title}</h2>{children}</section>;
}

export function VisitPlanner({state,checked,setChecked}:{
  state:CareBridgeState|null;checked:string[];setChecked:(items:string[])=>void;
}) {
  const items=['Confirm the appointment time and location','Gather prescriptions and recent reports','List questions for your doctor'];
  const questions=state?.reconciliationCases.flatMap(c=>c.doctorQuestions.filter(q=>!q.resolved)) ?? [];
  return <>
    {state&&<Panel title={'Visit summary · '+state.patient.name}>
      <p>Conditions · {state.patient.conditions.join(', ')||'Not recorded'}</p>
      <p>Allergies · {state.patient.allergies.join(', ')||'Not recorded'}</p>
      <p>Medicines · {state.activeSchedule.map(m=>m.name+' '+m.strength+' '+m.frequency+' · '+m.scheduledTime).join('; ')||'No verified schedule'}</p>
      <p>Open prescription reviews · {state.reconciliationCases.filter(c=>c.status!=='clinically_confirmed').length}</p>
    </Panel>}
    <Panel title="Before your visit">
      <p aria-live="polite">{checked.length} of {items.length} ready · This checklist lasts until you leave the dashboard.</p>
      {items.map(item=><label key={item}><input type="checkbox" checked={checked.includes(item)}
        onChange={e=>setChecked(e.target.checked?[...checked,item]:checked.filter(x=>x!==item))}/>{item}</label>)}
      <button className="dash-action" onClick={()=>window.print()}>Print visit plan</button>
    </Panel>
    <Panel title="Appointments">
      {state?.appointments.length ? state.appointments.map(a=><article key={a.id}><b>{a.doctorName}</b><p>{a.dateTime} · {a.hospital}</p></article>) : <p>No appointments available.</p>}
    </Panel>
    <Panel title="Questions from your prescriptions">
      {questions.length ? questions.map(q=><article key={q.id}>{q.question}</article>) : <p>No open questions available.</p>}
    </Panel>
  </>;
}

function SharedDetails({shared,page}:{shared?:SharedCare;page:Page}) {
  if (!shared) return <Empty page={page}/>;
  const {patientName,appointments,medicines,notifications,records,tasks,members}=shared;
  let rows:ReactNode[]=[];
  switch (page) {
    case 'connected':
      return <Panel title={patientName}><a className="dash-action" href={href('caregiver','shared')}>View shared records</a>
        <a className="dash-action" href={href('caregiver','updates')}>Care updates</a></Panel>;
    case 'shared':
      rows=records.map(r=><details key={r.id}><summary>{r.title}</summary><p>{r.excerpt}</p></details>);break;
    case 'reminders':
      rows=[...medicines].sort((a,b)=>Number(b.doseStatus==="missed")-Number(a.doseStatus==="missed")).map(m=><article key={m.id}><b>{m.scheduledTime} · {m.name}</b>{m.reminderTime&&<p>Personal reminder · {m.reminderTime}</p>}<p>{m.doseStatus}</p></article>);break;
    case 'appointments':
      rows=appointments.filter(a=>a.dateTime.slice(0,10)>=new Date().toLocaleDateString('sv-SE')).map(a=><article key={a.id}><b>{a.dateTime} · {a.doctorName}</b><p>{a.hospital} · {a.specialty} · {a.acknowledged?'Confirmed':'Awaiting confirmation'}</p></article>);break;
    case 'circle':
      rows=members.map(m=><article key={m.id}><b>{m.name}</b><p>{m.relation}</p></article>);break;
    case 'updates':
      rows=shared.updates.map(update=><article key={update.id}><b>{new Date(update.sentAt).toLocaleString()}</b><p>{update.message}</p></article>);
      rows.push(...tasks.map(t=><article key={t.id}><b>{t.title}</b><p>{t.category} · {t.assignee} · Due {t.dueDate} · {t.completed?'Complete':'Open'}</p></article>));break;
  }
  if (page==='updates'||page==='alerts') {
    rows.push(...notifications.filter(n=>page==='updates'?n.channel==='Schedule Update':n.channel!=='Schedule Update')
      .map(n=><article key={'notification-'+n.id}><b>{n.channel}</b><p>{n.message}</p><small>{n.sentAt} · {n.status}</small></article>));
  }
  return rows.length?<Panel title={patientName}>{page==='appointments'&&<p>Upcoming visits · times are local to the clinic.</p>}{page==='reminders'&&<p>Missed medicines appear first. Status is reported by the patient.</p>}{rows}</Panel>:<Empty page={page}/>;
}

export function DashboardDetails({state,role,page,shared,openCase,draft,setDraft,patientId,onSave}:{
  state?:CareBridgeState;role:UserRole;page:Page;shared?:SharedCare;
  patientId?:string;onSave?:(s:CareBridgeState)=>void;
  openCase?:(id:string)=>void;draft?:string;setDraft?:(value:string)=>void;
}) {
  const [query,setQuery]=useState('');
  const matches=(value:string)=>value.toLowerCase().includes(query.trim().toLowerCase());
  if (role==='caregiver') return <SharedDetails page={page} shared={shared}/>;
  if (!state) return <Empty page={page}/>;
  const {patient,activeSchedule,versions,reconciliationCases:cases}=state;
  const search=(label:string)=><input type="search" aria-label={label} placeholder={label} value={query} onChange={e=>setQuery(e.target.value)}/>;
  switch(page) {
    case 'patients':
    case 'assigned':
      return <Panel title={page==='assigned'?'Current patient':'Patient directory'}>
        {search('Search by patient name')}
        {matches(patient.name)?<article><b>{patient.name}</b><p>{patient.age ? patient.age+" years" : "Age unknown"} · {patient.primaryPhysician}</p>
          <a className="dash-action" href={href(role,'history')}>Health history</a>
          <a className="dash-action" href={href(role,'clinicalRecords')}>Review records</a>
          <a className="dash-action" href={href(role,'notes')}>Visit notes</a>
        </article>:<p>No matching patients.</p>}
      </Panel>;
    case 'history':
      return <>
        <Panel title={patient.name}><p>Conditions · {patient.conditions.join(', ')||'Not recorded'}</p>
          <p>Allergies · {patient.allergies.join(', ')||'Not recorded'}</p></Panel>
        <Panel title="Visit history">{state.visitNotes?.length?state.visitNotes.map(n=><article key={n.id}><b>{new Date(n.createdAt).toLocaleString()} · {n.author}</b><p>{n.text}</p></article>):<p>No visit notes available.</p>}</Panel>
        <Panel title="Schedule history">{versions.length?[...versions].reverse().map(v=>
          <details key={v.version}><summary>{v.createdAt} · {v.confirmedBy}</summary>
            <p>{v.summary}</p>{v.medications.map((m,i)=><p key={i}>{m.name} {m.strength} · {m.frequency}</p>)}
          </details>):<p>No schedule history available.</p>}</Panel>
      </>;
    case 'medicationReview':
      return activeSchedule.length?<Panel title={patient.name}>{activeSchedule.map(m=><article key={m.id}>
        <b>{m.name} {m.strength}</b><p>{m.frequency} · {m.scheduledTime} · {m.doseStatus}</p>
        <p>{m.instructions}</p><details><summary>Prescription source</summary>{m.citationPassage}</details>
      </article>)}<a className="dash-action" href={href(role,'verify')}>Review prescriptions</a></Panel>:<Empty page={page}/>;
    case 'clinicalRecords':
    case 'records': {
      const found=cases.filter(c=>matches([c.oldDocumentTitle,c.newDocumentTitle,c.oldRawExcerpt,c.newRawExcerpt,...c.comparisons.map(m=>m.medicine)].join(' ')));
      return <Panel title="Prescription records">{search('Search documents or medicines')}
        {found.length?found.map(c=><article key={c.id}>
          <b>{c.createdAt} · {c.status.replaceAll('_',' ')}</b>
          <details><summary>{c.oldDocumentTitle}</summary><p>{c.oldRawExcerpt||'No excerpt available.'}</p></details>
          <details><summary>{c.newDocumentTitle}</summary><p>{c.newRawExcerpt||'No excerpt available.'}</p></details>
          {openCase && <button className="dash-action" onClick={()=>openCase(c.id)}>Review this prescription</button>}
        </article>):<p>{query?'No matching records.':'No prescription records available.'}</p>}
      </Panel>;
    }
    case 'notes':
      return <>
        <Panel title={'Visit with '+patient.name}>
          {patientId&&onSave&&<ChartForm url="/api/visit-notes" patientId={patientId} label="Save signed note" onSave={s=>{onSave(s);setDraft?.('');}}>
          <label htmlFor="visit-note">Visit note draft</label>
          <textarea name="text" required maxLength={8000} id="visit-note" rows={7} value={draft} onChange={e=>setDraft?.(e.target.value)}/>
          <p>Save to add this note to the patient's history with your account name and the current time.</p>
          </ChartForm>}
          {draft?.trim() && <a className="dash-action" href={'data:text/plain;charset=utf-8,'+encodeURIComponent(draft)} download="visit-note.txt">Download draft</a>}
        </Panel>
        <Panel title="Saved visit notes">{state.visitNotes?.length?state.visitNotes.map(n=><article key={n.id}><b>{new Date(n.createdAt).toLocaleString()} · {n.author}</b><p>{n.text}</p></article>):<p>No notes saved.</p>}</Panel>
        <Panel title="Previous review notes">{cases.some(c=>c.reviewerNote)?cases.filter(c=>c.reviewerNote).map(c=>
          <article key={c.id}><b>{c.reviewedAt} · {c.reviewerName}</b><p>{c.reviewerNote}</p></article>):<p>No notes recorded.</p>}</Panel>
      </>;
    default:return <Empty page={page}/>;
  }
}
