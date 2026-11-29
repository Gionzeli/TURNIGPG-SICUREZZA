import test from 'node:test';
import assert from 'node:assert/strict';
import { createMailboxTokenFirestoreLeaseService } from '../src/membership/mailbox-token-firestore-lease-service.js';

function fixture() {
  let record=null, connectionRecord=null, clock=10_000, owner=0, queue=Promise.resolve();
  const ref={get:async()=>({exists:record!==null,data:()=>record||{}})};
  const connectionRef={get:async()=>({exists:connectionRecord!==null,data:()=>connectionRecord||{}})};
  const firestore={runTransaction:async callback=>{
    const run=queue.then(async()=>{
      const pending=[];
      const tx={
        get:async target=>target===connectionRef
          ? {exists:connectionRecord!==null,data:()=>connectionRecord||{}}
          : {exists:record!==null,data:()=>record||{}},
        create:(target,value)=>pending.push(['create',target,value]),
        update:(target,value)=>pending.push(['update',target,value])
      };
      const result=await callback(tx);
      for(const [kind,target,value] of pending) {
        const previous=target===connectionRef?connectionRecord:record;
        const next=kind==='create'?{...value}:{...previous,...value};
        if(target===connectionRef) connectionRecord=next;
        else record=next;
      }
      return result;
    });
    queue=run.catch(()=>{});
    return run;
  }};
  const service=createMailboxTokenFirestoreLeaseService({
    firestore,leaseRefForConnection:()=>ref,connectionRefForConnection:()=>connectionRef,now:()=>clock,
    createOwnerId:()=>('owner_identifier_'+(++owner))
  });
  return {service,advance:ms=>{clock+=ms;},set record(value){record=value;},get record(){return record;},set connection(value){connectionRecord=value;},get connection(){return connectionRecord;}};
}

const scope={accountId:'account_1',connectionId:'connection_1'};
test('only one active owner acquires a mailbox lease; fencing increases after expiry',async()=>{
 const f=fixture();
 const first=await f.service.acquire({...scope,ttlMs:5000});
 await assert.rejects(()=>f.service.acquire({...scope,ttlMs:5000}),{code:'lease-held'});
 f.advance(5001);
 const second=await f.service.acquire({...scope,ttlMs:5000});
 assert.equal(second.fencingToken,first.fencingToken+1);
 assert.equal(await f.service.release({...scope,lease:first}),false);
 assert.equal(f.record.ownerId,second.ownerId);
});

test('renews only the current unexpired fencing token',async()=>{
 const f=fixture();
 const lease=await f.service.acquire({...scope,ttlMs:5000});
 f.advance(1000);
 const renewed=await f.service.renew({...scope,lease,ttlMs:7000});
 assert.equal(renewed.expiresAt,18000);
 assert.equal(f.record.expiresAt,18000);
 await assert.rejects(()=>f.service.renew({...scope,lease:{...lease,fencingToken:99}}),{code:'lease-lost'});
});

test('release is owner- and fencing-token-scoped',async()=>{
 const f=fixture();
 const lease=await f.service.acquire({...scope});
 assert.equal(await f.service.release({...scope,lease:{...lease,ownerId:'another_owner_identifier'}}),false);
 assert.equal(await f.service.release({...scope,lease}),true);
 assert.equal(f.record.ownerId,null);
});

test('validates scope and bounded lease duration',async()=>{
 const f=fixture();
 await assert.rejects(()=>f.service.acquire({accountId:'../bad',connectionId:'conn'}),{code:'invalid-argument'});
 await assert.rejects(()=>f.service.acquire({...scope,ttlMs:999999}),{code:'invalid-argument'});
});


test('rejects malformed persisted lease state instead of resetting fencing',async()=>{
 let record={ownerId:null,fencingToken:-1,expiresAt:0};
 const ref={get:async()=>({exists:true,data:()=>record})};
 const firestore={runTransaction:async callback=>callback({
  get:async()=>({exists:true,data:()=>record}),
  update:(_ref,value)=>{record={...record,...value};}
 })};
 const service=createMailboxTokenFirestoreLeaseService({
  firestore,leaseRefForConnection:()=>ref,connectionRefForConnection:()=>({get:async()=>({exists:false,data:()=>({})})}),now:()=>1000,
  createOwnerId:()=> 'owner_identifier_malformed'
 });
 await assert.rejects(()=>service.acquire({...scope}),{code:'unavailable'});
});

