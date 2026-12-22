import {useEffect,useState} from 'react';
import {api,request} from '../utils/api';
import {readDocument} from './LocalRecords';
import {headerFields,medicineFields,blankDetails,blankMedicine,type Prescription,type Details,type Report} from '../types/prescription';
import type {ReconciliationCase} from '../types/carebridge';

type History={items:Prescription[];reports:Report[];cases:ReconciliationCase[]};
type Props={configured:boolean|null;revision:number;ids:string[];choose:(side:number,id:string)=>void;
  deleted:(id:string)=>void;openCase:(item:ReconciliationCase)=>void};
const button='rounded-xl border border-teal-700 text-teal-800 px-3 py-2 text-sm font-semibold bg-white disabled:opacity-50';
const input='w-full min-w-0 rounded-lg border border-slate-300 p-2 bg-white text-sm';
const labels:Record<string,string>={doctor:'Doctor name',date:'Prescription date',patient:'Patient name',instructions:'Instructions',name:'Medicine name',strength:'Strength',dosage:'Dosage',frequency:'Frequency',duration:'Duration'};
function ReportView({report,expanded}:{report:Report;expanded:boolean}){
 return <details className="rounded-xl bg-slate-50 p-3" open={expanded}>
   <summary className="cursor-pointer font-semibold">{report.prior} → {report.current} · {new Date(report.created).toLocaleString()}</summary>
   <p className="my-2">Informational only. Verify changes with a qualified healthcare professional before changing any medicine.</p>
   {Object.entries(report.groups).map(([group,lines])=><section key={group} className="mt-3">
    <h4 className="font-bold text-teal-900">{group}</h4>
    {lines.length?lines.map((line,i)=><p key={i} className="my-1 border-l-4 border-teal-500 whitespace-pre-wrap bg-white p-2">{line}</p>):<p>None identified</p>}
   </section>)}
 </details>
}
export function PrescriptionHistory({configured,revision,ids,choose,deleted,openCase}:Props){
 const [history,setHistory]=useState<History>();
 const [editing,setEditing]=useState<Prescription>();
 const [draft,setDraft]=useState<Details>(blankDetails);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [error,setError]=useState('');
 const [pairs,setPairs]=useState<Record<string,string>>({});
 const [refresh,setRefresh]=useState(0);
 const [reportId,setReportId]=useState('');
 useEffect(()=>{
   let active=true;
   setError('');
   request<History>('/api/prescriptions').then(h=>{if(active)setHistory(h)}).catch(()=>{if(active)setError('Could not load prescription history. Please retry.')});
   return ()=>{active=false};
 },[revision,refresh]);
 const [prior,current]=ids.map(id=>history?.items.find(r=>r.id===id));
 useEffect(()=>{setPairs({});setReportId('')},[ids[0],ids[1],prior?.version,current?.version]);
 async function run(work:()=>Promise<void>){
   setError('');setMessage('');setBusy(true);
   try{await work()}catch(e){setError(e instanceof Error?e.message:'Please try again.')}finally{setBusy(false)}
 }
 const medicines=draft.medicines;
 const reload=()=>setRefresh(n=>n+1);
 function edit(rx:Prescription){
   if(editing&&!confirm('Discard the current draft?'))return;
   setDraft(rx.details??blankDetails());setEditing(rx);setMessage('');setError('');
 }
 return <fieldset disabled={busy} className="min-w-0 space-y-3 [overflow-wrap:anywhere] text-slate-800">
   <h2 className="text-xl font-bold">Prescription history</h2>
   {!history&&!error&&<p>Loading prescriptions…</p>}
   {history&&!history.items.length&&<p>Upload a prescription above to save the original and review its details here.</p>}
   {history?.items.map(rx=><article key={rx.id} className="border border-slate-200 p-3 space-y-2 rounded-xl">
    <h3 className="font-semibold">{rx.name}</h3>
    <p className="text-sm">Doctor · {rx.details?.doctor||'Awaiting review'} · Prescription date · {rx.details?.date||'Unknown'} · Uploaded · {rx.uploaded?new Date(rx.uploaded).toLocaleString():'Unknown'}</p>
    <div className="flex flex-wrap gap-2">
     <button className={button} onClick={()=>edit(rx)}>View / edit details</button>
     {['Prior','New'].map((label,i)=><button key={label} className={button} aria-pressed={ids[i]===rx.id} onClick={()=>choose(i,rx.id)}>{ids[i]===rx.id?'✓ ':''}Use as {label}</button>)}
     <button className={button} onClick={()=>run(async()=>{
       const url=URL.createObjectURL(await readDocument(rx.id));
       const a=document.createElement('a');a.href=url;a.download=rx.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
     })}>Download original</button>
     <button className="text-red-700 p-2" onClick={()=>{
       if(confirm('Delete this original from the vault and remove its details? Saved reports will remain.'))run(async()=>{
         const response=await api('/api/documents/'+rx.id,{method:'DELETE'});
         if(!response.ok)throw Error('Could not delete prescription.');
         if(editing?.id===rx.id)setEditing(undefined);
         deleted(rx.id);reload();setMessage('Prescription deleted.');
       });
     }}>Delete</button>
    </div>
    {editing?.id===rx.id&&<div className="bg-slate-50 space-y-3 p-3 rounded-xl">
      <p>Check against the original before saving. Leave unclear fields blank to mark them uncertain.</p>
      {configured&&<button className={button} onClick={()=> {
        if(confirm('Send this original prescription, including personal information, to Google Gemini for extraction? This replaces the unsaved draft.'))run(async()=>{
          const details=await request<Details>('/api/prescriptions/'+rx.id+'/extract',{consent:true});
          setDraft(details);setMessage('Draft only. Check every field before saving.');
        });
      }}>Extract with Gemini</button>}
      <div className="grid gap-2 md:grid-cols-2">{headerFields.map(k=><label key={k}>{labels[k]}
        <input className={input} value={draft[k]} maxLength={1000} onChange={e=>setDraft({...draft,[k]:e.target.value})}/>
      </label>)}</div>
      {medicines.map((m,i)=><div key={i} className="grid gap-2 md:grid-cols-2 border-t pt-2">
        {medicineFields.map(k=><label key={k}>{labels[k]}
          <input className={input} value={m[k]} maxLength={1000} onChange={e=>setDraft({...draft,medicines:medicines.map((n,j)=>i===j?{...n,[k]:e.target.value}:n)})}/>
        </label>)}
        <button className={button} onClick={()=>setDraft({...draft,medicines:medicines.filter((_,j)=>i!==j)})}>Remove medicine</button>
      </div>)}
      <div className="flex flex-wrap gap-2">
       <button className={button} onClick={()=>setDraft({...draft,medicines:[...medicines,blankMedicine()]})}>Add medicine</button>
       <button className={button} onClick={()=>run(async()=>{
         await request('/api/prescriptions/'+rx.id+'/save',{details:draft,version:editing.version});
         setEditing(undefined);reload();setMessage('Reviewed details saved.');
       })}>Save reviewed details</button>
       <button className={button} onClick={()=>setEditing(undefined)}>Cancel</button>
      </div>
    </div>}
   </article>)}
   {busy&&<p role="status">Working…</p>}
   {message&&<p role="status" className="text-teal-800">{message}</p>}
   {error&&<p role="alert" className="text-red-700">{error} <button onClick={reload}>Reload history</button></p>}
   {prior&&current&&<div className="space-y-2">
     <h3 className="font-bold">{prior.name} → {current.name}</h3>
     {prior.id===current.id?<p>Choose two different files.</p>:!prior.details?.medicines.length||!current.details?.medicines.length?
      <p>Review and save the medicines for both files before comparing.</p>:<>
      <p>Exact medicine names match automatically. Pair renamed or repeated medicines only if you have verified the match.</p>
      {prior.details.medicines.map((m,i)=><label className="block" key={i}>{m.name} · {m.strength}
       <select className={input} value={pairs[i]??''} onChange={e=>setPairs({...pairs,[i]:e.target.value})}>
         <option value="">Match by name</option>
         {current.details!.medicines.map((n,j)=><option key={j} value={j}>{n.name} · {n.strength}</option>)}
       </select>
      </label>)}
      <button className={button} disabled={!!editing} onClick={()=>run(async()=>{
        const report=await request<Report>('/api/prescriptions/compare',{prior:prior.id,current:current.id,oldVersion:prior.version,newVersion:current.version,
          pairs:Object.entries(pairs).filter(([,v])=>v!=='').map(([i,j])=>[Number(i),Number(j)])});
        reload();setReportId(report.id);setMessage('Comparison saved.');
      })}>Compare saved details</button>
     </>}
   </div>}
   <h2 className="text-xl font-bold">Comparison history</h2>
   {history&&!history.reports.length&&!history.cases.length&&<p>No saved comparisons yet.</p>}
   {history?.reports.map(report=><ReportView key={report.id} report={report} expanded={report.id===reportId}/>)}
   {history?.cases.map(item=><button className={button} key={item.id} onClick={()=>openCase(item)}>{item.oldDocumentTitle} → {item.newDocumentTitle} · {item.createdAt}</button>)}
 </fieldset>
}
