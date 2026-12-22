# CareBridge healthcare integration

Start with `npm run dev`. For accounts and assignment, see [Authentication](AUTHENTICATION.md). All stored documents and measurements use the same SQLite database as the patient charts. Back up the database before deployment. Local browser drafts from older releases were never uploaded and cannot be imported automatically.

## Patient

| Screen | Connected behavior | Limits |
|---|---|---|
| Smart Medical Records Vault | Upload, date, categorize, filter, search, open and remove files. Assigned doctors can read them. | PDF, PNG, JPEG, UTF-8 TXT and CSV up to 10 MB each. No antivirus scanning or encrypted database storage. |
| AI Medical Record Assistant | Select an uploaded document or use the existing schedule and appointments. Questions use the existing Hindi and English companion. | One document per question. Gemini required for document answers. Check source quotations against the original. |
| Prescription Comparison | Select vault documents, attach files or paste text. Successful structured comparisons enter the review queue. | Gemini required. Direct comparison attachments do not create permanent vault copies. Keep the originals in the vault. |
| Lab Report Analysis | Enter and correct numeric values, import simple CSV reports and compare matching tests and units on earlier dates. Optional Gemini extraction requires explicit confirmation before saving each result. | Limits come from the report. No unit conversion, diagnosis or automatic treatment advice. |
| Medication Management | Show a doctor-confirmed schedule, save personal reminder times and log dose status. | One status per medicine per server calendar day. Personal reminders are separate from prescription timing. |
| Medicine Interaction Alerts | Explicit user action queries openFDA for individual names and shows label mentions and DailyMed links. | Searches at most 12 names and two US labels per name. Missing matches never establish safety. Verify with a pharmacist or doctor. |
| Doctor Visit Preparation | Print a summary of medicines, allergies, conditions, appointments and open prescription questions. | Checklist is temporary. Appointment entries record visits arranged elsewhere. |
| Emergency Medical Card | Save reported history, blood group, allergies, physician and contact information. Print with the medication passport. | Save edits before printing. Only the published medication schedule has clinician confirmation. |

## Doctor

| Screen | Connected behavior |
|---|---|
| Clinician Review Queue | Open cases for the assigned patient are prioritized. |
| Patient Medical Records Review | Access original patient uploads and prescription excerpts. |
| Prescription Review and Verification | Clarify or confirm comparisons. Confirmation requires a new dose, frequency and doctor-entered timing for retained medicines. The schedule and history update together. |
| Lab Report Review | Read original reports, patient-entered or imported values, ranges and numeric trends. |
| Medication Review | Review the active schedule and its prescription sources. |
| Patient Health History | Review reported conditions, allergies, schedule versions and saved visit notes. |
| Doctor Visit Notes | Save the note under the authenticated clinician's identity. The separate draft download remains available. |

## Caregiver

| Screen | Connected behavior |
|---|---|
| Smart Caregiver Alerts | A patient marking a dose missed creates an in-app alert for caregivers with both schedule and escalation access. |
| Missed Medication Reminders | Missed items appear first, alongside personal reminder times and patient-reported status. |
| Appointment Reminders | Approved caregivers see upcoming appointments, local clinic times and confirmation status. |
| Patient-approved Care Updates | Patients explicitly address each message to a connected caregiver in Family Care Circle. |

These are in-app views. They do not schedule SMS, email, background push notifications or automatic missed-dose detection. Caregivers cannot download the vault or edit records.

## Service configuration and tests

Keep `GEMINI_API_KEY` in the server environment only. The existing model default is retained. Set `GEMINI_MODEL` on the server only if a compatible model is needed. Restart the server after changing configuration. Review provider data-handling requirements before sending health information. [Gemini models](https://ai.google.dev/gemini-api/docs/models) and [openFDA drug labels](https://open.fda.gov/apis/drug/label/) describe the external services.

Lab CSV files use the exact header below, unquoted, followed by one numeric measurement per line. Leave unknown limits blank.

```csv
test,value,unit,low,high
```

Run `npm run test:auth`, `npm run lint` and `npm run build`. The automated tests use temporary accounts, an isolated database and a pre-existing prescription fixture for the review workflow. They intentionally disable Gemini and check failure handling. They do not validate live AI accuracy. The browser integration pass used separate patient, doctor and caregiver sessions. The live label lookup was exercised separately with public drug names.