import { Printer, ShieldAlert, X } from 'lucide-react';
import type { CareBridgeState } from '../types/carebridge';

interface MedicationPassportModalProps {
  state: CareBridgeState;
  onClose: () => void;
}

export function MedicationPassportModal({
  state,
  onClose,
}: MedicationPassportModalProps) {
  return (
    <div className="passport-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-2xl max-w-3xl w-full p-6 lg:p-8 space-y-6 my-8">
        <div className="flex items-start justify-between gap-4 no-print">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              Medication Passport &amp; Emergency Card
            </h2>
            <p className="text-sm text-slate-500">
              Patient-reported emergency details and available clinician-verified medicines.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-emerald-700 rounded-xl hover:bg-emerald-800 whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Medication Passport"
              className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Emergency Card */}
        <div className="border-2 border-slate-900 rounded-2xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div className="flex items-center gap-2 text-red-700 font-bold text-sm">
              <ShieldAlert className="w-5 h-5" />
              CAREBRIDGE EMERGENCY CARD
            </div>
            <div className="font-mono text-xs text-slate-600 tabular-nums">
              {state.currentVersion?'Verified schedule '+state.currentVersion:'No verified schedule'}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <div className="text-xs text-slate-500">Patient</div>
              <div className="font-bold text-slate-900">
                {state.patient.name} ({state.patient.age ? state.patient.age+" yrs" : "Age unknown"} · Blood Group {state.patient.bloodGroup})
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Emergency Contact</div>
              <div className="font-semibold text-slate-900">
                {state.patient.emergencyContactName} ·{' '}
                <span className="font-mono">{state.patient.emergencyContactPhone}</span>
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Drug Allergies</div>
              <div className="font-semibold text-red-700">
                {state.patient.allergies.join(', ') || 'Not recorded'}
                <p>Conditions · {state.patient.conditions.join(', ') || 'Not recorded'}</p>
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Primary Physician</div>
              <div className="font-semibold text-slate-900">
                {state.patient.primaryPhysician || 'Not recorded'}
              </div>
            </div>
          </div>
        </div>

        {/* Verified Active Medicines Table */}
        <div className="space-y-3">
          <h3 className="text-base font-bold text-slate-900">
            Clinically Confirmed Active Medications ({state.currentVersion})
          </h3>
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-300 text-xs font-semibold text-slate-600">
                <th className="py-2 pr-4">Medicine</th>
                <th className="py-2 pr-4">Strength</th>
                <th className="py-2 pr-4">Frequency</th>
                <th className="py-2">Instructions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {state.activeSchedule.map((med) => (
                <tr key={med.id}>
                  <td className="py-2.5 pr-4 font-semibold text-slate-900">{med.name}</td>
                  <td className="py-2.5 pr-4 font-mono tabular-nums">{med.strength}</td>
                  <td className="py-2.5 pr-4">{med.frequency}</td>
                  <td className="py-2.5 text-slate-600">{med.instructions}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
