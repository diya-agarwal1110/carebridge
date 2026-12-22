import {useEffect,useState,type ReactNode} from 'react';
import {api,request} from '../utils/api';
import type {CareBridgeState} from '../types/carebridge';
import type {InteractionReport} from '../types/records';

type Save=(state:CareBridgeState)=>void;
export function ChartForm({children,url,patientId,onSave,label,reset=true}:{
  children:ReactNode;url:string;patientId?:string;onSave:Save;label:string;reset?:boolean;
}){
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  return <form className="clinical-form" onInput={()=>setMessage('')} onSubmit={async e=>{
    e.preventDefault();const form=e.currentTarget;
    setBusy(true);setError('');setMessage('');
    try{
      const headers=new Headers({'Content-Type':'application/json'});
      if(patientId)headers.set('x-patient-id',patientId);
      const r=await api(url,{method:'POST',headers,body:JSON.stringify(Object.fromEntries(new FormData(form)))});
      const data=await r.json();
      if(!r.ok||!data.state)throw Error(data.error||'Could not save changes.');
      if(reset)form.reset();
      onSave(data.state);setMessage('Saved.');
    }catch(e){setError(e instanceof Error?e.message:'Could not save changes.');}
    finally{setBusy(false);}
  }}>
    {children}
    <button className="dash-action no-print" disabled={busy}>{busy?'Saving…':label}</button>
    {error && <p role="alert">{error}</p>}<p role="status">{message}</p>
  </form>;
}

export function EmergencyForm({state,onSave}:{state:CareBridgeState;onSave:Save}){
  const p=state.patient;
  return <ChartForm url="/api/emergency" label="Save emergency details" reset={false} onSave={onSave}>
    <p>These details are patient-reported. Save changes before printing.</p>
    <label>Blood group<select name="bloodGroup" defaultValue={p.bloodGroup}>
      {['Unknown','A+','A-','B+','B-','AB+','AB-','O+','O-'].map(g=><option key={g}>{g}</option>)}</select></label>
    <label>Allergies, separated by commas<input maxLength={500} name="allergies" defaultValue={p.allergies.join(', ')}/></label>
    <label>Conditions, separated by commas<input maxLength={500} name="conditions" defaultValue={p.conditions.join(', ')}/></label>
    <label>Emergency contact<input name="emergencyContactName" defaultValue={p.emergencyContactName}/></label>
    <label>Contact phone<input name="emergencyContactPhone" type="tel" defaultValue={p.emergencyContactPhone}/></label>
    <label>Primary physician<input name="primaryPhysician" defaultValue={p.primaryPhysician}/></label>
  </ChartForm>;
}

export function PlanningForms({state,onSave,showUpdates}:{state:CareBridgeState;onSave:Save;showUpdates:boolean}){
  const members=state.careCircle.filter(m=>m.role==='caregiver');
  return <div className="dash-grid no-print">
    <section className="dash-panel"><h2>Schedule an appointment</h2>
      <p>Record a visit already arranged with your doctor. Use local time at the clinic.</p>
      <ChartForm url="/api/appointments" onSave={onSave} label="Save appointment">
        <label>Doctor<input name="doctorName" required maxLength={160}/></label>
        <label>Location<input name="hospital" required maxLength={160}/></label>
        <label>Specialty<input name="specialty" maxLength={160}/></label>
        <label>Visit time<input name="dateTime" type="datetime-local" required/></label>
      </ChartForm>
    </section>
    {showUpdates&&members.length>0&&<section className="dash-panel">
      <h2>Share a care update</h2><p>Only the selected caregiver will receive this message in Care Updates.</p>
      <ChartForm url="/api/care-updates" onSave={onSave} label="Share update">
        <label>Caregiver<select required name="memberId" defaultValue="">
          <option value="" disabled>Choose a caregiver</option>
          {members.map(m=><option value={m.id} key={m.id}>{m.name} · {m.phone}</option>)}
        </select></label>
        <label>Update<textarea required name="message" maxLength={1000}/></label>
      </ChartForm>
    </section>}
  </div>;
}

