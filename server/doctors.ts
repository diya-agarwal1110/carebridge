import {expireReviews} from './workspaces.ts';
import {db,transaction} from './database.ts';

// Only operators with local database access may make verification decisions.
expireReviews();
const [command,value,...notes]=process.argv.slice(2);
const action=command==='verify'?'approve':command;
if(action==='pending'||action==='list'){
  const filter=action==='pending'?"AND status='pending' AND rejectedAt IS NULL":'';
  console.table(db.prepare(`SELECT id,fullName,email,phone,authority,registration,specialization,reviewUntil,
    CASE WHEN status='revoked' THEN 'Revoked' WHEN prototypeOnly=1 THEN 'Active (academic)' WHEN doctorMode='demo' THEN 'Local demo' WHEN rejectedAt IS NOT NULL THEN 'Rejected'
    WHEN verifiedUntil IS NOT NULL AND verifiedUntil<=unixepoch()*1000 THEN 'Expired'
    WHEN status='active' AND verifiedAt IS NOT NULL THEN 'Approved' ELSE 'Pending Verification' END AS verification,
    rejectionReason FROM accounts WHERE role='clinician' ${filter}`).all());
}else if(['approve','reject','revoke'].includes(action)&&value){
  const reason=notes.join(' ').trim();
  if(action==='approve'&&(process.env.DOCTOR_ISSUER_PUBLIC_KEY||process.env.DOCTOR_ATTESTATION_DIR))
    throw Error('Signed verification is configured. Only the trusted issuer can approve applications.');
  if(action==='approve'&&!reason)throw Error('Provide the independent licensing verification reference after checking identity and current registration.');
  if(reason.length>400||/[\x00-\x1f\x7f]/.test(reason))throw Error('Use a single line up to 400 characters.');
  transaction(()=>{
    const result=action==='revoke'?
      db.prepare("UPDATE accounts SET status='revoked',verifiedAt=NULL WHERE id=? AND role='clinician' AND status!='revoked'").run(value):
      db.prepare(`UPDATE accounts SET status=?,verifiedAt=?,rejectedAt=?,rejectionReason=?,doctorMode=?,verificationRef=?
        WHERE id=? AND role='clinician' AND status='pending' AND rejectedAt IS NULL
        AND (?='reject' OR length(trim(specialization))>0)`)
        .run(action==='approve'?'active':'pending',action==='approve'?Date.now():null,
          action==='reject'?Date.now():null,action==='reject'?reason:null,action==='approve'?'verified':null,action==='approve'?reason:null,value,action);
    if(!result.changes)throw Error('No eligible application. Review the list. Reject incomplete applications for correction.');
    db.prepare('DELETE FROM sessions WHERE account=?').run(value);
  });
  console.log(action==='approve'?'Approved':action==='reject'?'Rejected':'Revoked');
}else{
  console.error('Use pending, list, approve ACCOUNT_ID REFERENCE, reject ACCOUNT_ID [reason], or revoke ACCOUNT_ID.');
  process.exitCode=1;
}
