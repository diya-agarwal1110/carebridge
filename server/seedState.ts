import type { CareBridgeState } from '../src/types/carebridge.ts';

export const SAMPLE_PRESCRIPTIONS = [
  {
    id: 'sample-cardio-followup',
    label: 'Cardiology Follow-Up (Slide 10 Benchmark)',
    oldTitle: 'OPD Prescription — Oct 2026 (v1)',
    newTitle: 'Follow-Up Prescription — Dec 2026 (Draft)',
    oldText: `KIET City Medical Center — Cardiology OPD
Patient: Savita Devi (68F) | Date: 12 Oct 2026
1. Tab Amlodipine 5 mg — OD (Once daily morning after breakfast)
2. Tab Metformin 500 mg — BD (Twice daily after meals)
3. Tab Atorvastatin 10 mg — OD (Night at bedtime)
4. Cap Vitamin D3 60,000 IU — Weekly (Sunday morning)
Dr. Arvind Kulkarni, MD Cardiology`,
    newText: `KIET City Medical Center — Cardiology Follow-Up
Patient: Savita Devi (68F) | Date: 03 Dec 2026
BP Today: 148/92 mmHg
1. Tab Amlodipine 10 mg — OD (Morning)
2. Tab Metformin 500 mg — BD (Morning & Night after meals)
3. Cap Vitamin D3 60,000 IU — Weekly (Sunday morning)
Review after 4 weeks with Fasting Lipid Profile.
Dr. Arvind Kulkarni, MD Cardiology`,
  },
  {
    id: 'sample-discharge-summary',
    label: 'Hospital Discharge vs. Home Regimen',
    oldTitle: 'Home Medication List — Nov 2026',
    newTitle: 'Discharge Summary — Dec 2026',
    oldText: `Home Care Regimen (Verified v2):
- Amlodipine 10 mg OD (Morning)
- Metformin 500 mg BD (Morning & Night)
- Vitamin D3 60,000 IU Weekly`,
    newText: `Inpatient Discharge Summary — Dept. of Internal Medicine
Patient: Savita Devi | Discharge Date: 04 Dec 2026
Medications on Discharge:
1. Tab Telmisartan 40 mg + Amlodipine 5 mg — OD Morning (switched from Amlodipine 10 mg monotherapy)
2. Tab Metformin 500 mg — BD after meals
3. Tab Pantoprazole 40 mg — OD before breakfast for 14 days
4. Cap Vitamin D3 60,000 IU — Weekly
Follow-up: Cardiology OPD in 7 days.`,
  },
];