test('rejects invalid clock values',async()=>{
 const ref={get:async()=>({exists:false,data:()=>({})})};
 const firestore={runTransaction:async callback=>callback({get:async()=>({exists:false,data:()=>({})}),create:()=>{}})};
 const service=createMailboxTokenFirestoreLeaseService({
  firestore,leaseRefForConnection:()=>ref,connectionRefForConnection:()=>({get:async()=>({exists:false,data:()=>({})})}),now:()=>Number.NaN,
  createOwnerId:()=> 'owner_identifier_clock'
 });
 await assert.rejects(()=>service.acquire({...scope}),{code:'unavailable'});
});

test('disable atomically fences active refresh and blocks acquire and renew',async()=>{
 const f=fixture();
 const lease=await f.service.acquire({...scope,ttlMs:5000});
 const disabled=await f.service.disable(scope);
 assert.equal(disabled.status,'revocation_pending');
 assert.equal(f.record.revocationPending,true);
 await assert.rejects(()=>f.service.acquire({...scope}),{code:'failed-precondition'});
 await assert.rejects(()=>f.service.renew({...scope,lease}),{code:'lease-lost'});
 assert.equal(await f.service.release({...scope,lease}),true);
 assert.equal(f.record.revocationPending,true);
});

test('disable creates a permanent fail-closed gate when no lease record exists',async()=>{
 const f=fixture();
 await f.service.disable(scope);
 assert.equal(f.record.revocationPending,true);
 assert.equal(f.record.fencingToken,0);
 await assert.rejects(()=>f.service.acquire({...scope}),{code:'failed-precondition'});
});


test('cleanup gate assertion succeeds only after durable revocation disable',async()=>{
 const f=fixture();
 await assert.rejects(()=>f.service.assertRevocationPending(scope),{code:'failed-precondition'});
 await f.service.disable(scope);
 assert.deepEqual(await f.service.assertRevocationPending(scope),{status:'revocation_pending'});
});


test('cleanup gate assertion rejects malformed persisted fencing and expiry values',async()=>{
 const f=fixture();
 f.record={ownerId:null,fencingToken:-1,expiresAt:0,revocationPending:true};
 await assert.rejects(()=>f.service.assertRevocationPending(scope),{code:'failed-precondition'});
 f.record={ownerId:null,fencingToken:0,expiresAt:-1,revocationPending:true};
 await assert.rejects(()=>f.service.assertRevocationPending(scope),{code:'failed-precondition'});
 f.record={ownerId:null,fencingToken:0,expiresAt:0,revocationPending:true};
 assert.deepEqual(await f.service.assertRevocationPending(scope),{status:'revocation_pending'});
});


test('cleanup gate assertion fails closed when Firestore read is unavailable',async()=>{
 const ref={get:async()=>{throw new Error('synthetic firestore outage');}};
 const service=createMailboxTokenFirestoreLeaseService({
  firestore:{runTransaction:async()=>{throw new Error('not used');}},
  leaseRefForConnection:()=>ref,connectionRefForConnection:()=>({get:async()=>({exists:false,data:()=>({})})}),now:()=>1000
 });
 await assert.rejects(()=>service.assertRevocationPending(scope),error=>{
  assert.equal(error.code,'unavailable');
  assert.equal(error.message,'Mailbox revocation gate could not be verified.');
  return true;
 });
});


test('acquire and disable reject negative persisted lease expiry',async()=>{
 const f=fixture();
 f.record={ownerId:null,fencingToken:0,expiresAt:-1};
 await assert.rejects(()=>f.service.acquire({...scope}),{code:'unavailable'});
 await assert.rejects(()=>f.service.disable(scope),{code:'unavailable'});
 assert.equal(f.record.expiresAt,-1);
});


test('acquire and disable reject a malformed persisted revocation marker',async()=>{
 const acquireFixture=fixture();
 acquireFixture.record={ownerId:null,fencingToken:0,expiresAt:0,revocationPending:'false'};
 await assert.rejects(()=>acquireFixture.service.acquire({...scope}),{code:'unavailable'});
 const disableFixture=fixture();
 disableFixture.record={ownerId:null,fencingToken:0,expiresAt:0,revocationPending:'false'};
 await assert.rejects(()=>disableFixture.service.disable(scope),{code:'unavailable'});
 assert.equal(disableFixture.record.revocationPending,'false');
});

test('renew rejects a malformed persisted revocation marker',async()=>{
 const f=fixture();
 const lease=await f.service.acquire({...scope});
 f.record={...f.record,revocationPending:'false'};
 await assert.rejects(()=>f.service.renew({...scope,lease}),{code:'lease-lost'});
});


