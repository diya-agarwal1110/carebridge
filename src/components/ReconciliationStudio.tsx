import {unmatchedLines} from '../types/prescription';
import {PrescriptionHistory} from './PrescriptionHistory';
import {useDocuments,readDocument} from './LocalRecords';
import {api,request} from '../utils/api';
import { useEffect, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  FileText,
  HelpCircle,
  Loader2,
  SearchCheck,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import type {
  CareBridgeState,
  MedicationDiffItem,
  ReconciliationCase,
} from '../types/carebridge';


interface ReconciliationStudioProps {
  latestCase?: ReconciliationCase;
  onReconciled: (newState: CareBridgeState, createdCase: ReconciliationCase) => void;
  onGoToReview: (caseId: string) => void;
}

interface UploadedDoc {
  name: string;
  mimeType: string;
  base64: string;
}

function readFileAsBase64(file: File): Promise<UploadedDoc> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      resolve({
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64,
      });
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

export function ReconciliationStudio({
  latestCase,
  onReconciled,
  onGoToReview,
}: ReconciliationStudioProps) {
  const [oldTitle, setOldTitle] = useState('Prior Prescription');
  const [newTitle, setNewTitle] = useState('New Prescription');
  const [oldText, setOldText] = useState('');
  const [newText, setNewText] = useState('');
  const [oldFile, setOldFile] = useState<UploadedDoc | null>(null);
  const [newFile, setNewFile] = useState<UploadedDoc | null>(null);

  const [configured,setConfigured]=useState<boolean|null>(null);
  useEffect(()=>{
    api('/api/health').then(response=>response.json())
      .then(data=>setConfigured(data.aiConfigured===true))
      .catch(()=>setError('Could not check AI settings. Refresh to try again.'));
  },[]);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeCase, setActiveCase] = useState<ReconciliationCase | undefined>(latestCase);
  const [selectedCitationDiff, setSelectedCitationDiff] = useState<MedicationDiffItem | null>(
    latestCase?.comparisons[0] ?? null
  );

  const {items,error:loadError,reload}=useDocuments();
  const [ids,setIds]=useState(['','']);
  const [revision,bump]=useState(0);
  const [notice,setNotice]=useState('');
  function select(side:'old'|'new',id:string){
    setIds(prev=>side==='old'?[id,prev[1]]:[prev[0],id]);
  }
  function clear(side:'old'|'new'){
    select(side,'');
    if(side==='old'){setOldFile(null);setOldText('');setOldTitle('Prior Prescription')}
    else{setNewFile(null);setNewText('');setNewTitle('New Prescription')}
  }
  const vaultPicker=(side:'old'|'new')=><select aria-label={side+' prescription from vault'} className="border rounded-lg p-2 w-full" value="" disabled={isRunning}
    onChange={async e=>{
      const item=items.find(i=>i.id===e.target.value);
      if(!item)return;
      setIsRunning(true);setError(null);
      try{
        const blob=await readDocument(item.id);
        await attach(new File([blob],item.name,{type:item.mime}),side,item.id);
      }catch{setError('Could not open the document from your vault.');}
      finally{setIsRunning(false);}
    }}>
    <option value="">Choose from your vault</option>
    {items.filter(i=>i.mime!=='text/csv').map(i=><option key={i.id} value={i.id}>{i.date} · {i.name}</option>)}
  </select>;
  const handleFileChange = async (
    e: ChangeEvent<HTMLInputElement>,
    side: 'old' | 'new'
  ) => {
    const file = e.target.files?.[0];
    e.target.value='';
    if(file){setIsRunning(true);try{await attach(file,side)}finally{setIsRunning(false)}}
  };
  const attach=async(file:File,side:'old'|'new',existing?:string)=>{
    if(file.size>6*1024*1024){setError('Choose a file up to 6 MB for comparison.');return;}
    setError(null);
    try {
      const parsed=await readFileAsBase64(file);
      setNotice('');
      if(existing)select(side,existing);
      else{
        const result=await request<{id:string;duplicate:boolean}>('/api/documents',{name:file.name,mime:parsed.mimeType,base64:parsed.base64,category:'Prescription',date:new Date().toISOString().slice(0,10)});
        select(side,result.id);reload();bump(n=>n+1);
        setNotice(result.duplicate?'Already saved. Using the existing prescription.':'Original saved. Review details in Prescription history below.');
      }
      if (file.type === 'text/plain') {
        const text = await file.text();
        if (side === 'old') {
          setOldText(text);
          setOldTitle(file.name);
          setOldFile(null);
        } else {
          setNewText(text);
          setNewTitle(file.name);
          setNewFile(null);
        }
        return;
      }

      if (side === 'old') {
        setOldText("");setOldFile(parsed);
        setOldTitle(file.name);
      } else {
        setNewText('');setNewFile(parsed);
        setNewTitle(file.name);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process uploaded file.');
    }
  };

  const handleRunReconciliation = async () => {
    if(!confirm('Send both original inputs to Google Gemini for AI comparison? This uses the files and pasted text, not your edited details. Use Compare saved details for reviewed entries.'))return;
    setError(null);
    setIsRunning(true);
    try {
      const resp = await api('/api/reconcile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          consent:true,oldTitle,
          newTitle,
          oldText,
          newText,
          oldFile,
          newFile,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to run medication reconciliation.');
      }
      bump(n=>n+1);setActiveCase(data.caseItem);
      setSelectedCitationDiff(data.caseItem.comparisons?.[0] ?? null);
      onReconciled(data.state, data.caseItem);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reconciliation failed.');
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Prescription comparison */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Compare prescriptions
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Upload or paste an old and new prescription (JPG, PNG, PDF, or text). Use reviewed details or request Gemini extraction with your permission.
            </p>
          </div>
        </div>

        {loadError && <p role="alert">{loadError}</p>}
        <p>Uploads are saved to your vault. Review and correct entries under Prescription history, then choose Compare saved details.</p>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Old Prescription */}
          <div className="border border-slate-200 rounded-2xl p-5 bg-slate-50/50 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="w-4 h-4 text-slate-600 shrink-0" />
                <input
                  type="text"
                  value={oldTitle}
                  onChange={(e) => setOldTitle(e.target.value)}
                  aria-label="Prior prescription title"
                  className="text-sm font-semibold text-slate-900 bg-transparent border-b border-transparent focus:border-emerald-600 focus:outline-none truncate"
                />
              </div>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-50 whitespace-nowrap shrink-0">
                <Upload className="w-3.5 h-3.5" />
                Upload PDF / Image
                <input
                  disabled={isRunning} type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf,text/plain"
                  className="hidden"
                  onChange={(e) => handleFileChange(e, 'old')}
                />
              </label>
            </div>
            {vaultPicker('old')}
            {oldFile && (
              <div className="flex items-center justify-between text-xs bg-white border border-slate-200 rounded-lg px-3 py-2 text-slate-700">
                <span className="truncate">Attached: {oldFile.name} ({oldFile.mimeType})</span>
                <button
                  type="button"
                  onClick={() => clear('old')}
                  className="text-red-700 font-medium ml-2 shrink-0"
                >
                  Remove
                </button>
              </div>
            )}
            <textarea
              rows={7}
              value={oldText}
              onChange={(e) => setOldText(e.target.value)}
              placeholder="Paste prior prescription text, or upload a prescription image/PDF above..."
              className="w-full rounded-xl border border-slate-200 bg-white p-3.5 text-sm text-slate-800 font-mono focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            />
          </div>

          {/* New Prescription */}
          <div className="border border-slate-200 rounded-2xl p-5 bg-slate-50/50 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="w-4 h-4 text-emerald-700 shrink-0" />
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  aria-label="New prescription title"
                  className="text-sm font-semibold text-slate-900 bg-transparent border-b border-transparent focus:border-emerald-600 focus:outline-none truncate"
                />
              </div>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-50 whitespace-nowrap shrink-0">
                <Upload className="w-3.5 h-3.5" />
                Upload PDF / Image
                <input
                  disabled={isRunning} type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf,text/plain"
                  className="hidden"
                  onChange={(e) => handleFileChange(e, 'new')}
                />
              </label>
            </div>
            {vaultPicker('new')}
            {newFile && (
              <div className="flex items-center justify-between text-xs bg-white border border-slate-200 rounded-lg px-3 py-2 text-slate-700">
                <span className="truncate">Attached: {newFile.name} ({newFile.mimeType})</span>
                <button
                  type="button"
                  onClick={() => clear('new')}
                  className="text-red-700 font-medium ml-2 shrink-0"
                >
                  Remove
                </button>
              </div>
            )}
            <textarea
              rows={7}
              value={newText}
              onChange={(e) => setNewText(e.target.value)}
              placeholder="Paste new follow-up prescription or discharge summary, or upload a file above..."
              className="w-full rounded-xl border border-slate-200 bg-white p-3.5 text-sm text-slate-800 font-mono focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            />
          </div>
        </div>

        {(configured!==true||!!(oldText.trim()&&newText.trim())) && <section className="rounded-xl p-4 bg-blue-50 space-y-3">
          <h3 className="font-semibold">Local text comparison</h3>
          {configured===false&&<p>Gemini API key missing. Enter details manually below or paste text to compare without AI.</p>}
          {oldText.trim() && newText.trim() && !oldFile && !newFile &&
            <div className="grid sm:grid-cols-2 gap-4">
              {[unmatchedLines(oldText,newText),unmatchedLines(newText,oldText)].map((rows,i)=>
                <div key={i} className="min-w-0">
                  <strong>{i?'Only in new text':'Only in prior text'}</strong>
                  <pre className="whitespace-pre-wrap [overflow-wrap:anywhere] font-sans">{rows.join('\n')||'No unmatched lines'}</pre>
                </div>)}
            </div>}
          {oldText.trim()&&newText.trim()&&!oldFile&&!newFile&&
            <button className="dash-action" disabled={isRunning} onClick={async()=>{
              setIsRunning(true);setError(null);setNotice('');
              try{
                await request('/api/prescriptions/text',{oldText,newText,prior:oldTitle,current:newTitle});
                bump(n=>n+1);setNotice('Text and comparison saved in Comparison history.');
              }catch(e){setError(e instanceof Error?e.message:'Could not save comparison.')}
              finally{setIsRunning(false)}
            }}>Save text and comparison</button>}
          <p className="text-sm">This compares exact lines and ignores their order. It cannot verify medicines or doses. Nothing is sent for review.</p>
        </section>}
        {isRunning&&<p role="status">Processing…</p>}
        {notice&&<p role="status">{notice}</p>}
        {error && (
          <div className="flex items-start gap-2.5 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {configured===true && <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
          <p className="text-xs text-slate-500">
            Safety Rule: AI extraction never diagnoses conditions or modifies doses directly. Discrepancies enter the Clinician Review Queue first.
          </p>
          <button
            type="button"
            disabled={isRunning}
            onClick={handleRunReconciliation}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-emerald-700 rounded-xl hover:bg-emerald-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
          >
            {isRunning ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Extracting &amp; Reconciling...
              </>
            ) : (
              <>
                <SearchCheck className="w-4 h-4" />
                Run AI Medication Comparison
              </>
            )}
          </button>
        </div>}
      </section>

      <section className="bg-white border border-slate-200 rounded-2xl p-4">
        <PrescriptionHistory configured={configured} revision={revision} ids={ids}
          choose={async(i,id)=>{
            const doc=items.find(d=>d.id===id);
            if(!doc||doc.size>6*1024*1024){select(i?'new':'old',id);setNotice('Selected for reviewed comparison only.');return}
            setIsRunning(true);
            try{await attach(new File([await readDocument(id)],doc.name,{type:doc.mime}),i?'new':'old',id)}
            catch{setError('Unable to open prescription.')}
            finally{setIsRunning(false)}
          }}
          deleted={id=>{if(ids[0]===id)clear('old');if(ids[1]===id)clear('new');reload()}}
          openCase={item=>{setActiveCase(item);setSelectedCitationDiff(item.comparisons[0]??null)}}/>
      </section>
      {/* Reconciliation Output: Medication Comparison + Explainability + Doctor Questions */}
      {activeCase && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 8 Cols: Comparison Table & Doctor Questions */}
          <div className="lg:col-span-8 space-y-6">
            <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    Medication Comparison Matrix
                  </h2>
                  <p className="text-xs text-slate-500">
                    {activeCase.oldDocumentTitle} vs. {activeCase.newDocumentTitle} · Confidence{' '}
                    <span className="font-mono tabular-nums">
                      {Math.round(activeCase.overallConfidence * 100)}%
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onGoToReview(activeCase.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0"
                >
                  {activeCase.status === 'clinically_confirmed'
                    ? 'Confirmed in Review Queue'
                    : 'View review status'}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                      <th className="py-2.5 pr-4">Medicine</th>
                      <th className="py-2.5 pr-4">Old Prescription</th>
                      <th className="py-2.5 pr-4">New Prescription</th>
                      <th className="py-2.5 pr-4">Change</th>
                      <th className="py-2.5 text-right">Citation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {activeCase.comparisons.map((row) => {
                      const isSelected = selectedCitationDiff?.id === row.id;
                      return (
                        <tr
                          key={row.id}
                          onClick={() => setSelectedCitationDiff(row)}
                          className={`cursor-pointer transition-colors ${
                            isSelected ? 'bg-emerald-50/50' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="py-3.5 pr-4">
                            <div className="font-semibold text-slate-900">{row.medicine}</div>
                            <div className="text-xs text-slate-500">{row.genericClass}</div>
                          </td>
                          <td className="py-3.5 pr-4 font-mono text-xs text-slate-700 tabular-nums">
                            {row.oldDosage ? `${row.oldDosage} · ${row.oldFrequency || ''}` : '—'}
                          </td>
                          <td className="py-3.5 pr-4 font-mono text-xs text-slate-900 tabular-nums">
                            {row.newDosage ? `${row.newDosage} · ${row.newFrequency || ''}` : '—'}
                          </td>
                          <td className="py-3.5 pr-4 whitespace-nowrap">
                            {row.changeType === 'No Change' ? (
                              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                No Change
                              </span>
                            ) : row.changeType === 'Omitted' ? (
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
                                <ShieldAlert className="w-3.5 h-3.5" />
                                Omitted
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                                <AlertCircle className="w-3.5 h-3.5" />
                                {row.changeType}
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedCitationDiff(row);
                              }}
                              className="text-xs font-medium text-emerald-700 hover:text-emerald-800"
                            >
                              Inspect Source
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <div className="text-xs font-semibold text-slate-700">
                  Grounded AI Reconciliation Summary
                </div>
                <p className="text-sm text-slate-700 leading-relaxed">
                  {activeCase.groundedExplanation}
                </p>
              </div>
            </section>

            {/* Generated Doctor Visit Questions */}
            <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-2">
                <HelpCircle className="w-5 h-5 text-emerald-700" />
                <h2 className="text-base font-semibold text-slate-900">
                  Generated Doctor-Visit Questions
                </h2>
              </div>
              {activeCase.doctorQuestions.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No discrepancies requiring follow-up questions were detected.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {activeCase.doctorQuestions.map((q) => (
                    <div key={q.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-slate-900">{q.question}</span>
                        <span className="text-xs font-mono text-slate-500 shrink-0">
                          {q.relatedMedicine}
                        </span>
                      </div>
                      {q.answeredNote && (
                        <p className="text-xs text-emerald-700">
                          Clinician note: {q.answeredNote}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Right 4 Cols: Explainability & Source Citation Inspector */}
          <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Prescription details
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Select a medicine to see the original prescription text and confidence score.
              </p>
            </div>

            {selectedCitationDiff ? (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="text-xs font-medium text-slate-500">Original Source Passage</div>
                  <blockquote className="text-sm font-mono text-slate-900 leading-relaxed">
                    &ldquo;{selectedCitationDiff.citation.passage}&rdquo;
                  </blockquote>
                  <div className="text-xs text-slate-500">
                    Document: {selectedCitationDiff.citation.documentName}
                  </div>
                </div>

                <dl className="divide-y divide-slate-100 text-sm">
                  <div className="py-2.5 flex justify-between gap-4">
                    <dt className="text-slate-500">Confidence Score</dt>
                    <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                      {Math.round(selectedCitationDiff.citation.confidence * 100)}%
                    </dd>
                  </div>
                  <div className="py-2.5 flex justify-between gap-4">
                    <dt className="text-slate-500">Verification Status</dt>
                    <dd className="font-medium text-slate-900 text-right">
                      {selectedCitationDiff.citation.verificationStatus}
                    </dd>
                  </div>
                </dl>

                <div className="pt-2 border-t border-slate-100 text-xs text-slate-600 space-y-1.5">
                  <div className="font-semibold text-slate-800">Strict Safety Guardrails</div>
                  <p>· No autonomous diagnosis</p>
                  <p>· No unverified dosage advice</p>
                  <p>· No ungrounded citations</p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-500">Select a row from the comparison table.</p>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
