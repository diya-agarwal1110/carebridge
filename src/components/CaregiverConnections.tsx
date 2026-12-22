import {useState,type FormEvent} from 'react';
import {request,selectedPatient,type User} from '../utils/api';
import type {SharedCare} from './DashboardDetails';

export function CaregiverConnections({user,shared}:{user:User;shared?:SharedCare}) {
  const [message,setMessage]=useState('');
  const [query,search]=useState('');
  const [busy,setBusy]=useState(false);
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=event.currentTarget;
    setBusy(true);setMessage('');
    try {
      await request('/api/connections',{invitation:new FormData(form).get('invitation')});
      form.reset();
      window.dispatchEvent(new Event('refresh-connections'));
    } catch(error) {
      setMessage(error instanceof Error?error.message:'Unable to submit the request.');
    } finally {setBusy(false);}
  }
  return <section className="dash-panel">
    <h2>Link Patient</h2>
    <form onSubmit={async e=>{
      e.preventDefault();const form=e.currentTarget;setBusy(true);
      try{
        await request('/api/connections/link',{target:new FormData(form).get('target')});
        form.reset();setMessage('If eligible, the patient will receive your request. For a closed connection, ask for a new invitation.');
        window.dispatchEvent(new Event('reload-profile'));
      }catch(err){setMessage((err as Error).message)}finally{setBusy(false)}
    }}>
      <label>Patient ID or registered email<input name="target" required maxLength={254}/></label>
      <button disabled={busy} className="dash-action">Send link request</button>
    </form>
    <h2>Have an invitation?</h2>
    <p>Enter a code issued for {user.email}. The patient must approve your request before you can see their name or shared information.</p>
    <form onSubmit={submit}>
      <label className="flex-wrap">Invitation code
        <input className="min-w-0 rounded-xl p-3 border w-full sm:max-w-md" name="invitation" required autoComplete="off" spellCheck={false} maxLength={64}/>
      </label>
      <button type="submit" disabled={busy} className="dash-action">{busy?'Submitting…':'Submit connection request'}</button>
      {message && <p role="alert">{message}</p>}
    </form>
    <div className="mt-6" aria-live="polite">
      <h2>Connection status</h2>
      {user.patients.length>1&&<input aria-label="Search linked patients" placeholder="Search linked patients" value={query} onChange={e=>search(e.target.value)}/>}
      {user.patients.filter(p=>p.fullName.toLowerCase().includes(query.trim().toLowerCase())).map(patient=><article key={patient.id}>
        <b>{patient.fullName} · Approved</b>
        {patient.id!==selectedPatient(user)?.id&&<button onClick={()=>{sessionStorage.setItem("patient:"+user.id,patient.id);location.reload()}}>View patient</button>}
        {shared && patient.id===selectedPatient(user)?.id && <p>Shared with you · {shared.access.length?shared.access.join(', '):'No medical information shared'}</p>}
      </article>)}
      {user.requests.map((item,index)=><article key={index}>
        <b>{item.status==='pending'?'Pending patient approval':item.status==='rejected'?'Request rejected':'Access revoked'}</b>
        {item.requestedAt && <p>Requested {new Date(item.requestedAt).toLocaleString()}</p>}
        {item.status!=='pending' && <p>To reconnect, ask for a new invitation code.</p>}
      </article>)}
      {!user.patients.length&&!user.requests.length && <p>No requests yet.</p>}
    </div>
    <button type="button" className="dash-action" onClick={()=>window.dispatchEvent(new Event('refresh-connections'))}>Refresh status</button>
  </section>;
}