test('renew rejects corrupted persisted fencing, expiry, and owner fields', async () => {
  for (const patch of [
    { fencingToken: -1 },
    { fencingToken: Number.MAX_SAFE_INTEGER + 1 },
    { expiresAt: -1 },
    { expiresAt: Number.NaN },
    { ownerId: 'malformed owner' }
  ]) {
    const f = fixture();
    const lease = await f.service.acquire({...scope});
    f.record = {...f.record, ...patch};
    await assert.rejects(() => f.service.renew({...scope, lease}), {code:'lease-lost'});
  }
});

test('release does not mutate malformed persisted lease state', async () => {
  for (const patch of [
    { fencingToken: -1 },
    { fencingToken: Number.MAX_SAFE_INTEGER + 1 },
    { expiresAt: -1 },
    { expiresAt: Number.NaN },
    { ownerId: 'malformed owner' },
    { revocationPending: 'false' }
  ]) {
    const f = fixture();
    const lease = await f.service.acquire({...scope});
    f.record = {...f.record, ...patch};
    const before = {...f.record};
    assert.equal(await f.service.release({...scope, lease}), false);
    assert.deepEqual(f.record, before);
  }
});

test('renew and release reject malformed lease proofs before transaction', async () => {
  const f = fixture();
  await assert.rejects(() => f.service.renew({
    ...scope, lease:{ownerId:'bad owner',fencingToken:1}
  }), {code:'invalid-argument'});
  assert.equal(await f.service.release({
    ...scope, lease:{ownerId:'bad owner',fencingToken:1}
  }), false);
});


test('cleanup gate refuses deletion while connection metadata remains active',async()=>{
 const f=fixture();
 f.connection={status:'active'};
 await f.service.disable(scope);
 await assert.rejects(()=>f.service.assertRevocationPending(scope),{code:'failed-precondition'});
 f.connection={status:'revocation_pending'};
 assert.deepEqual(await f.service.assertRevocationPending(scope),{status:'revocation_pending'});
 f.connection={status:'revoked'};
 assert.deepEqual(await f.service.assertRevocationPending(scope),{status:'revocation_pending'});
});

test('cleanup gate rejects unknown connection metadata states',async()=>{
 const f=fixture();
 f.connection={status:'unexpected'};
 await f.service.disable(scope);
 await assert.rejects(()=>f.service.assertRevocationPending(scope),{code:'failed-precondition'});
});


test('failed setup reconciliation atomically marks active connection and refresh lease pending', async () => {
 const f=fixture();
 f.connection={
  accountId:scope.accountId,connectionId:scope.connectionId,status:'active',
  credentialSecretRef:'mailbox/account_1/connection_1/syntheticopaqueid123'
 };
 const lease=await f.service.acquire({...scope,ttlMs:5000});
 const result=await f.service.reconcileSetupFailure({
  ...scope,secretRef:f.connection.credentialSecretRef
 });
 assert.deepEqual(result,{status:'revocation_pending'});
 assert.equal(f.connection.status,'revocation_pending');
 assert.equal(f.record.revocationPending,true);
 assert.equal(f.record.ownerId,lease.ownerId);
 assert.equal(f.record.fencingToken,lease.fencingToken);
 await assert.rejects(()=>f.service.renew({...scope,lease}),{code:'lease-lost'});
 assert.deepEqual(await f.service.assertRevocationPending(scope),{status:'revocation_pending'});
});

test('failed setup reconciliation refuses mismatched credential reference without changing metadata or lease', async () => {
 const f=fixture();
 f.connection={
  accountId:scope.accountId,connectionId:scope.connectionId,status:'active',
  credentialSecretRef:'mailbox/account_1/connection_1/syntheticopaqueid123'
 };
 const lease=await f.service.acquire({...scope,ttlMs:5000});
 const beforeConnection={...f.connection}, beforeLease={...f.record};
 await assert.rejects(()=>f.service.reconcileSetupFailure({
  ...scope,secretRef:'mailbox/account_1/connection_1/anotheropaqueid123'
 }),{code:'failed-precondition'});
 assert.deepEqual(f.connection,beforeConnection);
 assert.deepEqual(f.record,beforeLease);
 assert.equal(f.record.ownerId,lease.ownerId);
});

test('failed setup reconciliation creates a durable lease gate if connection metadata is absent', async () => {
 const f=fixture();
 const result=await f.service.reconcileSetupFailure({
  ...scope,secretRef:'mailbox/account_1/connection_1/syntheticopaqueid123'
 });
 assert.deepEqual(result,{status:'revocation_pending'});
 assert.equal(f.record.revocationPending,true);
 assert.equal(f.record.fencingToken,0);
 assert.deepEqual(await f.service.assertRevocationPending(scope),{status:'revocation_pending'});
});
