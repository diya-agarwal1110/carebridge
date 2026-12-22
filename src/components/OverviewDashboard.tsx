import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CheckCircle2,
  Clock,
  FileCheck2,
  History,
  ShieldCheck,
  Printer,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { CareBridgeState } from '../types/carebridge';
import { computeReadinessScore } from '../utils/readiness';

interface OverviewDashboardProps {
  state: CareBridgeState;
  onNavigate: (tab: 'overview' | 'reconcile' | 'review' | 'eldercare' | 'circle') => void;
  onOpenPassport: () => void;
}

export function OverviewDashboard({
  state,
  onNavigate,
  onOpenPassport,
}: OverviewDashboardProps) {
  const [selectedVersion, setSelectedVersion] = useState<string>(state.currentVersion);
  const readiness = computeReadinessScore(state);

  const pendingCases = state.reconciliationCases.filter(
    (c) => c.status === 'pending' || c.status === 'clarification_requested'
  );
  const takenCount = state.activeSchedule.filter((m) => m.doseStatus === 'taken').length;
  const missedCount = state.activeSchedule.filter((m) => m.doseStatus === 'missed').length;

  const viewedVersion =
    state.versions.find((v) => v.version === selectedVersion) ||
    state.versions[state.versions.length - 1];

  return (
    <div className="space-y-8">
      {/* Primary Patient Care Header */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 lg:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="flex items-start gap-4">
            {state.patient.avatarUrl && <img
              src={state.patient.avatarUrl}
              alt={state.patient.name}
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-2xl object-cover border border-slate-200 shrink-0 bg-slate-100"
            />}
            <div className="space-y-1.5 min-w-0">
              <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-900">
                {state.patient.name} — Care Overview
              </h1>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-slate-600">
                {state.patient.age>0 && <span>{state.patient.age} years</span>}
                <span aria-hidden="true">·</span>
                <span>Blood Group {state.patient.bloodGroup}</span>
                <span aria-hidden="true">·</span>
                <span>Primary Physician: {state.patient.primaryPhysician || 'Not recorded'}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono font-medium text-emerald-700">
                  Active Schedule {state.currentVersion}
                </span>
              </div>
              <p className="text-sm text-slate-500 max-w-2xl">
                Conditions: {state.patient.conditions.join(', ')} · Known Allergies:{' '}
                {state.patient.allergies.join(', ')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenPassport}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
            >
              <Printer className="w-4 h-4 text-slate-600" />
              Medication Passport
            </button>
            <button
              type="button"
              onClick={() => onNavigate('reconcile')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-700 rounded-xl hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
            >
              Compare Prescriptions
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Pending Clinician Review Callout if any */}
        {pendingCases.length > 0 && (
          <div className="mt-6 pt-5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  {pendingCases.length} prescription reconciliation{' '}
                  {pendingCases.length === 1 ? 'case awaits' : 'cases await'} clinician verification
                </p>
                <p className="text-sm text-slate-600">
                  Active schedule remains locked at {state.currentVersion} until a clinician reviews detected changes.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('review')}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-xl hover:bg-amber-100 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
            >
              Open Review Queue
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </section>

      {/* 4-Column Operational KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="text-xs font-medium text-slate-500">Active Verified Medicines</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-3xl font-bold text-slate-900 font-mono tabular-nums">
              {state.activeSchedule.length}
            </span>
            <span className="text-xs font-mono text-emerald-700">
              Schedule {state.currentVersion}
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Confirmed by {state.versions[state.versions.length - 1]?.confirmedBy}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="text-xs font-medium text-slate-500">Today&apos;s Dose Tracking</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-3xl font-bold text-slate-900 font-mono tabular-nums">
              {takenCount}/{state.activeSchedule.length}
            </span>
            <span className="text-xs font-medium text-slate-600">
              {missedCount > 0 ? `${missedCount} missed alert` : 'On schedule'}
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Logged via ElderCare Guardian
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="text-xs font-medium text-slate-500">Clinician Review Queue</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-3xl font-bold text-slate-900 font-mono tabular-nums">
              {pendingCases.length}
            </span>
            <span className="text-xs font-medium text-slate-600">
              {pendingCases.length === 0 ? 'All verified' : 'Pending action'}
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            {state.reconciliationCases.length} total reconciliations archived
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="text-xs font-medium text-slate-500">
            Care Coordination Readiness
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-3xl font-bold text-emerald-700 font-mono tabular-nums">
              {readiness.total}
              <span className="text-base font-normal text-slate-400">/100</span>
            </span>
            <span className="text-xs text-slate-600">Operational</span>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Tasks, appointments &amp; caregiver setup — not a clinical risk score
          </p>
        </div>
      </section>

      {/* Main 2-Column Workspace Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Cols: Verified Schedule + Immutable Version History */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Active Care Schedule &amp; Version History
              </h2>
              <p className="text-sm text-slate-500">
                Prior prescriptions are preserved in immutable history — never overwritten.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-start">
              {state.versions.map((ver) => (
                <button
                  key={ver.version}
                  type="button"
                  onClick={() => setSelectedVersion(ver.version)}
                  className={`px-3 py-1.5 text-xs font-mono font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    selectedVersion === ver.version
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {ver.version}
                  {ver.version === state.currentVersion ? ' (Current)' : ''}
                </button>
              ))}
            </div>
          </div>

          {selectedVersion === state.currentVersion ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="py-2.5 pr-4">Medication</th>
                    <th className="py-2.5 pr-4">Dose &amp; Schedule</th>
                    <th className="py-2.5 pr-4">Timing</th>
                    <th className="py-2.5 text-right">Today</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {state.activeSchedule.map((med) => (
                    <tr key={med.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 pr-4">
                        <div className="font-semibold text-slate-900">{med.name}</div>
                        <div className="text-xs text-slate-500 line-clamp-1">
                          Source: &ldquo;{med.citationPassage}&rdquo;
                        </div>
                      </td>
                      <td className="py-3.5 pr-4">
                        <div className="font-mono text-slate-900 tabular-nums">{med.strength}</div>
                        <div className="text-xs text-slate-500">{med.frequency}</div>
                      </td>
                      <td className="py-3.5 pr-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {med.scheduledTime}
                      </td>
                      <td className="py-3.5 text-right whitespace-nowrap">
                        {med.doseStatus === 'taken' && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                            <CheckCircle2 className="w-4 h-4" />
                            Taken
                          </span>
                        )}
                        {med.doseStatus === 'pending' && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                            <Clock className="w-4 h-4" />
                            Pending
                          </span>
                        )}
                        {med.doseStatus === 'missed' && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
                            <AlertTriangle className="w-4 h-4" />
                            Missed
                          </span>
                        )}
                        {med.doseStatus === 'skipped' && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                            <Clock className="w-4 h-4" />
                            Skipped
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="border border-slate-200 rounded-xl p-5 bg-slate-50/70 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-slate-900">
                  <History className="w-4 h-4 text-slate-500" />
                  Archived Snapshot {viewedVersion.version}
                </span>
                <span className="font-mono tabular-nums">
                  Confirmed {viewedVersion.createdAt} · {viewedVersion.confirmedBy}
                </span>
              </div>
              <p className="text-sm text-slate-700">{viewedVersion.summary}</p>
              <div className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-xl">
                {viewedVersion.medications.map((m, idx) => (
                  <div
                    key={idx}
                    className="px-4 py-3 flex items-center justify-between text-sm"
                  >
                    <span className="font-medium text-slate-900">{m.name}</span>
                    <span className="font-mono text-xs text-slate-600 tabular-nums">
                      {m.strength} · {m.frequency}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
              Strict Guardrails: No autonomous diagnosis · No dosage advice · Clinician-verified updates
            </span>
            <button
              type="button"
              onClick={() => onNavigate('eldercare')}
              className="font-medium text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
            >
              Log doses in ElderCare Guardian →
            </button>
          </div>
        </section>

        {/* Right 5 Cols: Adherence Trend, Readiness Breakdown & Caregiver Alerts */}
        <div className="lg:col-span-5 space-y-6">
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  7-Day Adherence Trend
                </h2>
                <p className="text-xs text-slate-500">
                  Percentage of scheduled daily doses recorded as taken
                </p>
              </div>
              <span className="text-xs font-mono text-slate-600 tabular-nums">
                Last 7 days
              </span>
            </div>

            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={state.adherenceHistory} margin={{ top: 8, right: 4, left: -24, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis
                    dataKey="day"
                    tick={{ fill: '#64748b', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fill: '#64748b', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(value) => [`${value ?? 0}%`, 'Adherence']}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #e2e8f0',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="rate" fill="#047857" radius={[6, 6, 0, 0]} maxBarSize={32} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                Care Coordination Readiness Breakdown
              </h2>
              <span className="font-mono text-sm font-bold text-emerald-700 tabular-nums">
                {readiness.total}/100
              </span>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <div className="flex justify-between text-slate-700 mb-1">
                  <span>Shared Task Completion ({readiness.completedTasks}/{readiness.totalTasks})</span>
                  <span className="font-mono tabular-nums">{readiness.taskScore}/35</span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 rounded-full"
                    style={{ width: `${(readiness.taskScore / 35) * 100}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-slate-700 mb-1">
                  <span>Appointment Acknowledgements ({readiness.acknowledgedAppointments}/{readiness.totalAppointments})</span>
                  <span className="font-mono tabular-nums">{readiness.appointmentScore}/25</span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 rounded-full"
                    style={{ width: `${(readiness.appointmentScore / 25) * 100}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-slate-700 mb-1">
                  <span>Caregiver Escalation Setup ({readiness.activeEscalationMembers} active)</span>
                  <span className="font-mono tabular-nums">{readiness.caregiverScore}/20</span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 rounded-full"
                    style={{ width: `${(readiness.caregiverScore / 20) * 100}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-slate-700 mb-1">
                  <span>Review Clearance &amp; Dose Logging</span>
                  <span className="font-mono tabular-nums">{readiness.reviewAndDoseScore}/20</span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 rounded-full"
                    style={{ width: `${(readiness.reviewAndDoseScore / 20) * 100}%` }}
                  />
                </div>
              </div>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <Bell className="w-4 h-4 text-slate-600" />
                Caregiver Notifications
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('circle')}
                className="text-xs font-medium text-emerald-700 hover:text-emerald-800"
              >
                Manage Circle
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {state.notifications.slice(0, 3).map((notif) => (
                <div key={notif.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-medium text-slate-700">
                      {notif.channel} · {notif.recipient}
                    </span>
                    <span className="font-mono tabular-nums">{notif.sentAt}</span>
                  </div>
                  <p className="text-sm text-slate-700">{notif.message}</p>
                  <div className="text-xs text-emerald-700 font-medium inline-flex items-center gap-1">
                    <FileCheck2 className="w-3.5 h-3.5" />
                    {notif.status}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
