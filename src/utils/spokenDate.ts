type Language='en'|'hi';
const months={
  en:'January February March April May June July August September October November December'.split(' '),
  hi:'जनवरी फ़रवरी मार्च अप्रैल मई जून जुलाई अगस्त सितंबर अक्टूबर नवंबर दिसंबर'.split(' ')
};
const ordinal='first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth twenty-first twenty-second twenty-third twenty-fourth twenty-fifth twenty-sixth twenty-seventh twenty-eighth twenty-ninth thirtieth thirty-first'.split(' ');
const hindi='शून्य एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्नासी अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे'.split(' ');
const english='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const tens='zero ten twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
function words(n:number,lang:Language):string{
  if(n>=100){
    const unit=n>=1000?1000:100;
    const suffix=lang==='hi'?(unit===1000?' हज़ार':' सौ'):(unit===1000?' thousand':' hundred');
    return words(Math.floor(n/unit),lang)+suffix+(n%unit?' '+words(n%unit,lang):'');
  }
  if(lang==='hi')return hindi[n];
  return english[n]??tens[Math.floor(n/10)]+(n%10?'-'+english[n%10]:'');
}

// Clinic times are wall-clock values. Never shift them to the device time zone.
export function spokenDates(text:string,lang:Language){
  return text.replace(/\b(\d{4})-(\d\d)-(\d\d)(?:[T ]([01]\d|2[0-3]):([0-5]\d)(?::00)?)?\b/g,
    (raw,y,m,d,h,min)=>{
      const iso=y+'-'+m+'-'+d;
      if(!Number.isFinite(Date.parse(iso))||new Date(iso).toISOString().slice(0,10)!==iso)return raw;
      const date=(lang==='hi'?hindi[+d]:'the '+ordinal[+d-1]+' of')+' '+months[lang][+m-1]+' '+words(+y,lang);
      if(h===undefined)return date;
      const hour=words(+h%12||12,lang);
      if(lang==='hi'){
        const period=+h<4?'रात':+h<12?'सुबह':+h<17?'दोपहर':+h<20?'शाम':'रात';
        return date+' को '+period+' '+hour+(+min?' बजकर '+words(+min,lang)+' मिनट':' बजे');
      }
      return date+' at '+hour+(+min?(+min<10?' oh ':' ')+words(+min,lang):'')+(+h<12?' AM':' PM');
    });
}
