import {api,request} from '../utils/api';
import { useEffect, useState, type FormEvent } from 'react';
import {
  CalendarCheck,
  CheckSquare,
  FileClock,
  Plus,
  Printer,
  Shield,
  Square,
  Users,
} from 'lucide-react';
import type {
  CareBridgeState,
  CareCirclePermissions,
} from '../types/carebridge';

interface FamilyCareCircleProps {
  permissionsOnly?: boolean;
  state: CareBridgeState;
  onStateUpdated: (newState: CareBridgeState) => void;
  onOpenPassport: () => void;
}

export function FamilyCareCircle({
  state,
  onStateUpdated,
  onOpenPassport,
  permissionsOnly = false,
}: FamilyCareCircleProps) {
  const [newTaskTitle, setNewTaskTitle] = useState('');
  type Assignee={id:string;fullName:string;email:string;role:string;approved:number};
  const [assignees,setAssignees]=useState<Assignee[]>([]);
  const [assignmentError,setAssignmentError]=useState(false);
  const [newTaskAssignee,setNewTaskAssignee]=useState('');
  useEffect(()=>{
    if(permissionsOnly)return;
    let active=true;
    request<{members:Assignee[]}>('/api/access').then(data=>{
      if(!active)return;
      setAssignees(data.members.filter(m=>m.approved));setAssignmentError(false);
    }).catch(()=>{if(active)setAssignmentError(true)});
    return ()=>{active=false};
  },[permissionsOnly,state.careCircle]);
  const [newTaskDue, setNewTaskDue] = useState(() => new Date().toLocaleDateString('sv-SE'));
  const [newTaskCategory, setNewTaskCategory] = useState<
    'Prescription' | 'Appointment' | 'Lab Test' | 'Refill'
  >('Refill');
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<{section:string; message:string}>();

  async function save(section:string, url:string, body?:object, method='POST') {
    if (saving) return false;
    setSaving(true);
    setProblem(undefined);
    try {
      const response=await api(url,{
        method,
        headers:body ? {'Content-Type':'application/json'} : undefined,
        body:JSON.stringify(body)
      });
      const data=await response.json();
      if (!response.ok || !data.state) {
        setProblem({section,message:data.error || 'The update was not saved. Please try again.'});
        return false;
      }
      onStateUpdated(data.state);
      return true;
    } catch {
      setProblem({section,message:'Could not confirm the update. Check your connection and refresh before retrying.'});
      return false;
    } finally {
      setSaving(false);
    }
  }

  const errorFor=(section:string)=>problem?.section===section &&
    <p role="alert" className="p-3 rounded-xl bg-amber-50 text-sm text-amber-900">{problem.message}</p>;

  const handlePermissionToggle=(memberId:string,current:CareCirclePermissions,key:keyof CareCirclePermissions)=>
    save('permissions','/api/consent',{memberId,permissions:{[key]:!current[key]}});

  const handleAddTask = async (e: FormEvent) => {
    e.preventDefault();
    if(!newTaskTitle.trim()){
      setProblem({section:'tasks',message:'Enter a task title.'});
      return;
    }
    if (await save('tasks','/api/tasks',{
      title:newTaskTitle, assigneeId:newTaskAssignee, dueDate:newTaskDue, category:newTaskCategory,
    })) {setNewTaskTitle('');setNewTaskAssignee('');}
  };

  return (
    <div className="space-y-8 [overflow-wrap:anywhere]">
      {!permissionsOnly && <section className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Family Care Circle, Consent &amp; Appointments
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Share tasks and keep track of appointments.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenPassport}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-700 rounded-xl hover:bg-emerald-800 transition-colors sm:whitespace-nowrap shrink-0 min-h-[44px]"
        >
          <Printer className="w-4 h-4" />
          Open Printable Passport &amp; Emergency Card
        </button>
      </section>}

      {/* Consent Management Table */}
      <section className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Users className="w-5 h-5 text-emerald-700" />
          <h2 className="text-lg font-semibold text-slate-900">
            Care Circle Consent &amp; Access Permissions
          </h2>
        </div>
        <p>Choose what each caregiver can see and do. Turn on the related viewing permission before allowing changes.</p>
        {errorFor('permissions')}
        {!state.careCircle.length&&<p>Your approved caregivers will appear here.</p>}
        {state.careCircle.map(member=><section key={member.id} className="border-t border-slate-200 pt-4">
          <h3 className="font-bold">{member.name} · {member.phone}</h3>
          <div className="grid gap-2 mt-3 lg:grid-cols-2">
            {([
              ['viewSchedule','Medicines and personal reminders'],
              ['receiveEscalations','Missed-dose alerts','viewSchedule'],
              ['approveAppointments','View appointments'],
              ['exportPassport','Schedule history','viewSchedule'],
              ['logDoses','Record taken and missed doses','viewSchedule'],
              ['requestVisits','Request visits and changes with doctors','approveAppointments'],
              ['prescriptions','Prescriptions and doctor details'],
              ['health','View health observations'],
              ['recordHealth','Record observations','health'],
              ['emergency','Emergency contacts, allergies and conditions']
            ] as const).map(([key,title,parent])=>{
              const enabled=!!member.permissions[key];
              const blocked=parent&&!member.permissions[parent];
              return <div key={key} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 text-sm">
                <span id={member.id+key}>{title}{blocked&&enabled?' (paused)':''}</span>
                <button type="button" aria-describedby={member.id+key} aria-pressed={enabled} data-permission={key}
                  className={'px-3 py-2 border rounded-xl font-semibold disabled:opacity-60 '+(enabled?'bg-teal-50 text-teal-800 border-teal-300':'border-slate-300 bg-white')}
                  disabled={saving||!!blocked&&!enabled} onClick={()=>handlePermissionToggle(member.id,member.permissions,key)}>
                  {enabled?'Allowed':'Restricted'}
                </button>
              </div>
            })}
          </div>
        </section>)}
      </section>

      {!permissionsOnly && <>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-3 sm:p-6 space-y-5">
          <h2 className="text-lg font-semibold text-slate-900">
            Shared Care Tasks
          </h2>

          <p className="text-sm">Choose a caregiver to share this task with them in Care Updates. Choose Myself to keep it off caregiver dashboards.</p>
          {assignmentError&&<p role="alert">Unable to load connected accounts. Refresh to retry.</p>}
          <form onSubmit={handleAddTask} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              maxLength={140}
              required
              aria-label="Task title"
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder="Add shared task (e.g. Pick up refill strip)..."
              className="min-w-0 sm:col-span-12 rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            />
            <select
              value={newTaskAssignee}
              onChange={(e) => setNewTaskAssignee(e.target.value)}
              aria-label="Task assignee"
              className="min-w-0 sm:col-span-6 rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
            >
              <option value="">Myself · {state.patient.name}</option>
              {assignees.map(m=><option key={m.id} value={m.id}>{m.fullName} · {m.role==='clinician'?'Doctor':'Caregiver'} · {m.email}</option>)}
            </select>
            <select
              value={newTaskCategory}
              onChange={(e) =>
                setNewTaskCategory(
                  e.target.value as 'Prescription' | 'Appointment' | 'Lab Test' | 'Refill'
                )
              }
              aria-label="Task category"
              className="min-w-0 sm:col-span-6 rounded-xl border border-slate-200 px-2.5 py-2 text-sm bg-white"
            >
              <option value="Refill">Refill</option>
              <option value="Lab Test">Lab Test</option>
              <option value="Appointment">Appointment</option>
              <option value="Prescription">Prescription</option>
            </select>
            <label className="sm:col-span-8 flex flex-wrap gap-2 items-center text-sm">
              Due date
              <input type="date" className="rounded-xl border border-slate-200 p-2" required
                value={newTaskDue} onChange={e=>setNewTaskDue(e.target.value)}/>
            </label>
            <button
              disabled={saving}
              type="submit"
              className="sm:col-span-4 inline-flex items-center justify-center gap-1 px-3 py-2 text-sm font-semibold text-white bg-emerald-700 rounded-xl hover:bg-emerald-800 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add
            </button>
          </form>

          <div className="divide-y divide-slate-100">
            {errorFor('tasks')}
            {!state.tasks.length && <p>No tasks yet.</p>}
            {state.tasks.map((task) => (
              <div
                key={task.id}
                className="py-3.5 flex flex-wrap items-start justify-between gap-3"
              >
                <button
                  type="button"
                  disabled={saving}
                  aria-pressed={task.completed}
                  onClick={() => save('tasks','/api/tasks/'+task.id,undefined,'PATCH')}
                  className="flex items-start gap-3 text-left group min-h-[40px]"
                >
                  {task.completed ? (
                    <CheckSquare className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                  ) : (
                    <Square className="w-5 h-5 text-slate-400 group-hover:text-slate-600 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div
                      className={`text-sm font-medium ${
                        task.completed ? 'line-through text-slate-400' : 'text-slate-900'
                      }`}
                    >
                      {task.title}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {task.category} · Assigned to {task.assignee} · Due{' '}
                      <span className="font-mono tabular-nums">{task.dueDate}</span>
                    </div>
                  </div>
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-3 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <CalendarCheck className="w-5 h-5 text-emerald-700" />
            <h2 className="text-lg font-semibold text-slate-900">
              Doctor Appointments
            </h2>
          </div>

          <div className="divide-y divide-slate-100">
            {errorFor('appointments')}
            {!state.appointments.length && <p>No appointments yet.</p>}
            {state.appointments.map((appt) => (
              <div key={appt.id} className="py-4 first:pt-0 last:pb-0 space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="font-semibold text-sm text-slate-900">
                      {appt.doctorName}
                    </div>
                    <div className="text-xs text-slate-600">
                      {appt.specialty} · {appt.hospital}
                    </div>
                    <div className="text-xs font-mono text-slate-500 mt-1 tabular-nums">
                      {appt.dateTime}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={saving}
                    aria-pressed={appt.acknowledged}
                    onClick={() => save('appointments','/api/appointments/'+appt.id+'/ack')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
                      appt.acknowledged
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
                    }`}
                  >
                    {appt.acknowledged ? 'Acknowledged' : 'Confirm Attendance'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Audit Logs */}
      <section className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <FileClock className="w-5 h-5 text-slate-700" />
            <h2 className="text-lg font-semibold text-slate-900">
              Care activity history
            </h2>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
            <Shield className="w-4 h-4 text-emerald-700" />
            RBAC &amp; Consent Logged
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-2.5 pr-4">Timestamp</th>
                <th className="py-2.5 pr-4">Updated by</th>
                <th className="py-2.5 pr-4">Event</th>
                <th className="py-2.5">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {state.auditLogs.slice(0, 12).map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/70">
                  <td className="py-3 pr-4 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                    {log.timestamp}
                  </td>
                  <td className="py-3 pr-4 text-slate-800 whitespace-nowrap">
                    {log.actor} ({log.actorRole})
                  </td>
                  <td className="py-3 pr-4 font-mono font-medium text-slate-900 whitespace-nowrap">
                    {log.action}
                  </td>
                  <td className="py-3 text-slate-600">{log.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      </>}
    </div>
  );
}
