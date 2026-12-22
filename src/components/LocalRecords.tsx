import {useEffect,useState,type FormEvent} from 'react';
import {FileUp,Trash2} from 'lucide-react';

import {api,request} from '../utils/api';
import {categories,type MedicalDocument,type Measurement} from '../types/records';

function DocumentView({file,lab}:{file:File;lab:boolean}) {
  const [url,setUrl]=useState('');
  const [text,setText]=useState<string>();
  const [error,setError]=useState(false);
  useEffect(()=>{
    let active=true;
    const src=URL.createObjectURL(file);
    setUrl(src);
    if (file.type.startsWith('text/')) {
      file.text().then(value=>{if (active) setText(value);}).catch(()=>{if (active) setError(true);});
    }
    return ()=>{active=false;URL.revokeObjectURL(src);};
  },[file]);
  if (error) return <p role="alert">Unable to read this file. Try another copy.</p>;
  if (!url || (file.type.startsWith('text/') && text===undefined)) return <p role="status">Opening file…</p>;
  if (file.type==='application/pdf') return <>
    <object data={url} type="application/pdf" aria-label={file.name} className="w-full h-96">
      <p>Inline PDF viewing is unavailable in this browser.</p>
    </object>
    <a className="dash-action" href={url} target="_blank" rel="noopener noreferrer">Open PDF in new tab</a>
  </>;
  if (file.type.startsWith('image/')) return <img src={url} alt={file.name} onError={()=>setError(true)} className="max-h-96 object-contain"/>;
  const flags=lab ? text?.split(/\r?\n/).filter(line=>/\b(?:high|low|abnormal|critical)\b/i.test(line)) : [];
  return <>
    {lab && <div className="my-4">
      <b>Report keyword search</b>
      <p>Lines containing “high”, “low”, “abnormal” or “critical”. This search does not interpret results or determine whether they are normal.</p>
      <p>{flags?.length ? flags.join('\n') : 'No matching words.'}</p>
    </div>}
    <h3 className="font-semibold">Original document</h3>
    <p className="max-h-96 overflow-auto">{text||'This file is empty.'}</p>
  </>;
}

export async function readDocument(id:string,patientId?:string) {
  const response=await api('/api/documents/'+id,{headers:patientId?{'x-patient-id':patientId}:{}});
  if(!response.ok)throw Error('This document is not available. Check access and try again.');
  const blob=await response.blob();
  return blob;
}

export function useDocuments(patientId?:string) {
  const [items,setItems]=useState<MedicalDocument[]>([]);
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(true);
  const [revision,reload]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);setError('');
    api('/api/documents',{headers:patientId?{'x-patient-id':patientId}:{},signal:controller.signal})
      .then(async r=>{
        if(!r.ok)throw Error();
        const list=await r.json();
        if(!controller.signal.aborted)setItems(list);
      }).catch(()=>{if(!controller.signal.aborted){setItems([]);setError('Unable to load the medical records.');}})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[patientId,revision]);
  return {items,error,loading,reload:()=>reload(n=>n+1)};
}

function ReportViewer({item,patientId}:{item:MedicalDocument;patientId?:string}){
  const [file,setFile]=useState<File>();
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    let active=true;
    readDocument(item.id,patientId)
      .then(blob=>{if(active)setFile(new File([blob],item.name,{type:item.mime}));})
      .catch(()=>{if(active)setFailed(true);});
    return ()=>{active=false;};
  },[item.id,patientId,item.name,item.mime]);
  if(failed)return <p role="alert">Unable to open this document.</p>;
  return file?<DocumentView file={file} lab={item.category==='Lab report'}/>:<p role="status">Opening file…</p>;
}

