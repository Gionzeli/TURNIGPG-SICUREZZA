/**
 * HV17 GPG paid-pause evidence.
 * Art. 74: when daily work exceeds six consecutive hours, 10 paid minutes
 * on site are due. If service interrupts the pause, it must be resumed;
 * if impossible, equal compensatory rest is due within 30 days.
 * This module flags evidence only: it never assumes a break was missed.
 */
const ISO=/^\\d{4}-\\d{2}-\\d{2}$/;
function validDate(v){if(!ISO.test(String(v||"")))return false;const d=new Date(v+"T00:00:00.000Z");return !Number.isNaN(d.valueOf())&&d.toISOString().slice(0,10)===v;}
function clock(v){const m=String(v||"").match(/^(\\d{1,2}):(\\d{2})$/);if(!m||+m[1]>23||+m[2]>59)return null;return +m[1]*60 + +m[2];}
function dayDiff(a,b){return Math.round((Date.parse(b+"T00:00:00Z")-Date.parse(a+"T00:00:00Z"))/86400000);}
function shiftDate(date,days){return new Date(Date.parse(date+"T00:00:00Z")+days*86400000).toISOString().slice(0,10);}
function durationMinutes(shift){
 const start=clock(shift.start_time),end=clock(shift.end_time);
 if(start===null||end===null)return null;
 let duration=end-start;if(duration<=0)duration+=1440;
 return duration;
}
function pauseEvidence(shift){
 let pauseMinutes=0,hasPauseEvidence=false;
 const pause=Number(shift.pause_minutes??shift.break_minutes);
 if(Number.isFinite(pause)&&pause>=0){pauseMinutes+=pause;hasPauseEvidence=true;}
 else if(shift.pause_start_time&&shift.pause_end_time){
  const a=clock(shift.pause_start_time),b=clock(shift.pause_end_time);
  if(a!==null&&b!==null){pauseMinutes+=((b-a+1440)%1440);hasPauseEvidence=true;}
 }else if(shift.pause_taken===true){pauseMinutes+=10;hasPauseEvidence=true;}
 const recovery=shift.pause_recovery_date||shift.compensatory_pause_date||null;
 return {pauseMinutes,hasPauseEvidence,recoveryDates:recovery?[recovery]:[]};
}
export function analyzeHv17GpgPaidPauses({shifts=[], competenceDate, rule=null}={}){
 const thresholdMinutes = Number.isSafeInteger(rule?.triggerAfterMinutes) && rule.triggerAfterMinutes > 0 ? rule.triggerAfterMinutes : 360;
 const required = Number.isSafeInteger(rule?.pauseMinutes) && rule.pauseMinutes > 0 ? rule.pauseMinutes : 10;
 const recoveryWithinDays = Number.isSafeInteger(rule?.recoveryWithinDays) && rule.recoveryWithinDays >= 0 ? rule.recoveryWithinDays : 30;
 if(!Array.isArray(shifts))throw new TypeError("shifts must be an array");
 let resolvedCompetenceDate=competenceDate;
 if(resolvedCompetenceDate==null||resolvedCompetenceDate===""){
  const months=[...new Set(shifts.filter(shift=>shift&&validDate(shift.date)).map(shift=>shift.date.slice(0,7)))];
  if(months.length===0)return {status:"not_applicable",items:[],pending:[],requiredDays:0,pendingCount:0,requiredMinutes:0,note:"Nessun turno datato da verificare."};
  if(months.length!==1)throw new TypeError("competenceDate is required when shifts span multiple months");
  resolvedCompetenceDate=months[0]+"-01";
 }
 if(!validDate(resolvedCompetenceDate))throw new TypeError("competenceDate must be a real YYYY-MM-DD date");
 const month=resolvedCompetenceDate.slice(0,7),items=[],pending=[];
 const monthStart=month+"-01";
 const nextMonthStart=shiftDate(monthStart,32).slice(0,7)+"-01";
 const monthEnd=shiftDate(nextMonthStart,-1);
 // Read one adjacent day on either side only to reconstruct a service crossing
 // midnight. A continuous chain is reported only against its actual start date.
 const rangeStart=shiftDate(monthStart,-1),rangeEnd=shiftDate(monthEnd,1);
 const intervals=[];
 for(const shift of shifts){
  if(!shift||!validDate(shift.date)||shift.date<rangeStart||shift.date>rangeEnd||!shift.start_time||!shift.end_time)continue;
  const type=String(shift.type||"turno").toLowerCase();
  if(!["turno","turno_riposo","riposo_lavorato","riposo_compensativo_lavorato"].includes(type))continue;
  const duration=durationMinutes(shift);if(duration===null)continue;
  const start=Date.parse(shift.date+"T00:00:00Z")/60000+clock(shift.start_time);
  const evidence=pauseEvidence(shift);
  intervals.push({start,end:start+duration,date:shift.date,...evidence});
 }
 intervals.sort((a,b)=>a.start-b.start||a.end-b.end);
 const chains=[];
 for(const interval of intervals){
  const previous=chains[chains.length-1];
  // Only touching or overlapping intervals are continuous. A real time gap
  // keeps separate services separate, even when they share the same date.
  if(previous&&interval.start<=previous.end){
   previous.end=Math.max(previous.end,interval.end);
   previous.pauseMinutes+=interval.pauseMinutes;
   previous.hasPauseEvidence=previous.hasPauseEvidence||interval.hasPauseEvidence;
   previous.recoveryDates.push(...interval.recoveryDates);
  }else{
   chains.push({...interval,recoveryDates:[...interval.recoveryDates]});
  }
 }
 for(const chain of chains){
  const date=new Date(chain.start*60000).toISOString().slice(0,10);
  if(date.slice(0,7)!==month)continue;
  if(chain.end-chain.start<=thresholdMinutes)continue;
  if(chain.pauseMinutes>=required){
   items.push({date,status:"documented",requiredMinutes:required,documentedMinutes:chain.pauseMinutes,evidence:"Pausa retribuita documentata nei dati del turno."});
   continue;
  }
  const recovery=chain.recoveryDates.filter(validDate).find(value=>dayDiff(date,value)>=0&&dayDiff(date,value)<=recoveryWithinDays);
  if(recovery){
   items.push({date,status:"compensated",requiredMinutes:required,documentedMinutes:chain.pauseMinutes,recoveryDate:recovery,evidence:"Riposo compensativo della pausa indicato entro 30 giorni."});
   continue;
  }
  pending.push({date,status:chain.hasPauseEvidence?"pause_incomplete":"pause_not_documented",requiredMinutes:required,documentedMinutes:chain.pauseMinutes,evidence:chain.hasPauseEvidence?"La pausa risulta inferiore a 10 minuti; verificare interruzione e recupero entro 30 giorni.":"Turno superiore a sei ore consecutive: manca l'evidenza della pausa o del recupero compensativo. Non viene presunto il mancato godimento."});
 }
 return {status:pending.length?(items.length?"partial":"review"):items.length?"documented":"not_applicable",items,pending,requiredDays:items.length+pending.length,pendingCount:pending.length,requiredMinutes:(items.length+pending.length)*required,note:"Art. 74 HV17: 10 minuti di pausa retribuita sul posto per orario giornaliero oltre la soglia prevista; se non fruibile per esigenze di servizio, recupero di pari durata entro il termine previsto. Segnalazione documentale, non automatica richiesta economica."};
}
