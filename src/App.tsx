import {Monitor,ReviewCare,Incoming} from './components/Monitor';
import {AddPatient,PatientProfile,PatientCare,PrescriptionEditor} from './components/ClinicalManagement';
import {EmergencyForm,Interactions,PlanningForms} from './components/CareForms';
import {academic,setAcademic,api,bindAccount,request,selectedPatient,type User} from './utils/api';
import {Connections} from './components/Connections';
import {LocalRecords} from './components/LocalRecords';
import {useEffect,useState} from 'react';
import {Loader2} from 'lucide-react';
import {Access} from './components/Access';
import {currentPage,DashboardShell,Empty,href,Shortcuts,slug,type Page} from './components/DashboardShell';
import {DashboardDetails,VisitPlanner,type SharedCare} from './components/DashboardDetails';
import {OverviewDashboard} from './components/OverviewDashboard';
import {ReconciliationStudio} from './components/ReconciliationStudio';
import {ClinicianReviewQueue} from './components/ClinicianReviewQueue';
import {ElderCareGuardian} from './components/ElderCareGuardian';
import {FamilyCareCircle} from './components/FamilyCareCircle';
import {MedicationPassportModal} from './components/MedicationPassportModal';
import type {CareBridgeState,UserRole} from './types/carebridge';

export default function App() {
  const [hash,setHash]=useState(location.hash);
  const [user,setUser]=useState<User|null>();
  const [syncing,setSyncing]=useState(false);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    const update=()=>setHash(location.hash);
    const storage=(e:StorageEvent)=>{if(e.key==='carebridge.logout') location.reload();};
    const restore=(e:PageTransitionEvent)=>{if(e.persisted) location.reload();};
    window.addEventListener('hashchange',update);
    window.addEventListener('storage',storage);
    window.addEventListener('pageshow',restore);
    let active=true;
    let generation=0;
    const check=async()=>{
      const current=++generation;
      try{
        const {user:next,prototype}=await request<{user:User|null;prototype:boolean}>('/api/auth/session');
        if (!active||current!==generation) return;
        setSyncing(false);
        setAcademic(prototype);bindAccount(next?.id??'');
        setUser(next);
      }catch{if(active&&current===generation)setFailed(true);}
    };
    const refresh=()=>{setSyncing(true);void check();};
    window.addEventListener('reload-profile',check);
    window.addEventListener('refresh-connections',refresh);
    void check();
    const timer=window.setInterval(check,60000);
    return ()=>{
      active=false;clearInterval(timer);
      window.removeEventListener('reload-profile',check);
      window.removeEventListener('refresh-connections',refresh);
      window.removeEventListener('hashchange',update);
      window.removeEventListener('storage',storage);
      window.removeEventListener('pageshow',restore);
    };
  },[]);
  useEffect(()=>{
    if(!user)return;
    const stream=new EventSource('/api/connections/events');
    const refresh=()=>window.dispatchEvent(new Event('refresh-connections'));
    stream.onmessage=user.role==='caregiver'?refresh:()=>window.dispatchEvent(new Event('chart-refresh'));
    if(user.role==='caregiver')stream.onopen=refresh;
    window.addEventListener('online',refresh);
    return ()=>{stream.close();window.removeEventListener('online',refresh);};
  },[user?.id,user?.role]);
  useEffect(()=>{
    if(user===undefined)return;
    const [,portal,mode]=hash.split('/');
    if(user && (portal!==slug(user.role)||mode!=='dashboard')) location.replace(href(user.role,'overview'));
    if(!user && mode==='dashboard') location.replace('#/'+portal+'/login');
  },[hash,user]);
  if(failed) return <button className="dash-action" onClick={()=>location.reload()}>Unable to check your session. Retry</button>;
  if(syncing||user===undefined) return <p role="status" className="p-8">Checking your session…</p>;
  if(!user) return <Access/>;
  const patient=selectedPatient(user);
  return <Workspace key={user.id+patient?.id} user={user} page={currentPage(user.role,hash)}/>;
}

function usePreference(key:string) {
  const [enabled,setEnabled]=useState(()=>localStorage.getItem(key)==='true');
  const toggle=()=>{
    setEnabled(!enabled);
    localStorage.setItem(key,String(!enabled));
  };
  return [enabled,toggle] as const;
}