function ExtractionPreview({id,reload}:{id:string;reload:()=>void}) {
  const [rows,setRows]=useState<(Measurement & {source:string})[]>([]);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  async function extract(){
    setBusy(true);setRows([]);setNotice('');
    try{setRows(await request('/api/documents/'+id+'/extract',{}));}
    catch(e){setNotice(e instanceof Error?e.message:'Extraction unavailable.');}
    finally{setBusy(false);}
  }
  async function confirmValue(index:number){
    setBusy(true);setNotice('');
    try{
      await request('/api/documents/'+id+'/results',rows[index]);
      setRows(current=>current.filter((_,i)=>i!==index));reload();setNotice('Confirmed result saved.');
    }catch(e){setNotice(e instanceof Error?e.message:'Could not save result.');}
    finally{setBusy(false);}
  }
  return <section className="my-4 p-4 rounded-xl bg-blue-50">
    <p>Optional AI extraction sends this report to Gemini. Check each number, unit and limit against the original. Only confirm matching values. Confirming replaces a saved result for the same test and unit in this report.</p>
    <button type="button" className="dash-action" disabled={busy} onClick={extract}>Preview results with Gemini</button>
    <p role="status">{busy?'Working…':notice}</p>
    {rows.map((row,index)=><article key={index}>
      <b>{row.test} · {row.value} {row.unit}</b>
      <p>Limits · {row.low??'—'} to {row.high??'—'}</p>
      <p>Extracted text · {row.source}</p>
      <button type="button" className="dash-action" disabled={busy} onClick={()=>confirmValue(index)}>Confirm and save this result</button>
    </article>)}
  </section>;
}

function LabTrends({reports}:{reports:MedicalDocument[]}) {
  const results=reports.flatMap(doc=>doc.results.map(r=>({...r,date:doc.date,source:doc.name})));
  if(!results.length)return <p>No numeric results recorded. Open a report to add values.</p>;
  return <div className="overflow-x-auto">
    <h2>Lab results over time</h2>
    <p>Change compares the same test and unit with the previous report date. Limits come from the uploaded or entered values. Confirm findings with your doctor.</p>
    <table className="w-full text-left text-sm mt-3">
      <thead><tr>{['Date / report','Test','Result','Reference range','Change'].map(h=><th className="p-2" key={h}>{h}</th>)}</tr></thead>
      <tbody>{results.map((r,i)=>{
        const previous=results.find(v=>v.date<r.date && v.unit===r.unit && v.test.toLowerCase()===r.test.toLowerCase());
        const delta=previous?Number((r.value-previous.value).toPrecision(6)):null;
        const flag=r.low!==null&&r.value<r.low?'Below limit':r.high!==null&&r.value>r.high?'Above limit':'';
        return <tr className="border-t" key={i}><td className="p-2">{r.date}<br/>{r.source}</td><td className="p-2">{r.test}</td>
          <td className="p-2">{r.value} {r.unit}<br/><b className="text-amber-800">{flag}</b></td>
          <td className="p-2">{r.low??'—'} to {r.high??'—'}</td>
          <td className="p-2">{delta===null?'—':(delta>0?'+':'')+delta}</td></tr>;
      })}</tbody>
    </table>
  </div>;
}

