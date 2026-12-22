import {useEffect,useState,type FormEvent} from 'react';
import {request} from '../utils/api';
type Member={id:string;role:'clinician'|'caregiver';email:string;fullName:string;approved:number};
type AccessList={members:Member[];invitations:{email:string;expires:number;usedAt:number|null;cancelledAt:number|null}[];closed:{email:string;closed:string;role:string}[]};
export function Connections({refresh}:{refresh:()=>void}) {
  const [history,setHistory]=useState<AccessList>();
  const [members,setMembers]=useState<Member[]>();
  const [invite,setInvite]=useState<{email:string;code:string}>();
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const load=()=>request<AccessList>('/api/access').then(data=>{
    setHistory(data);setMembers(data.members);
    setInvite(prev=>data.members.some(m=>m.email===prev?.email)?undefined:prev);
  });
  useEffect(()=>{
    const events=new EventSource('/api/connections/events');
    const reload=()=>void load().catch(()=>setMessage('Unable to load connections.'));
    events.onopen=reload;
    events.onmessage=reload;
    reload();
    return ()=>events.close();
  },[]);
  async function submit(event:FormEvent<HTMLFormElement>,doctor:boolean) {
    event.preventDefault();
    const form=event.currentTarget;
    const email=new FormData(form).get('email');
    if(doctor&&!window.confirm('Give the doctor at '+email+' permission to view and update your chart, prescriptions, reports and appointments?'))return;
    setMessage('');setBusy(true);
    try{
      if(doctor){
        await request('/api/access/doctors',{email});await load();
        setMessage('Doctor access granted.');
      } else {
        const result=await request<{code:string}>('/api/access/invitations',{email});
        setInvite({code:result.code,email:String(email).trim().toLowerCase()});
      }
      form.reset();
      if(!doctor)await load();
    }catch(e){setMessage(e instanceof Error?e.message:'Unable to update access.');}
    finally{setBusy(false);}
  }
  async function decide(member:Member,action:string){
    const verb=action==='approve'?'Approve and share your name with ':action==='reject'?'Reject the request from ':'Revoke access for ';
    if(!window.confirm(verb+member.email+'?'))return;
    setBusy(true);setMessage('');
    try{
      await request('/api/access/'+member.id+'/'+action,{});
      await load();setMessage(action==='approve'?'Approved. All medical permissions start off.':action==='reject'?'Request rejected.':'Access revoked.');refresh();
    }catch{setMessage('Could not update access. Please refresh and try again.');}
    finally{setBusy(false);}
  }
  return <section className="dash-panel">
    <h2>Manage access</h2>
    <p>New caregivers use the code to register. Existing caregivers can enter it under My Patients or send a request using your ID or email. Approval shares your name only. Use the controls below to share medical details. Alerts and schedule history also require schedule access.</p>
    {[false,true].map(doctor=><form key={String(doctor)} onSubmit={e=>submit(e,doctor)}>
      <label className="flex-wrap">{doctor?'Doctor email':'Caregiver email'}
        <input required name="email" type="email" className="min-w-0 rounded-xl p-3 border w-full sm:max-w-sm"/>
      </label>
      <button className="dash-action" disabled={busy}>{doctor?'Grant doctor access':'Generate invitation code'}</button>
    </form>)}
    {invite && <div role="status" className="mt-4"><p>Share this one-time code privately with <b>{invite.email}</b>. It expires in 24 hours.</p>
      <code className="select-all break-all">{invite.code}</code>
      <button type="button" className="dash-action" onClick={async()=>{
        try {await navigator.clipboard.writeText(invite.code);setMessage('Invitation code copied.');}
        catch {setMessage('Select the invitation code and copy it manually.');}
      }}>Copy code</button></div>}
    <p role="status">{message}</p>
    {history&&!!(history.invitations.length||history.closed.length)&&<details className="my-3 [overflow-wrap:anywhere]">
      <summary className="cursor-pointer font-semibold">Invitation and access history</summary>
      <p>Codes are shown once. Generating another code for the same address cancels the previous unused one.</p>
      {history.invitations.map((i,n)=><p key={n}>{i.email} · {i.usedAt?'Used '+new Date(i.usedAt).toLocaleString():i.cancelledAt?'Cancelled':(i.expires<=Date.now()?'Expired ':'Expires ')+new Date(i.expires).toLocaleString()}</p>)}
      {history.closed.map(m=><p key={m.email}>{m.role==='clinician'?'Doctor':'Caregiver'} · {m.email} · {m.closed}</p>)}
    </details>}
    <button className="dash-action" disabled={busy} onClick={()=>{setMessage("");void load().catch(()=>setMessage("Unable to load connections."));}}>Refresh requests</button>
    {members?.map(m=><article key={m.id}>
      <b>{m.fullName} · {m.email}</b>
      <p>{m.role==='clinician'?'Doctor':'Caregiver'} · {m.approved?'Connected':'Awaiting approval'}</p>
      {!m.approved && <button className="dash-action" disabled={busy} onClick={()=>decide(m,'approve')}>Approve</button>}
      <button className="dash-action" disabled={busy} onClick={()=>decide(m,m.approved?'revoke':'reject')}>{m.approved?'Revoke access':'Reject'}</button>
    </article>)}
    {!members && !message && <p>Loading connections…</p>}
    {members?.length===0 && <p>No connections yet.</p>}
  </section>;
}
