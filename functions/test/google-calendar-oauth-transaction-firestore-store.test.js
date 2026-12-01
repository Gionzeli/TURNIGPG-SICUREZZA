import test from "node:test";
import assert from "node:assert/strict";
import { createGoogleCalendarOAuthTransactionFirestoreStore } from "../src/membership/google-calendar-oauth-transaction-firestore-store.js";

function fixture() {
  const docs=new Map();
  const firestore={
    doc:path=>({path}),
    runTransaction:async callback=>{
      const writes=[];
      const tx={
        get:async ref=>({exists:docs.has(ref.path),data:()=>docs.get(ref.path)}),
        create:(ref,value)=>writes.push(["create",ref,value]),
        delete:ref=>writes.push(["delete",ref])
      };
      const result=await callback(tx);
      for(const [kind,ref,value] of writes) {
        if(kind==="create") {
          if(docs.has(ref.path)) throw new Error("already exists");
          docs.set(ref.path,value);
        } else docs.delete(ref.path);
      }
      return result;
    }
  };
  return {store:createGoogleCalendarOAuthTransactionFirestoreStore({firestore,now:()=>1000}),docs};
}
const stateHash="a".repeat(64);
const transaction={
  stateHash,accountId:"account_1",actorUid:"member_1",provider:"google_calendar_api",
  verifier:"v".repeat(43),createdAt:500,expiresAt:2000,used:false
};

test("stores Calendar PKCE transaction in a fixed server-only namespace and consumes once",async()=>{
  const f=fixture();
  await f.store.saveTransaction({stateHash,transaction});
  assert.equal(f.docs.has("googleCalendarOAuthTransactions/"+stateHash),true);
  const consumed=await f.store.consumeTransaction({stateHash});
  assert.equal(consumed.accountId,"account_1");
  assert.equal(consumed.verifier,"v".repeat(43));
  assert.equal(f.docs.has("googleCalendarOAuthTransactions/"+stateHash),false);
  assert.equal(await f.store.consumeTransaction({stateHash}),null);
});

test("rejects malformed or non-Calendar transaction writes",async()=>{
  const f=fixture();
  await assert.rejects(()=>f.store.saveTransaction({stateHash,transaction:{...transaction,provider:"gmail_api"}}),{code:"invalid-argument"});
  await assert.rejects(()=>f.store.saveTransaction({stateHash:"bad",transaction}),{code:"invalid-argument"});
  assert.equal(f.docs.size,0);
});

test("expired and malformed transactions are deleted and never returned",async()=>{
  const f=fixture();
  await f.store.saveTransaction({stateHash,transaction});
  const expired=createGoogleCalendarOAuthTransactionFirestoreStore({
    firestore:{
      doc:path=>({path}),
      runTransaction:async callback=>{
        const ref={path:"googleCalendarOAuthTransactions/"+stateHash};
        const tx={get:async()=>({exists:true,data:()=>({...transaction,expiresAt:999})}),delete:()=>{f.docs.delete(ref.path);}};
        return callback(tx);
      }
    },now:()=>1000
  });
  assert.equal(await expired.consumeTransaction({stateHash}),null);
});
