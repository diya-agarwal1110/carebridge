import {useState} from 'react';
import {ChartForm} from './CareForms';
import {request,type User} from '../utils/api';
import type {CareBridgeState,ActiveMedication,AppointmentItem} from '../types/carebridge';

export function PatientProfile({user,age}:{user:User;age:number}){
  const [error,setError]=useState('');
  return <form className="clinical-form" onSubmit={async e=>{
    e.preventDefault();
    try{
      await request('/api/profile',Object.fromEntries(new FormData(e.currentTarget)));
      location.reload();
    }catch(e){setError(e instanceof Error?e.message:'Could not update profile.')}
  }}>
    <label>Full name<input name="fullName" defaultValue={user.fullName} required maxLength={120}/></label>
    <label>Email<input type="email" name="email" defaultValue={user.email} required/></label>
    <label>Age<input type="number" name="age" min="0" max="130" defaultValue={age||''}/></label>
    <label>Phone number<input name="phone" defaultValue={user.phone} required type="tel"/></label>
    <label>Current password (only for email changes)<input name="password" type="password" autoComplete="current-password"/></label>
    <button className="dash-action">Update profile</button>
    {error&&<p role="alert">{error}</p>}
  </form>
}

export function AddPatient(){
  const [link,setLink]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  return <section className="dash-panel [overflow-wrap:anywhere]">
    <h2>Register a patient</h2>
    <p>For an existing account, ask the patient to grant doctor access in Family Care Circle. New patients confirm their details and authorize access using a private registration link.</p>
    <form className="clinical-form" onSubmit={async e=>{
      e.preventDefault();
      const form=e.currentTarget;
      setBusy(true);setError('');setLink('');
      try{
        const {code}=await request<{code:string}>('/api/patients',Object.fromEntries(new FormData(form)));
        setLink(location.origin+'/#/patient/register/'+code);form.reset();
      }catch(e){setError(e instanceof Error?e.message:'Could not create registration.')}
      finally{setBusy(false)}
    }}>
      <label>Patient name<input name="fullName" required maxLength={120}/></label>
      <label>Patient email<input type="email" name="email" required/></label>
      <label>Phone number<input name="phone" type="tel" required/></label>
      <button disabled={busy} className="dash-action">Create registration link</button>
    </form>
    {error&&<p role="alert">{error}</p>}
    {link&&<div role="status"><p>Give this one-time link privately to the patient. It expires in 24 hours. Refresh after the patient confirms.</p>
      <input aria-label="Patient registration link" readOnly className="w-full p-2 border rounded-lg" onFocus={e=>e.target.select()} value={link}/>
      <button className="dash-action" onClick={()=>setLink('')}>Hide link</button></div>}
  </section>
}

type Props={user:User;state:CareBridgeState;patientId:string;onSave:(state:CareBridgeState)=>void};
export function PatientCare({user,state,patientId,onSave}:Props){
  const visit=(a?:AppointmentItem)=><ChartForm url="/api/appointments" patientId={patientId} onSave={onSave} label={a?'Update appointment':'Schedule appointment'} reset={!a}>
    <input type="hidden" name="id" value={a?.id??''}/>
    <label>Location<input name="hospital" defaultValue={a?.hospital||user.hospital?.location||user.hospital?.name} required maxLength={160}/></label>
    <label>Specialty<input name="specialty" defaultValue={a?.specialty} maxLength={160}/></label>
    <label>Visit time<input name="dateTime" required type="datetime-local" defaultValue={a?.dateTime}/></label>
  </ChartForm>;
  return <div className="dash-grid">
    <section className="dash-panel">
      <h2>Clinical history · {state.patient.name}</h2>
      <ChartForm url="/api/clinical/history" patientId={patientId} onSave={onSave} label="Save clinical entry">
        <label>Medical history<textarea name="history" maxLength={4000} rows={4}/></label>
        <label>Diagnosis<input name="diagnosis" maxLength={500}/></label>
      </ChartForm>
      <a className="dash-action" href="#/doctor/dashboard/medicationReview">Manage prescriptions</a>
    </section>
    <section className="dash-panel">
      <h2>Appointments</h2>
      {visit()}
      {state.appointments.map(a=><details key={a.id+a.dateTime}>
        <summary>{a.dateTime.replace('T',' ')} · {a.doctorName}</summary>
        <p>{a.hospital} · {a.specialty}</p>
        {a.doctorId===user.id&&<>
          {visit(a)}
          <details><summary>Cancel appointment</summary>
            <ChartForm url="/api/appointments" patientId={patientId} onSave={onSave} label="Confirm cancellation">
              <input type="hidden" name="id" value={a.id}/><input type="hidden" name="action" value="cancel"/>
            </ChartForm>
          </details>
        </>}
      </details>)}
    </section>
  </div>
}

export function PrescriptionEditor({state,patientId,onSave}:Props){
  const form=(m?:ActiveMedication)=><ChartForm url="/api/clinical/prescriptions" patientId={patientId} onSave={onSave} label={m?'Update prescription':'Save prescription'} reset={!m}>
    <input type="hidden" name="action" value="save"/>
    <input type="hidden" name="version" value={state.currentVersion}/>
    <input type="hidden" name="id" value={m?.id??''}/>
    <label>Medicine name<input name="name" defaultValue={m?.name} maxLength={160} required/></label>
    <label>Strength and dose<input name="strength" defaultValue={m?.strength} maxLength={160} required/></label>
    <label>Frequency<input name="frequency" defaultValue={m?.frequency} maxLength={160} required/></label>
    <label>Schedule time<input name="scheduledTime" defaultValue={m?.scheduledTime} maxLength={160} required/></label>
    <label>Duration and instructions<textarea name="instructions" defaultValue={m?.instructions} maxLength={1000} required/></label>
  </ChartForm>;
  return <section className="dash-panel">
    <h2>Prescriptions · {state.patient.name}</h2>
    <p>Saving a prescription updates the patient’s active medication schedule and records a signed history entry.</p>
    <details><summary>New prescription</summary>{form()}</details>
    {state.activeSchedule.map(m=><details key={m.id+state.currentVersion}>
      <summary>Edit {m.name} · {m.scheduledTime}</summary>
      {form(m)}
      <details><summary>Stop prescription</summary>
        <ChartForm url="/api/clinical/prescriptions" patientId={patientId} onSave={onSave} label="Confirm stop">
          <input type="hidden" name="id" value={m.id}/>
          <input type="hidden" name="version" value={state.currentVersion}/>
          <input type="hidden" name="action" value="stop"/>
        </ChartForm>
      </details>
    </details>)}
  </section>
}
