import type {InteractionReport} from '../src/types/records.ts';

type Label={set_id?:string;drug_interactions?:string[]};
async function labelFor(name:string) {
  if(!/^[\p{L}\d ()+./-]{2,80}$/u.test(name))return [];
  const url=new URL('https://api.fda.gov/drug/label.json');
  const term=JSON.stringify(name.toUpperCase());
  url.searchParams.set('search','(openfda.generic_name.exact:'+term+' OR openfda.brand_name.exact:'+term+') AND _exists_:drug_interactions');
  url.searchParams.set('limit','2');
  const response=await fetch(url,{signal:AbortSignal.timeout(9000),redirect:'error'});
  if(response.status===404)return [];
  if(!response.ok)throw Error('Label service unavailable');
  const data=await response.json() as {results?:Label[]};
  return (data.results??[]).filter(l=>l.drug_interactions?.length && /^[a-f0-9-]{36}$/i.test(l.set_id||''));
}
export async function interactions(names:string[],lookup=labelFor):Promise<InteractionReport> {
  const drugs=[...new Set(names.map(s=>s.trim().toLowerCase()).filter(Boolean))];
  const report:InteractionReport={checked:[],unavailable:[],matches:[]};
  const labels=await Promise.allSettled(drugs.slice(0,12).map(lookup));
  if(labels.length && labels.every(l=>l.status==='rejected'))throw Error('Label service unavailable');
  for(const [index,drug] of drugs.entries()){
    const result=labels[index];
    if(!result||result.status==='rejected'||!result.value.length){report.unavailable.push(drug);continue;}
    report.checked.push(drug);
    for(const other of drugs){
      if(drug===other)continue;
      for(const label of result.value){
        const text=(label.drug_interactions??[]).join(' ').replace(/\s+/g,' ');
        const needle=other.replace(/[.*+?^${}|[\]\\]/g,'\\$&');
        const match=new RegExp('(?:^|[^a-z0-9])'+needle+'(?=$|[^a-z0-9])','i').exec(text);
        if(!match)continue;
        report.matches.push({drug,other,label:'https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid='+label.set_id,
          excerpt:text.slice(Math.max(0,match.index-100),match.index+other.length+140)});
        break;
      }
    }
  }
  return report;
}