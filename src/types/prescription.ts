export const headerFields=['doctor','date','patient','instructions'] as const;
export const medicineFields=['name','strength','dosage','frequency','duration','instructions'] as const;
export type Medicine=Record<typeof medicineFields[number],string>;
export type Details=Record<typeof headerFields[number],string>&{medicines:Medicine[]};
export type Prescription={id:string;name:string;uploaded:string|null;details:Details|null;version:number};
export type Report={id:string;created:string;prior:string;current:string;groups:Record<string,string[]>};
export const blankMedicine=():Medicine=>({name:'',strength:'',dosage:'',frequency:'',duration:'',instructions:''});
export const blankDetails=():Details=>({doctor:'',date:'',patient:'',instructions:'',medicines:[]});


export function unmatchedLines(source:string, other:string) {
  const counts=new Map<string,number>();
  const lines=(text:string)=>text.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  for(const line of lines(other)) counts.set(line,(counts.get(line)??0)+1);
  return lines(source).filter(line=>{
    const left=counts.get(line)??0;
    if(!left)return true;
    counts.set(line,left-1);
    return false;
  });
}
