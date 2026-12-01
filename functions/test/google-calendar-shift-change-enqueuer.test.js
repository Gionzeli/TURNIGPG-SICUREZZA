import test from "node:test";
import assert from "node:assert/strict";
import { createGoogleCalendarShiftChangeEnqueuer } from "../src/membership/google-calendar-shift-change-enqueuer.js";

function fixture(connections=[]){
 const writes=[];const docs=new Map();
 const query={kind:"connections"};
 const db={
  collection:path=>({where(){return this;},limit(){return query;}}),
  doc:path=>({path})
 };
 const tx={
  get:async ref=>{
   if(ref===query)return {size:connections.length,docs:connections.map(item=>({id:item.id,data:()=>item.data}))};
   return {exists:docs.has(ref.path),data:()=>docs.get(ref.path)};
  },
  create:(ref,value)=>{writes.push({ref,value});docs.set(ref.path,value);}
 };
 return {enqueue:createGoogleCalendarShiftChangeEnqueuer({db}),tx,writes,docs};
}
const connection={id:"conn_1",data:{accountId:"account_1",connectionId:"conn_1",provider:"google_calendar_api",
 status:"active",calendarId:"primary",clientId:"google-client-id",
 secretRef:"google-calendar/account_1/conn_1/abcdefghijklmnop"}};
const prepared=[
 {operation:"create",shiftId:"shift_1",normalized:{type:"turno",date:"2026-12-10",post:"Ingresso",start_time:"08:00",end_time:"16:00"}},
 {operation:"update",shiftId:"shift_2",current:{revision:4},normalized:{type:"ferie",date:"2026-12-11",post:"",start_time:"",end_time:""}},
 {operation:"delete",shiftId:"shift_3",current:{revision:2},normalized:{type:"turno",date:"2026-12-12",post:"Uscita",start_time:"22:00",end_time:"06:00"}}
];

test("approved working shifts enqueue upsert; leave and deleted shifts enqueue deletes",async()=>{
 const f=fixture([connection]);
 const result=await f.enqueue({tx:f.tx,accountId:"account_1",prepared,timestamp:1234});
 assert.deepEqual(result,{enqueued:3,connections:1});
 assert.deepEqual(f.writes.map(x=>x.value.action),["upsert","delete","delete"]);
 assert.deepEqual(f.writes[0].value.shift,{id:"shift_1",date:"2026-12-10",post:"Ingresso",start_time:"08:00",end_time:"16:00"});
 assert.equal(f.writes[1].value.revision,5);
 assert.equal(f.writes[2].value.revision,3);
 assert.ok(f.writes.every(x=>x.ref.path.startsWith("accounts/account_1/googleCalendarSyncOutbox/")));
});

test("no active Calendar connection means no outbox write and no impact on shift approval",async()=>{
 const f=fixture([]);
 const result=await f.enqueue({tx:f.tx,accountId:"account_1",prepared,timestamp:1234});
 assert.deepEqual(result,{enqueued:0,connections:0});
 assert.equal(f.writes.length,0);
});

test("malformed active Calendar connection fails closed",async()=>{
 const f=fixture([{id:"conn_1",data:{accountId:"account_2",connectionId:"conn_1",provider:"google_calendar_api",status:"active"}}]);
 await assert.rejects(()=>f.enqueue({tx:f.tx,accountId:"account_1",prepared,timestamp:1234}),{code:"failed-precondition"});
 assert.equal(f.writes.length,0);
});

test("connection cap prevents unbounded fan-out",async()=>{
 const connections=Array.from({length:6},(_,i)=>({...connection,id:"conn_"+i,data:{...connection.data,connectionId:"conn_"+i,secretRef:"google-calendar/account_1/conn_"+i+"/abcdefghijklmnop"}}));
 const f=fixture(connections);
 await assert.rejects(()=>f.enqueue({tx:f.tx,accountId:"account_1",prepared,timestamp:1234}),{code:"resource-exhausted"});
 assert.equal(f.writes.length,0);
});