export function createInitialSeedState(): CareBridgeState {
  return {
    patient: {
      name: 'Savita Devi',
      age: 68,
      bloodGroup: 'B+',
      allergies: ['Sulfonamides', 'Penicillin (mild rash)'],
      conditions: ['Essential Hypertension', 'Type 2 Diabetes Mellitus'],
      emergencyContactName: 'Avni Kumari (Daughter)',
      emergencyContactPhone: '+91 98110 44219',
      primaryPhysician: 'Dr. Meera Nair, MD',
      avatarUrl: '/src/assets/images/avatar_patient_elder_1796473959348.jpg',
    },
    currentVersion: 'v2',
    versions: [
      {
        version: 'v1',
        createdAt: '2026-10-12 10:15',
        confirmedBy: 'Dr. Meera Nair, MD',
        summary: 'Baseline outpatient regimen confirmed with Amlodipine 5 mg, Metformin 500 mg, Atorvastatin 10 mg, and Vitamin D3.',
        medications: [
          { name: 'Amlodipine', strength: '5 mg', frequency: 'OD (Once Daily)' },
          { name: 'Metformin', strength: '500 mg', frequency: 'BD (Twice Daily)' },
          { name: 'Atorvastatin', strength: '10 mg', frequency: 'OD (Bedtime)' },
          { name: 'Vitamin D3', strength: '60,000 IU', frequency: 'Weekly' },
        ],
      },
      {
        version: 'v2',
        createdAt: '2026-12-03 16:40',
        confirmedBy: 'Dr. Meera Nair, MD',
        summary: 'Clinically confirmed follow-up reconciliation: Amlodipine increased from 5 mg to 10 mg OD; Atorvastatin omitted pending lipid review.',
        medications: [
          { name: 'Amlodipine', strength: '10 mg', frequency: 'OD (Morning)' },
          { name: 'Metformin', strength: '500 mg', frequency: 'BD (Morning & Night)' },
          { name: 'Vitamin D3', strength: '60,000 IU', frequency: 'Weekly (Sunday)' },
        ],
      },
    ],
    activeSchedule: [
      {
        id: 'med-amlodipine',
        name: 'Amlodipine',
        strength: '10 mg',
        frequency: '1 Tablet · Daily (OD)',
        timingSlot: 'Morning',
        scheduledTime: '08:00 AM',
        instructions: 'Take after breakfast with water. Dose increased from 5 mg per confirmed Dec 3 prescription.',
        doseStatus: 'taken',
        lastUpdatedAt: '2026-12-05 08:14',
        sourceVersion: 'v2',
        citationPassage: '1. Tab Amlodipine 10 mg — OD (Morning)',
      },
      {
        id: 'med-metformin-am',
        name: 'Metformin (Morning)',
        strength: '500 mg',
        frequency: '1 Tablet · Twice Daily (BD)',
        timingSlot: 'Morning',
        scheduledTime: '08:30 AM',
        instructions: 'Take immediately after morning meal to reduce stomach upset.',
        doseStatus: 'taken',
        lastUpdatedAt: '2026-12-05 08:35',
        sourceVersion: 'v2',
        citationPassage: '2. Tab Metformin 500 mg — BD (Morning & Night after meals)',
      },
      {
        id: 'med-metformin-pm',
        name: 'Metformin (Night)',
        strength: '500 mg',
        frequency: '1 Tablet · Twice Daily (BD)',
        timingSlot: 'Night',
        scheduledTime: '08:30 PM',
        instructions: 'Take after dinner. Keep evening meal consistent.',
        doseStatus: 'pending',
        lastUpdatedAt: '2026-12-05 04:00',
        sourceVersion: 'v2',
        citationPassage: '2. Tab Metformin 500 mg — BD (Morning & Night after meals)',
      },
      {
        id: 'med-vitamind3',
        name: 'Vitamin D3',
        strength: '60,000 IU',
        frequency: '1 Capsule · Weekly',
        timingSlot: 'Weekly',
        scheduledTime: 'Sunday 09:00 AM',
        instructions: 'Take once a week after a meal containing healthy fats.',
        doseStatus: 'pending',
        lastUpdatedAt: '2026-12-05 04:00',
        sourceVersion: 'v2',
        citationPassage: '3. Cap Vitamin D3 60,000 IU — Weekly (Sunday morning)',
      },
    ],
    reconciliationCases: [
      {
        id: 'case-2026-1203',
        createdAt: '2026-12-03 16:22',
        oldDocumentTitle: 'OPD Prescription — Oct 2026 (v1)',
        newDocumentTitle: 'Cardiology Follow-Up — Dec 2026',
        oldRawExcerpt:
          '1. Tab Amlodipine 5 mg — OD (Morning)\n2. Tab Metformin 500 mg — BD\n3. Tab Atorvastatin 10 mg — OD (Bedtime)\n4. Cap Vitamin D3 60,000 IU — Weekly',
        newRawExcerpt:
          'BP Today: 148/92 mmHg\n1. Tab Amlodipine 10 mg — OD (Morning)\n2. Tab Metformin 500 mg — BD (Morning & Night after meals)\n3. Cap Vitamin D3 60,000 IU — Weekly',
        status: 'clinically_confirmed',
        reviewerName: 'Dr. Meera Nair, MD',
        reviewerNote:
          'Confirmed Amlodipine titration to 10 mg due to elevated clinic BP (148/92). Atorvastatin omission flagged for fasting lipid follow-up.',
        reviewedAt: '2026-12-03 16:40',
        groundedExplanation:
          'Amlodipine increased from 5 mg OD to 10 mg OD as explicitly documented in the Dec 3 Cardiology Follow-Up note. Metformin 500 mg BD and Vitamin D3 Weekly remain unchanged. Atorvastatin 10 mg OD present in the Oct 12 prescription is not listed in the Dec 3 prescription.',
        modelVersion: 'gemini-4-hydrogen',
        overallConfidence: 0.96,
        latencyMs: 840,
        comparisons: [
          {
            id: 'diff-1',
            medicine: 'Amlodipine',
            genericClass: 'Calcium Channel Blocker',
            oldDosage: '5 mg',
            oldFrequency: 'OD',
            newDosage: '10 mg',
            newFrequency: 'OD',
            changeType: 'Dosage ↑',
            clinicalNote: 'Strength doubled from 5 mg to 10 mg once daily.',
            citation: {
              passage: '1. Tab Amlodipine 10 mg — OD (Morning)',
              documentName: 'Cardiology Follow-Up — Dec 2026',
              confidence: 0.98,
              modelVersion: 'gemini-4-hydrogen',
              verificationStatus: 'Clinically Confirmed',
            },
          },
          {
            id: 'diff-2',
            medicine: 'Metformin',
            genericClass: 'Biguanide Antidiabetic',
            oldDosage: '500 mg',
            oldFrequency: 'BD',
            newDosage: '500 mg',
            newFrequency: 'BD',
            changeType: 'No Change',
            clinicalNote: 'Dosage and twice-daily schedule unchanged.',
            citation: {
              passage: '2. Tab Metformin 500 mg — BD (Morning & Night after meals)',
              documentName: 'Cardiology Follow-Up — Dec 2026',
              confidence: 0.99,
              modelVersion: 'gemini-4-hydrogen',
              verificationStatus: 'Clinically Confirmed',
            },
          },
          {
            id: 'diff-3',
            medicine: 'Atorvastatin',
            genericClass: 'HMG-CoA Reductase Inhibitor',
            oldDosage: '10 mg',
            oldFrequency: 'OD',
            newDosage: null,
            newFrequency: null,
            changeType: 'Omitted',
            clinicalNote: 'Present in Oct 12 prescription; absent from Dec 3 follow-up.',
            citation: {
              passage: '3. Tab Atorvastatin 10 mg — OD (Night at bedtime) [Absent in New Rx]',
              documentName: 'OPD Prescription — Oct 2026 (v1)',
              confidence: 0.93,
              modelVersion: 'gemini-4-hydrogen',
              verificationStatus: 'Clinically Confirmed',
            },
          },
          {
            id: 'diff-4',
            medicine: 'Vitamin D3',
            genericClass: 'Cholecalciferol Supplement',
            oldDosage: '60,000 IU',
            oldFrequency: 'Weekly',
            newDosage: '60,000 IU',
            newFrequency: 'Weekly',
            changeType: 'No Change',
            clinicalNote: 'Weekly supplementation maintained.',
            citation: {
              passage: '3. Cap Vitamin D3 60,000 IU — Weekly (Sunday morning)',
              documentName: 'Cardiology Follow-Up — Dec 2026',
              confidence: 0.95,
              modelVersion: 'gemini-4-hydrogen',
              verificationStatus: 'Clinically Confirmed',
            },
          },
        ],
        doctorQuestions: [
          {
            id: 'q-1',
            question: 'Was the Amlodipine dose intentionally increased from 5 mg to 10 mg?',
            relatedMedicine: 'Amlodipine',
            answeredNote: 'Confirmed by Dr. Kulkarni due to BP 148/92 mmHg.',
            resolved: true,
          },
          {
            id: 'q-2',
            question: 'Was Atorvastatin 10 mg discontinued, and if yes, what is the reason?',
            relatedMedicine: 'Atorvastatin',
            answeredNote: 'Hold pending Fasting Lipid Profile at next visit.',
            resolved: true,
          },
        ],
      },
    ],
    careCircle: [
      {
        id: 'member-1',
        name: 'Avni Kumari',
        relation: 'Daughter · Primary Caregiver',
        role: 'caregiver',
        avatarUrl: '/src/assets/images/avatar_caregiver_family_1796473960954.jpg',
        phone: '+91 98110 44219',
        permissions: {
          viewSchedule: true,
          receiveEscalations: true,
          approveAppointments: true,
          exportPassport: true,
        },
      },
      {
        id: 'member-2',
        name: 'Dr. Meera Nair, MD',
        relation: 'Reviewing Clinician',
        role: 'clinician',
        avatarUrl: '/src/assets/images/avatar_clinician_doctor_1796473960143.jpg',
        phone: '+91 98204 71800',
        permissions: {
          viewSchedule: true,
          receiveEscalations: false,
          approveAppointments: true,
          exportPassport: true,
        },
      },
      {
        id: 'member-3',
        name: 'Gauri Gupta',
        relation: 'Family Care Coordinator',
        role: 'caregiver',
        avatarUrl: '/src/assets/images/avatar_caregiver_family_1796473960954.jpg',
        phone: '+91 99102 33190',
        permissions: {
          viewSchedule: true,
          receiveEscalations: true,
          approveAppointments: false,
          exportPassport: true,
        },
      },
    ],
    tasks: [
      {
        id: 'task-1',
        title: 'Refill Amlodipine 10 mg strip (30 tablets)',
        assignee: 'Avni Kumari',
        dueDate: '2026-12-06',
        completed: true,
        category: 'Refill',
      },
      {
        id: 'task-2',
        title: 'Book Fasting Lipid Profile lab test before Dec 18',
        assignee: 'Gauri Gupta',
        dueDate: '2026-12-15',
        completed: false,
        category: 'Lab Test',
      },
      {
        id: 'task-3',
        title: 'Carry printed Medication Passport v2 to OPD visit',
        assignee: 'Avni Kumari',
        dueDate: '2026-12-18',
        completed: true,
        category: 'Appointment',
      },
    ],
    appointments: [
      {
        id: 'appt-1',
        doctorName: 'Dr. Arvind Kulkarni',
        specialty: 'Cardiology Follow-Up',
        hospital: 'KIET City Medical Center',
        dateTime: '2026-12-18 · 10:30 AM',
        acknowledged: true,
        linkedCaseId: 'case-2026-1203',
      },
      {
        id: 'appt-2',
        doctorName: 'Dr. Meera Nair',
        specialty: 'Medication Reconciliation Review',
        hospital: 'Community Geriatric Clinic',
        dateTime: '2026-12-28 · 04:00 PM',
        acknowledged: false,
      },
    ],
    notifications: [
      {
        id: 'notif-1',
        recipient: 'Avni Kumari (Primary Caregiver)',
        channel: 'Schedule Update',
        message: 'Schedule v2 clinically confirmed by Dr. Meera Nair: Amlodipine updated to 10 mg OD.',
        sentAt: '2026-12-03 16:41',
        status: 'Acknowledged',
      },
      {
        id: 'notif-2',
        recipient: 'Avni Kumari & Gauri Gupta',
        channel: 'Care Circle Alert',
        message: 'Morning doses (Amlodipine 10 mg & Metformin 500 mg) marked Taken by Savita Devi.',
        sentAt: '2026-12-05 08:36',
        status: 'Sent',
      },
    ],
    auditLogs: [
      {
        id: 'audit-1',
        timestamp: '2026-12-03 16:22',
        actor: 'Avni Kumari',
        actorRole: 'caregiver',
        action: 'RECONCILIATION_CREATED',
        detail: 'Uploaded Dec 3 Cardiology Follow-Up prescription against Oct 12 v1 baseline.',
        entityRef: 'case-2026-1203',
      },
      {
        id: 'audit-2',
        timestamp: '2026-12-03 16:40',
        actor: 'Dr. Meera Nair, MD',
        actorRole: 'clinician',
        action: 'CLINICALLY_CONFIRMED',
        detail: 'Confirmed v2 schedule with Amlodipine 10 mg OD and documented Atorvastatin hold.',
        entityRef: 'v2',
      },
      {
        id: 'audit-3',
        timestamp: '2026-12-05 08:35',
        actor: 'Savita Devi',
        actorRole: 'patient',
        action: 'DOSE_LOGGED_TAKEN',
        detail: 'Morning Metformin 500 mg marked Taken via ElderCare Guardian.',
        entityRef: 'med-metformin-am',
      },
    ],
    adherenceHistory: [
      { day: 'Sat', taken: 3, scheduled: 3, rate: 100 },
      { day: 'Sun', taken: 4, scheduled: 4, rate: 100 },
      { day: 'Mon', taken: 2, scheduled: 3, rate: 67 },
      { day: 'Tue', taken: 3, scheduled: 3, rate: 100 },
      { day: 'Wed', taken: 2, scheduled: 3, rate: 67 },
      { day: 'Thu', taken: 3, scheduled: 3, rate: 100 },
      { day: 'Fri', taken: 2, scheduled: 3, rate: 67 },
    ],
  };
}
