export type UserRole = 'patient' | 'caregiver' | 'clinician';

export type DoseStatus = 'taken' | 'missed' | 'skipped' | 'pending';

export type MedicationChangeType =
  | 'Dosage ↑'
  | 'Dosage ↓'
  | 'No Change'
  | 'Omitted'
  | 'Added'
  | 'Frequency Changed';

export type ReviewStatus =
  | 'pending'
  | 'clarification_requested'
  | 'clinically_confirmed';

export interface SourceCitation {
  passage: string;
  documentName: string;
  confidence: number;
  modelVersion: string;
  verificationStatus:
    | 'Pending Clinician Review'
    | 'Clinically Confirmed'
    | 'Clarification Requested';
}

export interface MedicationDiffItem {
  id: string;
  medicine: string;
  genericClass: string;
  oldDosage: string | null;
  oldFrequency: string | null;
  newDosage: string | null;
  newFrequency: string | null;
  changeType: MedicationChangeType;
  clinicalNote: string;
  citation: SourceCitation;
}

export interface DoctorQuestion {
  id: string;
  question: string;
  relatedMedicine: string;
  answeredNote?: string;
  resolved: boolean;
}

export interface ReconciliationCase {
  id: string;
  createdAt: string;
  oldDocumentTitle: string;
  newDocumentTitle: string;
  oldRawExcerpt: string;
  newRawExcerpt: string;
  status: ReviewStatus;
  reviewerName?: string;
  reviewerNote?: string;
  reviewedAt?: string;
  groundedExplanation: string;
  comparisons: MedicationDiffItem[];
  doctorQuestions: DoctorQuestion[];
  modelVersion: string;
  overallConfidence: number;
  latencyMs: number;
}

export interface ActiveMedication {
  id: string;
  name: string;
  strength: string;
  frequency: string;
  timingSlot: 'Morning' | 'Afternoon' | 'Evening' | 'Night' | 'Weekly' | 'As prescribed';
  scheduledTime: string;
  reminderTime?:string;
  instructions: string;
  doseStatus: DoseStatus;
  lastUpdatedAt: string;
  sourceVersion: string;
  citationPassage: string;
}

export interface ScheduleVersion {
  version: string;
  createdAt: string;
  confirmedBy: string;
  summary: string;
  medications: Array<{
    name: string;
    strength: string;
    frequency: string;
  }>;
}

export interface CareCirclePermissions {
  logDoses?:boolean;
  requestVisits?:boolean;
  prescriptions?:boolean;
  health?:boolean;
  recordHealth?:boolean;
  emergency?:boolean;
  viewSchedule: boolean;
  receiveEscalations: boolean;
  approveAppointments: boolean;
  exportPassport: boolean;
}

export interface CareCircleMember {
  updates?:{id:string;message:string;sentAt:string}[];
  id: string;
  name: string;
  relation: string;
  role: UserRole;
  avatarUrl: string;
  phone: string;
  permissions: CareCirclePermissions;
}

export interface CareTask {
  id: string;
  title: string;
  assignee: string;
  assigneeId?: string;
  dueDate: string;
  completed: boolean;
  category: 'Prescription' | 'Appointment' | 'Lab Test' | 'Refill';
}

export interface AppointmentItem {
  doctorId?:string;
  id: string;
  doctorName: string;
  specialty: string;
  hospital: string;
  dateTime: string;
  acknowledged: boolean;
  linkedCaseId?: string;
}

export interface CaregiverNotification {
  recipients?:string[];
  id: string;
  recipient: string;
  channel: 'Care Circle Alert' | 'Escalation' | 'Schedule Update';
  message: string;
  sentAt: string;
  status: 'Sent' | 'Acknowledged';
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  actorRole: UserRole;
  action: string;
  detail: string;
  entityRef: string;
}

export interface PatientProfile {
  name: string;
  age: number;
  bloodGroup: string;
  allergies: string[];
  conditions: string[];
  emergencyContactName: string;
  emergencyContactPhone: string;
  primaryPhysician: string;
  avatarUrl: string;
}

export interface AdherencePoint {
  day: string;
  taken: number;
  scheduled: number;
  rate: number;
}

export const measurements={'Blood pressure':'mmHg','Blood sugar':'mg/dL',Temperature:'°C',Weight:'kg','Heart rate':'bpm'} as const;
export type Observation={id:string;metric:keyof typeof measurements;value:number;lower?:number;at:string;author:string};
export type VisitRequest={id:string;member:string;author:string;action:'book'|'reschedule'|'cancel';visit?:string;original?:string;decidedAt?:string;doctorId?:string;doctorName:string;specialty:string;hospital:string;dateTime:string;at:string;status:'pending'|'accepted'|'declined'};
export interface CareBridgeState {
  observations?:Observation[];
  visitRequests?:VisitRequest[];
  visitNotes?:{id:string;author:string;authorId:string;createdAt:string;text:string}[];
  patient: PatientProfile;
  currentVersion: string;
  versions: ScheduleVersion[];
  personalSchedule?: {id:string;name:string;dose:string;time:string;end:string;takenOn:string;missedOn?:string}[];
  activeSchedule: ActiveMedication[];
  reconciliationCases: ReconciliationCase[];
  careCircle: CareCircleMember[];
  tasks: CareTask[];
  appointments: AppointmentItem[];
  notifications: CaregiverNotification[];
  auditLogs: AuditLogEntry[];
  adherenceHistory: AdherencePoint[];
}
