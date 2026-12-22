import 'dotenv/config';
import {DatabaseSync, type SQLInputValue} from 'node:sqlite';
import {createHash,randomBytes} from 'node:crypto';
import {tmpdir} from 'node:os';
import {mkdtempSync,mkdirSync} from 'node:fs';
import {homedir} from 'node:os';
import path from 'node:path';
import type {CareBridgeState,UserRole} from '../src/types/carebridge.ts';

// Keep credentials outside the project, Vite's source tree and production assets.
export const synthetic=process.env.npm_lifecycle_event==='dev:synthetic'&&process.env.NODE_ENV!=='production';
export const prototype=synthetic||(process.env.npm_lifecycle_event==='dev'&&process.env.NODE_ENV!=='production'&&process.env.CAREBRIDGE_PROTOTYPE!=='0');
if(synthetic){
  process.env.CAREBRIDGE_DATA_DIR=mkdtempSync(path.join(tmpdir(),'carebridge-isolated-'));
  process.env.GEMINI_API_KEY='';
}
const folder=path.resolve(process.env.CAREBRIDGE_DATA_DIR || path.join(homedir(),'.carebridge-ai'));
const relative=path.relative(process.cwd(),folder);
if(!relative.startsWith('..'+path.sep) && !path.isAbsolute(relative)) throw Error('Choose a data directory outside the web project.');
mkdirSync(folder,{recursive:true,mode:0o700});
export const db=new DatabaseSync(path.join(folder,'carebridge.sqlite'));
db.exec(`
  PRAGMA foreign_keys=ON;
  PRAGMA busy_timeout=5000;
  CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, fullName TEXT NOT NULL, phone TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('patient','clinician','caregiver')),
    passwordHash TEXT NOT NULL, authority TEXT, registration TEXT,
    status TEXT NOT NULL CHECK(status IN ('pending','active','revoked')),
    verifiedAt INTEGER, UNIQUE(authority,registration)
  );
  CREATE TABLE IF NOT EXISTS charts (
    patient TEXT PRIMARY KEY REFERENCES accounts(id), body TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS sessions (
    digest TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL, lastSeen INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS invitations (
    digest TEXT PRIMARY KEY, email TEXT NOT NULL, role TEXT NOT NULL, patient TEXT REFERENCES charts(patient), expires INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS grants (
    patient TEXT NOT NULL REFERENCES charts(patient), member TEXT NOT NULL REFERENCES accounts(id),
    approved INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(patient,member)
  );
`);
export function one<T>(sql:string,...params:SQLInputValue[]) {
  return db.prepare(sql).get(...params) as T|undefined;
}
export function transaction<T>(work:()=>T) {
  db.exec('BEGIN IMMEDIATE');
  try { const result=work();db.exec('COMMIT');return result; }
  catch(error){db.exec('ROLLBACK');throw error;}
}
// Separate account eligibility from individual patient approvals. Existing doctor
// grants retain their original approved flag. Old disabled accounts stay disabled.
transaction(()=>{
  if(!db.prepare('PRAGMA table_info(sessions)').all().some(c=>c.name==='remembered'))
    db.exec('ALTER TABLE sessions ADD COLUMN remembered INTEGER NOT NULL DEFAULT 0');
  db.exec(`
    CREATE TABLE IF NOT EXISTS password_resets(
      digest TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES accounts(id),email TEXT NOT NULL,expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS login_preferences(
      digest TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES accounts(id),expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS enrollments(
      digest TEXT PRIMARY KEY,doctor TEXT NOT NULL REFERENCES accounts(id),hospital TEXT NOT NULL REFERENCES hospitals(id),
      fullName TEXT NOT NULL,email TEXT NOT NULL,phone TEXT NOT NULL,expires INTEGER NOT NULL,UNIQUE(doctor,email));
  `);
  const accountColumns=db.prepare('PRAGMA table_info(accounts)').all();
  if(!accountColumns.some(c=>c.name==='specialization')){
    db.exec(`
      ALTER TABLE accounts ADD COLUMN specialization TEXT;
      ALTER TABLE accounts ADD COLUMN rejectedAt INTEGER;
      ALTER TABLE accounts ADD COLUMN rejectionReason TEXT;
    `);
  }
  if(!accountColumns.some(c=>c.name==='doctorMode')){
    db.exec(`
      ALTER TABLE accounts ADD COLUMN doctorMode TEXT CHECK(doctorMode IN ('demo','verified'));
      ALTER TABLE accounts ADD COLUMN reviewUntil INTEGER;
      ALTER TABLE accounts ADD COLUMN verificationRef TEXT;
      ALTER TABLE accounts ADD COLUMN verifiedUntil INTEGER;
      UPDATE accounts SET doctorMode='verified' WHERE role='clinician' AND status='active' AND verifiedAt IS NOT NULL;
      CREATE TABLE hospitals(
        id TEXT PRIMARY KEY, owner TEXT NOT NULL UNIQUE REFERENCES accounts(id),
        name TEXT NOT NULL, location TEXT NOT NULL DEFAULT ''
      );
      ALTER TABLE grants ADD COLUMN hospital TEXT REFERENCES hospitals(id);
      INSERT INTO hospitals(id,owner,name)
        SELECT lower(hex(randomblob(16))),id,fullName || ' Practice' FROM accounts WHERE role='clinician';
      UPDATE grants SET hospital=(SELECT id FROM hospitals WHERE owner=grants.member);
    `);
    db.prepare("UPDATE accounts SET reviewUntil=? WHERE role='clinician' AND status='pending' AND rejectedAt IS NULL").run(Date.now()+7*86400000);
  }
  // Existing development accounts must complete independent verification before clinical access.
  db.exec("DELETE FROM sessions WHERE account IN (SELECT id FROM accounts WHERE doctorMode='demo')");
  db.prepare("UPDATE accounts SET status='pending',doctorMode=NULL,reviewUntil=? WHERE role='clinician' AND status='active' AND doctorMode='demo'").run(Date.now()+7*86400000);
  db.prepare("UPDATE accounts SET reviewUntil=? WHERE role='clinician' AND status='pending' AND reviewUntil IS NULL AND rejectedAt IS NULL").run(Date.now()+7*86400000);
  if(!accountColumns.some(c=>c.name==='prototypeOnly')){
    db.exec(`
      ALTER TABLE accounts ADD COLUMN prototypeOnly INTEGER NOT NULL DEFAULT 0 CHECK(prototypeOnly IN (0,1));
      ALTER TABLE grants ADD COLUMN prototypeOnly INTEGER NOT NULL DEFAULT 0 CHECK(prototypeOnly IN (0,1));
    `);
  }
  db.exec('CREATE TABLE IF NOT EXISTS app_migrations(name TEXT PRIMARY KEY)');
  if(prototype && db.prepare("INSERT OR IGNORE INTO app_migrations(name) VALUES('prototype_doctors')").run().changes){
    db.exec(`UPDATE accounts SET status='active',prototypeOnly=1,reviewUntil=NULL
      WHERE role='clinician' AND status='pending' AND rejectedAt IS NULL AND verifiedAt IS NULL
      AND doctorMode IS NULL AND verificationRef IS NULL`);
  }
  const invitations=db.prepare('PRAGMA table_info(invitations)').all();
  if(!invitations.some(c=>c.name==='usedAt')){
    db.exec(`
      ALTER TABLE invitations ADD COLUMN usedAt INTEGER;
      ALTER TABLE invitations ADD COLUMN usedBy TEXT REFERENCES accounts(id);
      ALTER TABLE invitations ADD COLUMN cancelledAt INTEGER;
      CREATE INDEX IF NOT EXISTS invitation_owner ON invitations(patient,email,role,expires);
    `);
  }
  db.prepare("UPDATE invitations SET cancelledAt=? WHERE role='clinician' AND usedAt IS NULL AND cancelledAt IS NULL").run(Date.now());
  const columns=db.prepare('PRAGMA table_info(grants)').all();
  if(!columns.some(c=>c.name==='closed')){
    db.exec(`
      ALTER TABLE grants ADD COLUMN closed TEXT CHECK(closed IN ('rejected','revoked'));
      ALTER TABLE grants ADD COLUMN requestedAt INTEGER;
      UPDATE accounts SET status='active' WHERE role='caregiver' AND status='pending';
    `);
  }
});

