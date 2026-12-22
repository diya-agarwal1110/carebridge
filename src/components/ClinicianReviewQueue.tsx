import {api} from '../utils/api';
import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileWarning,
  Loader2,
  MessageSquare,
} from 'lucide-react';
import type {
  CareBridgeState,
  ReconciliationCase,
  ReviewStatus,
  UserRole,
} from '../types/carebridge';

interface ClinicianReviewQueueProps {
  state: CareBridgeState;
  role: UserRole;
  initialCaseId?: string;
  prioritizeOpen?: boolean;
  patientId?: string;
  onReviewed: (newState: CareBridgeState) => void;
}

export function ClinicianReviewQueue({
  state,
  role,
  initialCaseId,
  prioritizeOpen = false,
  patientId,
  onReviewed,
}: ClinicianReviewQueueProps) {
  const [filterStatus, setFilterStatus] = useState<'all' | ReviewStatus>('all');
  const [selectedId, setSelectedId] = useState<string>(
    initialCaseId || ''
  );
  const [schedule,setSchedule]=useState<Record<string,string>>({});
  const [reviewerNote, setReviewerNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ordered = prioritizeOpen ? [...state.reconciliationCases].sort((a,b)=>
    Number(a.status==='clinically_confirmed')-Number(b.status==='clinically_confirmed')) : state.reconciliationCases;
  const filteredCases = ordered.filter((c) =>
    filterStatus === 'all' ? true : c.status === filterStatus
  );

  const activeCase: ReconciliationCase | undefined =
    filteredCases.find((c) => c.id === selectedId) || filteredCases[0];

  const canReview = role === 'clinician';

  const handleDecision = async (
    decision: 'clinically_confirmed' | 'clarification_requested'
  ) => {
    if (!activeCase || !canReview) return;
    setError(null);
    setSubmitting(true);
    try {
      const resp = await api(`/api/review/${activeCase.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-patient-id':patientId || '' },
        body: JSON.stringify({
          decision,schedule,
          reviewerNote,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to save clinician review.');
      }
      setReviewerNote('');
      onReviewed(data.state);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit review.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Clinician Verification &amp; Review Queue
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Discrepancies detected by AI must be verified by a clinician before updating the patient&apos;s active care schedule.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl self-start">
          {(
            [
              { id: 'all', label: 'All Cases' },
              { id: 'pending', label: 'Pending' },
              { id: 'clarification_requested', label: 'Clarification' },
              { id: 'clinically_confirmed', label: 'Confirmed' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {setFilterStatus(tab.id);setReviewerNote("");setError(null);}}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                filterStatus === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Case List (4 Cols) */}
        <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
          {filteredCases.length === 0 ? (
            <div className="p-6 text-sm text-slate-500">
              No reconciliation cases match this filter.
            </div>
          ) : (
            filteredCases.map((item) => {
              const isSelected = activeCase?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {setSelectedId(item.id);setReviewerNote("");setError(null);}}
                  className={`w-full text-left p-5 transition-colors space-y-2 ${
                    isSelected ? 'bg-emerald-50/60' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-slate-500 tabular-nums">
                      {item.createdAt}
                    </span>
                    {item.status === 'clinically_confirmed' && (
                      <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Confirmed
                      </span>
                    )}
                    {item.status === 'pending' && (
                      <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                        <Clock className="w-3.5 h-3.5" />
                        Pending Review
                      </span>
                    )}
                    {item.status === 'clarification_requested' && (
                      <span className="inline-flex items-center gap-1 font-medium text-red-700">
                        <FileWarning className="w-3.5 h-3.5" />
                        Clarification
                      </span>
                    )}
                  </div>
                  <div className="font-semibold text-sm text-slate-900 truncate">
                    {item.newDocumentTitle}
                  </div>
                  <div className="text-xs text-slate-500 truncate">
                    Compared with: {item.oldDocumentTitle}
                  </div>
                  <div className="text-xs text-slate-600 font-mono tabular-nums">
                    {item.comparisons.length} medicines · Confidence{' '}
                    {Math.round(item.overallConfidence * 100)}%
                  </div>
                </button>
              );
            })
          )}
        </aside>

        {/* Active Case Detail (8 Cols) */}
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
          {!activeCase ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Select a reconciliation case to inspect discrepancies and clinician verification details.
            </div>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-100">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {activeCase.newDocumentTitle}
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Baseline: {activeCase.oldDocumentTitle} · Extracted{' '}
                    <span className="font-mono tabular-nums">{activeCase.createdAt}</span>
                  </p>
                </div>
                <div className="text-sm font-medium shrink-0">
                  {activeCase.status === 'clinically_confirmed' && (
                    <span className="inline-flex items-center gap-1.5 text-emerald-700">
                      <CheckCircle2 className="w-4 h-4" />
                      Clinically Confirmed
                    </span>
                  )}
                  {activeCase.status === 'pending' && (
                    <span className="inline-flex items-center gap-1.5 text-amber-700">
                      <Clock className="w-4 h-4" />
                      Pending Clinician Review
                    </span>
                  )}
                  {activeCase.status === 'clarification_requested' && (
                    <span className="inline-flex items-center gap-1.5 text-red-700">
                      <AlertTriangle className="w-4 h-4" />
                      Clarification Requested
                    </span>
                  )}
                </div>
              </div>

              {/* Source Excerpts */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="text-xs font-semibold text-slate-600">
                    Old Prescription Excerpt
                  </div>
                  <pre className="text-xs font-mono text-slate-700 whitespace-pre-wrap leading-relaxed">
                    {activeCase.oldRawExcerpt}
                  </pre>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="text-xs font-semibold text-slate-600">
                    New Prescription Excerpt
                  </div>
                  <pre className="text-xs font-mono text-slate-700 whitespace-pre-wrap leading-relaxed">
                    {activeCase.newRawExcerpt}
                  </pre>
                </div>
              </div>

              {/* Detected Medication Changes */}
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  Detected Medication Changes &amp; Citations
                </h3>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                  {activeCase.comparisons.map((diff) => (
                    <div key={diff.id} className="p-4 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-slate-900">
                          {diff.medicine}{' '}
                          <span className="font-normal text-xs text-slate-500">
                            ({diff.genericClass})
                          </span>
                        </span>
                        <span
                          className={`text-xs font-semibold ${
                            diff.changeType === 'No Change'
                              ? 'text-emerald-700'
                              : diff.changeType === 'Omitted'
                                ? 'text-red-700'
                                : 'text-amber-700'
                          }`}
                        >
                          {diff.changeType}
                        </span>
                      </div>
                      <div className="text-xs font-mono text-slate-700 tabular-nums">
                        Old: {diff.oldDosage ? `${diff.oldDosage} ${diff.oldFrequency || ''}` : '—'} →
                        New: {diff.newDosage ? `${diff.newDosage} ${diff.newFrequency || ''}` : '—'}
                      </div>
                      <p className="text-xs text-slate-600">
                        {diff.clinicalNote} · Source ({Math.round(diff.citation.confidence * 100)}%): &ldquo;
                        {diff.citation.passage}&rdquo;
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Generated Doctor Questions */}
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Doctor Verification Checklist
                </h3>
                <ul className="space-y-2 text-sm text-slate-700">
                  {activeCase.doctorQuestions.map((q) => (
                    <li
                      key={q.id}
                      className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200"
                    >
                      <MessageSquare className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-medium text-slate-900">{q.question}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          Related to {q.relatedMedicine}
                          {q.answeredNote ? ` · ${q.answeredNote}` : ''}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Reviewer Action Controls */}
              {activeCase.reviewerNote && (
                <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 text-sm text-slate-800">
                  <div className="text-xs font-semibold text-emerald-800">
                    Reviewer Log · {activeCase.reviewerName} · {activeCase.reviewedAt}
                  </div>
                  <p className="mt-1">{activeCase.reviewerNote}</p>
                </div>
              )}

              {activeCase.status !== 'clinically_confirmed' && (
                <div className="pt-4 border-t border-slate-200 space-y-4">
                  {!canReview ? (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
                      <p className="text-sm text-slate-700">
                        Only a doctor can confirm schedule updates.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div>
                        <div className="clinical-form">
                          <p>Confirm the prescribed timing for each active medicine. Request clarification if the dose, frequency or timing is unclear.</p>
                          {activeCase.comparisons.filter(d=>d.changeType!=='Omitted').map(d=>
                            <label key={d.id}>{d.medicine} · timing
                              <input value={schedule[d.id]??''} maxLength={160} onChange={e=>setSchedule({...schedule,[d.id]:e.target.value})}/>
                            </label>)}
                        </div>
                        <label
                          htmlFor="reviewer-note"
                          className="block text-xs font-medium text-slate-700 mb-1.5"
                        >
                          Clinician Verification Note
                        </label>
                        <textarea
                          id="reviewer-note"
                          rows={2}
                          value={reviewerNote}
                          onChange={(e) => setReviewerNote(e.target.value)}
                          placeholder="Add clinical verification note or clarification questions for the prescribing doctor..."
                          className="w-full rounded-xl border border-slate-200 p-3 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                        />
                      </div>

                      {error && (
                        <p className="text-sm text-red-700">{error}</p>
                      )}

                      <div className="flex flex-wrap items-center justify-end gap-3">
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleDecision('clarification_requested')}
                          className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap min-h-[44px]"
                        >
                          Request Clarification
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleDecision('clinically_confirmed')}
                          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 rounded-xl hover:bg-emerald-800 disabled:opacity-60 whitespace-nowrap min-h-[44px]"
                        >
                          {submitting ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <ClipboardCheck className="w-4 h-4" />
                          )}
                          Clinically Confirm &amp; Publish Schedule
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
