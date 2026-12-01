import test from "node:test";
import assert from "node:assert/strict";
import { createGoogleCalendarShiftWorkerFirestoreAdapters } from "../src/membership/google-calendar-shift-worker-firestore-adapters.js";

function fixture(records){
 const firestore={doc:path=>({get:async()=>records.has(path)?{exists:true,data:()=>records.get(path)}:{exists:false}})};
 return createGoogleCalendarShiftWorkerFirestoreAdapters({firestore});
}
const accountId="account_1",connectionId="conn_1",shiftId="shift_1";
const connectionPath="accounts/account_1/googleCalendarConnections/conn_1";
const shiftPath="accounts/account_1/employeeShifts/shift_1";

test("loads only active, correctly scoped Calendar connection metadata",async()=>{
 const f=fixture(new Map([[connectionPath,{accountId,connectionId,provider:"google_calendar_api",status:"active",
  calendarId:"primary",clientId:"google-client-id",secretRef:"google-calendar/account_1/conn_1/abcdefghijklmnop",
  clientSecret:"must-not-be-returned"}]]));
 const value=await f.loadActiveConnection({accountId,connectionId});
 assert.equal(value.status,"active");assert.equal(value.clientSecret,undefined);
});

test("rejects inactive or cross-account Calendar connections",async()=>{
 const f=fixture(new Map([[connectionPath,{accountId:"account_2",connectionId,provider:"google_calendar_api",status:"active",
  calendarId:"primary",clientId:"id",secretRef:"google-calendar/account_1/conn_1/abcdefghijklmnop"}]]));
 await assert.rejects(()=>f.loadActiveConnection({accountId,connectionId}),{code:"failed-precondition"});
});

test("loads current shift revision and status for stale-job suppression",async()=>{
 const f=fixture(new Map([[shiftPath,{accountId,status:"deleted",revision:3}]]));
 assert.deepEqual(await f.loadCurrentShiftState({accountId,shiftId}),{status:"deleted",revision:3});
});

test("returns null for missing shift and rejects malformed revision",async()=>{
 const f=fixture(new Map([[shiftPath,{accountId,status:"active",revision:0}]]));
 await assert.rejects(()=>f.loadCurrentShiftState({accountId,shiftId}),{code:"failed-precondition"});
 assert.equal(await f.loadCurrentShiftState({accountId,shiftId:"missing"}),null);
});
