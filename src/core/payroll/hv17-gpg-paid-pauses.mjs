/**
 * HV17 GPG paid-pause evidence.
 * Art. 74: when daily work exceeds six consecutive hours, 10 paid minutes
 * on site are due. If service interrupts the pause, it must be resumed;
 * if impossible, equal compensatory rest is due within 30 days.
 * This module flags evidence only: it never assumes a break was missed.
 */
const ISO=/^\d{4}-\d{2}-\d{2}$/;
function validDate(v){if(!ISO.test(String(v||"")))return false;const d=new Date(v+"T00:00:00.000Z");return !Number.isNaN(d.valueOf())&&d.toISOString().slice(0,10)===v;}
function clock(v){const m=String(v||"").match(/^(\d{1,2}):(\d{2})$/);if(!m||+m[1]>23||+m[2]>59)return null;return +m[1]*60 + +m[2];}
function dayDiff(a,b){return Math.round((Date.parse(b+"T00:00:00Z")-Date.parse(a+"T00:00:00Z"))/86400000);}
function durationMinutes(shift){
 const start=clock(shift.start_time),end=clock(shift.end_time);
 if(start===null||end===null)return null;
 let duration=end-start;if(duration<=0)duration+=1440;
 return duration;
}
export function analyzeHv17GpgPaidPauses({shifts=[], competenceDate, rule=null}={}){
 const thresholdMinutes = Number.isSafeInteger(rule?.triggerAfterMinutes) && rule.triggerAfterMinutes > 0 ? rule.triggerAfterMinutes : 360;
 const required = Number.isSafeInteger(rule?.pauseMinutes) && rule.pauseMinutes > 0 ? rule.pauseMinutes : 10;
 const recoveryWithinDays = Number.isSafeInteger(rule?.recoveryWithinDays) && rule.recoveryWithinDays >= 0 ? rule.recoveryWithinDays : 30;
 if(!Array.isArray(shifts))throw new TypeError("shifts must be an array");
 if(!validDate(competenceDate))throw new TypeError("competenceDate must be a real YYYY-MM-DD date");
 const month=competenceDate.slice(0,7),items=[],pending=[];
 const byDate=new Map();
 for(const shift of shifts){
  if(!shift||!validDate(shift.date)||shift.date.slice(0,7)!==month||!shift.start_time||!shift.end_time)continue;
  const type=String(shift.type||"turno").toLowerCase();
  if(!["turno","turno_riposo","riposo_lavorato","riposo_compensativo_lavorato"].includes(type))continue;
  const duration=durationMinutes(shift);if(duration===null)continue;
  const row=byDate.get(shift.date)||{date:shift.date,intervals:[],pauseMinutes:0,hasPauseEvidence:false,recoveryDates:[]};
  row.intervals.push({start:clock(shift.start_time),end:clock(shift.end_time),duration});
  const pause=Number(shift.pause_minutes??shift.break_minutes);
  if(Number.isFinite(pause)&&pause>=0){row.pauseMinutes+=pause;row.hasPauseEvidence=true;}
  else if(shift.pause_start_time&&shift.pause_end_time){
   const a=clock(shift.pause_start_time),b=clock(shift.pause_end_time);
   if(a!==null&&b!==null){row.pauseMinutes+=((b-a+1440)%1440);row.hasPauseEvidence=true;}
  }else if(shift.pause_taken===true){row.pauseMinutes+=10;row.hasPauseEvidence=true;}
  const recovery=shift.pause_recovery_date||shift.compensatory_pause_date||null;
  if(recovery)row.recoveryDates.push(recovery);
  byDate.set(shift.date,row);
 }
 for(const row of byDate.values()){
  // Sum separate shift intervals only; split postazioni are not assumed continuous
  // unless their clock intervals touch/overlap.
  const intervals=row.intervals.map(x=>({start:x.start,end:x.start+x.duration})).sort((a,b)=>a.start-b.start);
  const merged=[];
  for(const item of intervals){const prev=merged[merged.length-1];if(prev&&item.start<=prev.end)prev.end=Math.max(prev.end,item.end);else merged.push({...item});}
  const longest=Math.max(0,...merged.map(x=>x.end-x.start));
  if(longest<=thresholdMinutes)continue;
  if(row.pauseMinutes>=required){
   items.push({date:row.date,status:"documented",requiredMinutes:required,documentedMinutes:row.pauseMinutes,evidence:"Pausa retribuita documentata nei dati del turno."});
   continue;
  }
  const recovery=row.recoveryDates.filter(validDate).find(date=>dayDiff(row.date,date)>=0&&dayDiff(row.date,date)<=recoveryWithinDays);
  if(recovery){
   items.push({date:row.date,status:"compensated",requiredMinutes:required,documentedMinutes:row.pauseMinutes,recoveryDate:recovery,evidence:"Riposo compensativo della pausa indicato entro 30 giorni."});
   continue;
  }
  pending.push({date:row.date,status:row.hasPauseEvidence?"pause_incomplete":"pause_not_documented",requiredMinutes:required,documentedMinutes:row.pauseMinutes,evidence:row.hasPauseEvidence?"La pausa risulta inferiore a 10 minuti; verificare interruzione e recupero entro 30 giorni.":"Turno superiore a sei ore consecutive: manca l'evidenza della pausa o del recupero compensativo. Non viene presunto il mancato godimento."});
 }
 return {status:pending.length?(items.length?"partial":"review"):items.length?"documented":"not_applicable",items,pending,requiredDays:items.length+pending.length,pendingCount:pending.length,requiredMinutes:(items.length+pending.length)*10,note:"Art. 74 HV17: 10 minuti di pausa retribuita sul posto per orario giornaliero oltre la soglia prevista; se non fruibile per esigenze di servizio, recupero di pari durata entro il termine previsto. Segnalazione documentale, non automatica richiesta economica."};
}
