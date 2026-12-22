export const categories=['Prescription','Lab report','Visit summary','Other'] as const;
export type Category=typeof categories[number];
export interface Measurement {test:string;value:number;unit:string;low:number|null;high:number|null}
export interface MedicalDocument {
  id:string;name:string;mime:string;category:Category;date:string;size:number;results:Measurement[];
}
export interface InteractionReport {
  checked:string[];unavailable:string[];
  matches:{drug:string;other:string;label:string;excerpt:string}[];
}