function Workspace({user,page}:{user:User;page:Page}) {
  const [hospital,setHospital]=useState(user.hospital);
  const [feedback,setFeedback]=useState('');
  const role=user.role;
  const patient=selectedPatient(user);
  const [shared,setShared]=useState<SharedCare>();
  const [state,setState]=useState<CareBridgeState|null>(null);
  const [retry,setRetry]=useState(0);
  const [error,setError]=useState(false);
  const [focusCase,setFocusCase]=useState<string>();
  const [passport,setPassport]=useState(false);
  const [large,toggleLarge]=usePreference('carebridge.large');
  const [contrast,toggleContrast]=usePreference('carebridge.contrast');
  const [draft,setDraft]=useState('');
  const [checklist,setChecklist]=useState<string[]>([]);
  const needsState=role==='patient'||!!patient;
  const go=(id:Page)=>{location.hash=href(role,id);};
  useEffect(()=>{setPassport(false);},[page]);
  useEffect(()=>{
    const reload=()=>setRetry(n=>n+1);
    window.addEventListener('chart-refresh',reload);
    return ()=>window.removeEventListener('chart-refresh',reload);
  },[]);
  useEffect(()=>{
    if (!needsState) return;
    const controller=new AbortController();
    api(role==='caregiver'?'/api/shared':'/api/state',{
      signal:controller.signal,headers: patient?{'x-patient-id':patient.id}:{}
    })
      .then(async response=>{
        if (!response.ok) throw Error();
        const data=await response.json();
        if(controller.signal.aborted)return;
        if(role==='caregiver')setShared(data);
        else if(data.state?.patient)setState(data.state);
        else throw Error();
        setError(false);
      }).catch(()=>{if (!controller.signal.aborted) setError(true);});
    return ()=>controller.abort();
  },[needsState,retry,role,patient?.id,page]);

  function content() {
    if (page==='profile') return <section className="dash-panel">
      <h2>{user.fullName}</h2><p>{user.email}</p>
      {role==='patient'&&state&&<PatientProfile user={user} age={state.patient.age}/>}
      <p>These settings apply to this browser.</p>
      <label><input type="checkbox" checked={large} onChange={toggleLarge}/> Larger text</label>
      <label><input type="checkbox" checked={contrast} onChange={toggleContrast}/> High contrast</label>
    </section>;
    if (error) return <div role="alert" className="dash-panel">We couldn’t load your care information.
      <button className="dash-action" onClick={()=>{setError(false);setRetry(n=>n+1);}}>Try again</button></div>;
    if(role==='caregiver'&&(!needsState||shared))return <Monitor key={page} user={user} page={page} shared={shared} refresh={()=>setRetry(n=>n+1)}/>;
    if (!needsState) return <Empty page={page}><p>No patients have granted you access yet.</p></Empty>;
    if (role==='caregiver' ? !shared : !state) return <div className="dash-panel flex gap-3" role="status">
      <Loader2 className="animate-spin"/> Loading care information…</div>;
    if (page==='overview' && role==='patient' && state?.versions.length) {
      return <OverviewDashboard state={state} onOpenPassport={()=>setPassport(true)}
        onNavigate={tab=>go(tab==='review'?'records':tab==='eldercare'?'medicines':tab)}/>;
    }
    if (page==='overview') return <>
      {state && role==='clinician' && <section className="dash-panel"><h2>{state.patient.name}</h2>
        <p>{state.reconciliationCases.filter(c=>c.status!=='clinically_confirmed').length} open reviews · {state.activeSchedule.length} active medicines</p>
        <a className="dash-action" href={href(role,'review')}>Open review queue</a></section>}
      <Shortcuts role={role}/>
    </>;
    if (page==='visit') return state && <><VisitPlanner state={state} checked={checklist} setChecked={setChecklist}/><PlanningForms key={page} state={state} onSave={setState} showUpdates={false}/></>;
    if (role==='caregiver') return <DashboardDetails page={page} shared={shared} role={role}/>;
    if (page==='labs'||page==='labReview') return <LocalRecords key={page} patientId={patient?.id} lab/>;
    if (page==='records'||page==='clinicalRecords') return <>
      <LocalRecords key={'vault-'+page} patientId={patient?.id} lab={false}/>
      {state && <DashboardDetails key={page} role={role} page={page} state={state}
        openCase={role==='clinician'?id=>{setFocusCase(id);go('verify');}:undefined}/>}
      {state && page==='records' && state.reconciliationCases.length>0 &&
        <ClinicianReviewQueue patientId={patient?.id} state={state} role={role} initialCaseId={focusCase} onReviewed={setState}/>}
    </>;
    if (!state) return <Empty page={page}/>;
    switch (page) {
      case 'interactions':
        return <Interactions state={state}/>;
      case 'assistant':
      case 'medicines':
        return <ElderCareGuardian state={state} assistantOnly={page==='assistant'} largeText={large}
          highContrast={contrast} onToggleLargeText={toggleLarge} onToggleHighContrast={toggleContrast} onDoseLogged={setState}/>;
      case 'circle':
      case 'invites':
        return <>
          <p className="break-all">Your patient ID · {user.id}</p>
          <Connections refresh={()=>setRetry(n=>n+1)}/>
          {page==='circle' && <PlanningForms key={page} state={state} onSave={setState} showUpdates/>}
          <FamilyCareCircle state={state} permissionsOnly={page==='invites'} onStateUpdated={setState} onOpenPassport={()=>setPassport(true)}/>
        </>;
      case 'emergency':
        return <section className="dash-panel"><h2>{state.patient.name}</h2>
          <EmergencyForm state={state} onSave={setState}/>
          <button className="dash-action" onClick={()=>setPassport(true)}>View and print emergency card</button></section>;
      case 'reconcile':
        return <ReconciliationStudio latestCase={state.reconciliationCases[0]}
          onReconciled={(next,c)=>{setState(next);setFocusCase(c.id);}}
          onGoToReview={id=>{setFocusCase(id);go('records');}}/>;
      case 'review':
      case 'verify':
        if (!state.reconciliationCases.length) return <Empty page={page}/>;
        return <ClinicianReviewQueue patientId={patient?.id} key={page} state={state} role={role}
          prioritizeOpen={page==='review'} initialCaseId={page==='review'?undefined:focusCase} onReviewed={setState}/>;
      default:
        return <DashboardDetails key={page} role={role} page={page} state={state} draft={draft} setDraft={setDraft} patientId={patient?.id} onSave={setState}/>;
    }
  }
  return <DashboardShell role={role} page={page} user={user} large={large} contrast={contrast}>
    {role==='clinician'&&(page==='overview'||page==='profile')&&hospital&&<section className="dash-panel">
      <h2>Hospital workspace</h2>
      <p>{academic?'Manage your hospital details':'Doctor verification · Approved'}</p>
      <form className="clinical-form" onSubmit={async e=>{
        e.preventDefault();
        const fields=Object.fromEntries(new FormData(e.currentTarget));
        try{
          setHospital(await request<NonNullable<User['hospital']>>('/api/hospital',{...fields,id:hospital.id}));
          setFeedback('Hospital details saved.');
        }catch(error){setFeedback(error instanceof Error?error.message:'Could not save hospital.')}
      }}>
        <label>Hospital name<input name="name" required maxLength={120} defaultValue={hospital.name}/></label>
        <label>Location<input name="location" maxLength={200} defaultValue={hospital.location}/></label>
        <button className="dash-action">Save hospital</button>
        <p role="status">{feedback}</p>
      </form>
    </section>}
    {role==='clinician'&&page==='patients'&&<AddPatient/>}
    {role==='patient'&&page==='overview'&&<Incoming/>}
    {state&&role!=='caregiver'&&(page==='overview'||page==='circle'||page==='patients'||page==='history')&&<ReviewCare state={state} user={user} refresh={()=>setRetry(n=>n+1)} showHealth={page!=='overview'}/>}
    {content()}
    {role==='clinician'&&state&&patient&&page==='patients'&&<PatientCare user={user} patientId={patient.id} state={state} onSave={setState}/>}
    {role==='clinician'&&state&&patient&&page==='medicationReview'&&<PrescriptionEditor user={user} patientId={patient.id} state={state} onSave={setState}/>}
    {role==='patient'&&state&&page==='records'&&!!state.visitNotes?.length&&<section className="dash-panel"><h2>Treatment history</h2>{state.visitNotes.map(n=><article key={n.id}><b>{n.author} · {new Date(n.createdAt).toLocaleString()}</b><p className="whitespace-pre-wrap">{n.text}</p></article>)}</section>}
    {passport && state && <MedicationPassportModal state={state} onClose={()=>setPassport(false)}/>}
  </DashboardShell>;
}
