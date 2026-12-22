import type {Express} from 'express';
import {db,digest,emailAddress,one,synthetic,token,transaction} from './database.ts';

function settings(){
  if(synthetic||!process.env.RESEND_API_KEY||!process.env.RECOVERY_FROM||!process.env.APP_URL)return;
  try{
    const u=new URL(process.env.APP_URL);
    if(u.protocol!=='https:'&&!(process.env.NODE_ENV!=='production'&&u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname)))return;
    return {origin:u.origin,from:process.env.RECOVERY_FROM,key:process.env.RESEND_API_KEY};
  }catch{return}
}
const roles=new Map([['doctor','clinician'],['caregiver','caregiver'],['patient','patient']]);
export function installRecovery(app:Express,limited:(key:string,max:number)=>boolean,hash:(password:string)=>Promise<string>){
  app.post('/api/auth/forgot',(req,res)=>{
    const email=emailAddress(req.body?.email),role=roles.get(req.body?.role);
    if(!email||!role)return res.status(400).json({error:'Enter your registered email address.'});
    const config=settings();
    if(!config)return res.status(503).json({error:'Email recovery is unavailable. Contact your care provider for account support.'});
    if(limited('recover-ip:'+req.ip,20))return res.status(429).json({error:'Please wait before requesting another link.'});
    res.status(202).json({message:'If the account is eligible, check your inbox for a link. It expires in 15 minutes.'});
    if(limited('recover:'+email,3))return;
    const row=one<{id:string}>("SELECT id FROM accounts WHERE email=? AND role=? AND status!='revoked'",email,role);
    if(!row)return;
    const raw=token(),key=digest(raw),now=Date.now();
    db.prepare('DELETE FROM password_resets WHERE expires<=?').run(now);
    db.prepare('INSERT INTO password_resets VALUES(?,?,?,?)').run(key,row.id,email,now+900000);
    const url=config.origin+'/#/'+req.body.role+'/reset/'+raw;
    void fetch('https://api.resend.com/emails',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
      headers:{Authorization:'Bearer '+config.key,'Content-Type':'application/json'},
      body:JSON.stringify({from:config.from,to:[email],subject:'Reset your CareBridge password',
        text:'Use this single-use link within 15 minutes to choose a new password. If you did not request this, ignore the email.\n\n'+url})
    }).then(r=>{if(!r.ok)throw Error()}).catch(()=>{
      db.prepare('DELETE FROM password_resets WHERE digest=?').run(key);
      console.warn('Password recovery email delivery failed. Check the mail configuration.');
    });
  });
  app.post('/api/auth/reset',async(req,res,next)=>{
    const {password,confirm,code}=req.body??{},role=roles.get(req.body?.role);
    if(limited('reset:'+req.ip,20))return res.status(429).json({error:'Please wait before trying again.'});
    if(typeof password!=='string'||!password.trim()||password.length<15||password.length>256||password!==confirm)
      return res.status(400).json({error:'Enter matching passwords of 15–256 characters.'});
    const key=digest(typeof code==='string'?code:'');
    const lookup=()=>one<{account:string}>(`SELECT p.account FROM password_resets p JOIN accounts a ON a.id=p.account
      WHERE p.digest=? AND p.expires>? AND a.role=? AND a.email=p.email AND a.status!='revoked'`,key,Date.now(),role||'');
    const invalid=()=>res.status(400).json({error:'This link is invalid or expired. Request a new password reset.'});
    if(!lookup())return invalid();
    try{
      const passwordHash=await hash(password);
      const changed=transaction(()=>{
        const row=lookup();
        if(!row)return false;
        db.prepare('UPDATE accounts SET passwordHash=? WHERE id=?').run(passwordHash,row.account);
        db.prepare('DELETE FROM password_resets WHERE account=?').run(row.account);
        db.prepare('DELETE FROM sessions WHERE account=?').run(row.account);
        db.prepare('DELETE FROM login_preferences WHERE account=?').run(row.account);
        return true;
      });
      if(!changed)return invalid();
      res.sendStatus(204);
    }catch(e){next(e)}
  });
}