export function LocalRecords({patientId,lab}:{patientId?:string;lab:boolean}) {
  const {items,loading,reload,error}=useDocuments(patientId);
  const [query,setQuery]=useState('');
  const [selected,select]=useState('');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [failure,setFailure]=useState('');
  const [category,setCategory]=useState('');
  const files=items.filter(r=>!lab||r.category==='Lab report');
  const visible=files.filter(r=>(!category||r.category===category)&&r.name.toLowerCase().includes(query.trim().toLowerCase()));
  async function change(work:()=>Promise<void>) {
    setFailure('');setBusy(true);setMessage('');
    try{await work();reload();}catch(e){setFailure(e instanceof Error?e.message:'Unable to save.');}
    finally{setBusy(false);}
  }
  async function save(path:string,payload?:unknown){
    const response=await api('/api/documents'+path,payload?{method:'POST',headers:{'Content-Type':'application/json',...(patientId?{'x-patient-id':patientId}:{})},body:JSON.stringify(payload)}:{method:'DELETE'});
    if(!response.ok)throw Error((await response.json()).error||'Unable to save the document.');
    return response.status===204?null:await response.json();
  }
  function upload(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=event.currentTarget;
    const data=new FormData(form);
    const file=data.get('file') as File;
    void change(async()=>{
      if(!file.size||file.size>10*1024*1024)throw Error('Choose a nonempty file up to 10 MB.');
      const base64=await new Promise<string>((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(String(reader.result).split(',')[1]);
        reader.onerror=()=>reject(Error('Could not read file.'));
        reader.readAsDataURL(file);
      });
      const result=await save('',{name:file.name,mime:/\.csv$/i.test(file.name)?'text/csv':file.type,category:lab?'Lab report':data.get('category'),date:data.get('date'),base64});
      form.reset();setCategory('');setQuery('');select(result.id);setMessage('Saved '+file.name+(patientId?' to the patient vault.':' to your vault.'));
    });
  }
  return <section className="dash-panel clinical-form">
    <h2>{lab?'Lab reports':'Medical documents'}</h2>
    {<form onSubmit={upload} className="no-print mb-5">
      <p>Upload PDF, JPG, PNG, TXT or CSV up to 10 MB. Assigned doctors can read these documents.</p>
      <label>Document<input type="file" required name="file" accept=".pdf,.jpg,.jpeg,.png,.txt,.csv"/></label>
      {!lab && <label>Category<select name="category">{categories.map(c=><option key={c}>{c}</option>)}</select></label>}
      <label>Document date<input type="date" required name="date"/></label>
      <button className="dash-action" disabled={busy}><FileUp size={18}/>Upload to vault</button>
    </form>}
    {lab && <>
      <p>CSV columns for automatic import · <code>test,value,unit,low,high</code>. Use one numeric test per row without quotes. For images and PDFs, enter results from the original below.</p>
      <LabTrends reports={files}/>
    </>}
    {(failure||error)&& <p role="alert">{failure||error}</p>}
    {error && <button className="dash-action" onClick={reload}>Retry</button>}
    <p role="status">{busy?'Saving…':loading?'Loading documents…':message}</p>
    {!lab && <label>Filter by category<select value={category} onChange={e=>setCategory(e.target.value)}>
      <option value="">All categories</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>}
    <input type="search" aria-label="Search filenames" placeholder="Search filenames" value={query} onChange={e=>setQuery(e.target.value)}/>
    {!loading&&!error&&!visible.length && <p>No matching documents.</p>}
    {visible.map(r=><article key={r.id}>
      <div className="flex items-center justify-between gap-4">
        <button className="text-left text-blue-800 font-semibold" aria-expanded={selected===r.id} onClick={()=>select(selected===r.id?'':r.id)}>{r.name} · {r.date} · {r.category}</button>
        {!patientId && <button disabled={busy} aria-label={'Remove '+r.name} className="p-2" onClick={()=>{
          if(confirm('Delete '+r.name+' and any attached lab measurements?'))void change(async()=>{await save('/'+r.id);select('');setMessage('Document removed.');});
        }}><Trash2 size={18}/></button>}
      </div>
      {selected===r.id && <>
        <ReportViewer item={r} patientId={patientId}/>
        {lab && !patientId && <ExtractionPreview id={r.id} reload={reload}/>}
        {lab && !patientId && <form onSubmit={event=>{
          event.preventDefault();const form=event.currentTarget;
          void change(async()=>{await save('/'+r.id+'/results',Object.fromEntries(new FormData(form)));form.reset();setMessage('Result saved.');});
        }}>
          <p>Use the test name, units and limits on this report. Saving the same test and unit replaces its value on this report.</p>
          <label>Test<input name="test" required/></label>
          <label>Result<input name="value" type="number" step="any" required/></label>
          <label>Unit<input name="unit" required/></label>
          <label>Lower limit<input name="low" type="number" step="any"/></label>
          <label>Upper limit<input name="high" type="number" step="any"/></label>
          <button className="dash-action" disabled={busy}>Save result</button>
        </form>}
      </>}
    </article>)}
  </section>;
}
