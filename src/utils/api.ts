import type {UserRole} from '../types/carebridge';
export type Hospital={id:string;name:string;location:string};
export type User={hospital?:Hospital;doctorMode?:'demo'|'verified';id:string;email:string;fullName:string;phone:string;role:UserRole;requests:{requestedAt:number|null;status:'pending'|'rejected'|'revoked'}[];patients:{id:string;fullName:string}[]};
export let academic=false;
export function setAcademic(enabled:boolean){academic=enabled;}
let accountId='';
export function bindAccount(id:string){accountId=id;}
export function selectedPatient(user:User) {
  const saved=sessionStorage.getItem('patient:'+user.id);
  return user.patients.find(p=>p.id===saved)??user.patients[0];
}
export async function api(url:string,options:RequestInit={}) {
  const headers=new Headers(options.headers);
  headers.set('x-carebridge','1');
  if(accountId) headers.set('x-account-id',accountId);
  const response=await fetch(url,{...options,headers,credentials:'same-origin',cache:'no-store'});
  if(accountId && response.status===401) window.location.reload();
  return response;
}
export async function request<T>(url:string,body?:unknown):Promise<T>{
  const response=await api(url,body===undefined?{}:{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  });
  if(response.status===204) return undefined as T;
  const data=await response.json();
  if(!response.ok) throw Error(data.error||'Unable to complete your request.');
  return data;
}
export async function logout() {
  try {
    await request('/api/auth/logout',{});
    sessionStorage.removeItem('patient:'+accountId);
    localStorage.setItem('carebridge.logout',String(Date.now()));
    history.replaceState(null,'',location.pathname);
    location.reload();
  } catch {window.alert('Could not log out. Check your connection and try again.');}
}