export function Interactions({state}:{state:CareBridgeState}){
  const [report,setReport]=useState<InteractionReport>();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const drugs=state.activeSchedule.map(m=>m.name);
  return <section className="dash-panel">
    <h2>Check medicine label mentions</h2>
    <p>{drugs.join(' · ')||'No verified medicines available.'}</p>
    <p>This optional search sends medicine names to openFDA, one at a time per query. It searches up to two US labels per name for exact mentions of other medicines on your schedule. It can miss brand names, drug classes and other interactions.</p>
    <p>Ask your pharmacist or doctor to verify the full list before making changes. A missing match does not establish safety.</p>
    {drugs.length<2?<p>At least two medicines are needed.</p>:<button className="dash-action" disabled={busy} onClick={async()=>{
      setBusy(true);setReport(undefined);setError('');
      try{setReport(await request<InteractionReport>('/api/interactions',{consent:true}));}
      catch(e){setError(e instanceof Error?e.message:'Label search unavailable.');}
      finally{setBusy(false);}
    }}>{busy?'Checking…':'Send names and check labels'}</button>}
    {error&&<p role="alert">{error}</p>}
    {report&&<>
      <p>Labels searched · {report.checked.join(', ')||'None'}</p>
      {!!report.unavailable.length&&<p role="alert">Not checked · {report.unavailable.join(', ')}</p>}
      {!report.matches.length&&report.checked.length>0&&<p>No direct name mentions found in the labels searched.</p>}
      {report.matches.map(m=><article key={m.drug+'-'+m.other}>
        <h2>Review with a professional · {m.drug} and {m.other}</h2>
        <p>Possible interaction mention in the {m.drug} label. This is not a confirmed interaction.</p>
        <blockquote>…{m.excerpt}…</blockquote>
        <a className="text-blue-800 underline" href={m.label} target="_blank" rel="noreferrer">Read the full DailyMed label</a>
      </article>)}
    </>}
  </section>;
}

export function PersonalSchedule({state,onSave}:{state:CareBridgeState;onSave:Save}){
  const localDay=()=>new Date().toLocaleDateString('sv-SE');
  const [today,setToday]=useState(localDay);
  useEffect(()=>{
    const timer=setInterval(()=>setToday(localDay()),30000);
    return ()=>clearInterval(timer);
  },[]);
  const rows=state.personalSchedule??[];
  const url='/api/personal-schedule';
  return <section className="rounded-2xl border p-4 space-y-3 [overflow-wrap:anywhere]">
    <h2 className="text-xl font-bold">My daily medicine schedule</h2>
    <p>Enter the dose and time from your prescription. These personal reminders appear here only. Check for overlap with your doctor’s schedule below.</p>
    <details open={!rows.length}>
      <summary className="cursor-pointer font-bold py-2">+ Add medicine</summary>
      <ChartForm url={url} onSave={onSave} label="Save medicine">
        <input type="hidden" name="action" value="add"/>
        <input type="hidden" name="today" value={today}/>
        <label>Medicine name<input required maxLength={160} name="name"/></label>
        <label>Prescribed dose and instructions<input required maxLength={160} name="dose"/></label>
        <label>Daily time<input required type="time" name="time"/></label>
        <label>Last day (optional)<input type="date" min={today} name="end"/></label>
        <small>For multiple daily times, add each time separately.</small>
      </ChartForm>
    </details>
    {rows.map(r=>{
      const done=r.takenOn===today;
      const ended=r.end&&r.end<today;
      return <article key={r.id} className="border-t pt-3">
        <h3 className="font-bold">{r.time} · {r.name}</h3>
        <p>{r.dose}</p>
        <p>{ended?'Ended':done?'Taken today':r.missedOn===today?'Missed today':'Pending today'}{r.end?' · Last day '+r.end:''}</p>
        {!ended&&<ChartForm key={today+done} url={url} onSave={onSave} label={done?'Undo taken':'Mark as taken'}>
          <input type="hidden" name="today" value={today}/>
          <input type="hidden" name="id" value={r.id}/>
          <input type="hidden" name="action" value={done?'undo':'taken'}/>
        </ChartForm>}
        <details><summary className="cursor-pointer py-2">Remove reminder</summary>
          <ChartForm url={url} onSave={onSave} label="Confirm removal">
            <input type="hidden" name="today" value={today}/>
            <input type="hidden" name="id" value={r.id}/>
            <input type="hidden" name="action" value="remove"/>
          </ChartForm>
        </details>
      </article>
    })}
  </section>
}