export interface Account {
  id:string; email:string; fullName:string; phone:string; role:UserRole;
  prototypeOnly?:number;doctorMode?:'demo'|'verified'; verifiedUntil?:number; verifiedAt?:number; reviewUntil?:number;
  status:'pending'|'active'|'revoked'; passwordHash:string;
}
export const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
export const token=()=>randomBytes(32).toString('base64url');
export function emailAddress(value:unknown) {
  const email=typeof value==='string'?value.trim().toLowerCase():'';
  return email.length<=254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)?email:'';
}
// Always called in the account creation or connection request transaction.
export function consumeInvite(key:string,account:string){
  const now=Date.now();
  const result=db.prepare(`UPDATE invitations SET usedAt=?, usedBy=? WHERE role='caregiver' AND patient IS NOT NULL AND digest=? AND usedAt IS NULL
    AND cancelledAt IS NULL AND expires>? AND EXISTS(SELECT 1 FROM accounts a
    WHERE a.id=? AND a.role=invitations.role AND a.email=invitations.email)`).run(now,account,key,now,account);
  if(!result.changes)throw Error('Invalid invitation');
}
export function invite(email:string, patient:string) {
  const code=token();
  const role='caregiver';
  transaction(()=>{
    db.prepare('UPDATE invitations SET cancelledAt=? WHERE email=? AND patient IS ? AND role=? AND usedAt IS NULL AND cancelledAt IS NULL AND expires>?').run(Date.now(),email,patient,role,Date.now());
    db.prepare('INSERT INTO invitations(digest,email,role,patient,expires) VALUES(?,?,?,?,?)').run(digest(code),email,role,patient,Date.now()+86400000);
  });
  return code;
}
export function emptyChart(name:string):CareBridgeState {
  return {
    patient:{name,age:0,bloodGroup:'Unknown',allergies:[],conditions:[],emergencyContactName:'',
      emergencyContactPhone:'',primaryPhysician:'',avatarUrl:''},
    currentVersion:'',versions:[],activeSchedule:[],reconciliationCases:[],careCircle:[],
    tasks:[],appointments:[],notifications:[],auditLogs:[],adherenceHistory:[]
  };
}
export function chart(patient:string) {
  const row=one<{body:string;revision:number}>('SELECT body,revision FROM charts WHERE patient=?',patient);
  if (!row) throw Error('Patient chart unavailable');
  return {state:JSON.parse(row.body) as CareBridgeState,revision:row.revision};
}
export function writeChart(patient:string,state:CareBridgeState,revision:number) {
  const result=db.prepare('UPDATE charts SET body=?,revision=revision+1 WHERE patient=? AND revision=?')
    .run(JSON.stringify(state),patient,revision);
  if(!result.changes) throw Error('Chart changed');
}
