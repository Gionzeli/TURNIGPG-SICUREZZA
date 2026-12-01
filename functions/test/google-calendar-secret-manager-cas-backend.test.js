import test from 'node:test';
import assert from 'node:assert/strict';
import { createGoogleCalendarSecretManagerTokenCasBackend } from '../src/membership/google-calendar-secret-manager-cas-backend.js';

function fixture() {
  const versions = new Map([['1', { accessToken:'synthetic-access-token-0001', refreshToken:'synthetic-refresh-token-0001', expiresAt:900000 }]]);
  let activeVersion = '1';
  let nextVersion = 2;
  const secretManager = {
    accessSecretVersion: async ({name}) => {
      const version = name.split('/').at(-1);
      const payload = versions.get(version);
      if (!payload) throw new Error('not found');
      return [{payload:{data:Buffer.from(JSON.stringify(payload))}}];
    },
    addSecretVersion: async ({parent,payload}) => {
      const version = String(nextVersion++);
      versions.set(version, JSON.parse(Buffer.from(payload.data).toString('utf8')));
      return [{name: parent + '/versions/' + version}];
    },
    destroySecretVersion: async ({name}) => { versions.delete(name.split('/').at(-1)); }
  };
  const pointerRef = {
    get: async () => ({exists:true,data:()=>({version:activeVersion})})
  };
  const lease = {ownerId:'synthetic_owner_identifier',fencingToken:3,expiresAt:50000};
  const leaseRef = {get:async()=>({exists:true,data:()=>lease})};
  const firestore = {
    runTransaction: async callback => {
      const pending=[];
      const transaction = {
        get: async ref => ref.get(),
        update: (ref, value) => pending.push(value)
      };
      await callback(transaction);
      if (pending.length) activeVersion = pending[0].version;
    }
  };
  const backend = createGoogleCalendarSecretManagerTokenCasBackend({allowUnjournaledOperations:true,
    secretManager, firestore,
    secretNameForRef: () => 'projects/test-project/secrets/google-calendar-test',
    pointerRefForRef: () => pointerRef,
    leaseRefForConnection: () => leaseRef,
    now: () => 10_000
  });
  return {backend,versions,lease,get activeVersion(){return activeVersion;}};
}

const ref='google-calendar/account_1/conn_1/abcdefghijklmnop';
test('reads Secret Manager version selected by Firestore pointer and advances pointer with CAS',async()=>{
  const f=fixture();
  const first=await f.backend.readSecret({secretRef:ref});
  assert.equal(first.version,'1');
  const next=await f.backend.replaceSecret({
    secretRef:ref,
    payload:{accessToken:'synthetic-access-token-0002',refreshToken:'synthetic-refresh-token-0002',expiresAt:990000},
    expectedVersion:'1',leaseProof:{ownerId:f.lease.ownerId,fencingToken:f.lease.fencingToken}
  });
  assert.equal(next.version,'2');
  assert.equal(f.activeVersion,'2');
  assert.equal((await f.backend.readSecret({secretRef:ref})).payload.accessToken,'synthetic-access-token-0002');
});

test('rejects stale pointer writers without moving the active pointer',async()=>{
  const f=fixture();
  await f.backend.replaceSecret({
    secretRef:ref,
    payload:{accessToken:'synthetic-access-token-0002',refreshToken:'synthetic-refresh-token-0002',expiresAt:990000},
    expectedVersion:'1',leaseProof:{ownerId:f.lease.ownerId,fencingToken:f.lease.fencingToken}
  });
  await assert.rejects(()=>f.backend.replaceSecret({
    secretRef:ref,
    payload:{accessToken:'synthetic-access-token-0003',refreshToken:'synthetic-refresh-token-0003',expiresAt:999000},
    expectedVersion:'1',leaseProof:{ownerId:f.lease.ownerId,fencingToken:f.lease.fencingToken}
  }),{code:'conflict'});
  assert.equal(f.activeVersion,'2');
  // A definitive CAS conflict destroys the unreferenced immutable version.
  assert.equal(f.versions.size,2);
  assert.equal(f.activeVersion,'2');
});

test('rejects malformed references and untrusted resource mappings',async()=>{
  const f=fixture();
  await assert.rejects(()=>f.backend.readSecret({secretRef:'../../secret'}),/secret backend read failed/);
  const bad=createGoogleCalendarSecretManagerTokenCasBackend({allowUnjournaledOperations:true,
    secretManager:{accessSecretVersion:async()=>[],addSecretVersion:async()=>[],destroySecretVersion:async()=>{}},
    firestore:{runTransaction:async()=>{}},
    secretNameForRef:()=> 'https://attacker.invalid/secret',
    pointerRefForRef:()=>({get:async()=>({})}),
    leaseRefForConnection:()=>({get:async()=>({exists:true,data:()=>({ownerId:'synthetic_owner_identifier',fencingToken:1,expiresAt:50000})})})
  });
  await assert.rejects(()=>bad.replaceSecret({secretRef:ref,payload:{},expectedVersion:'1',leaseProof:{ownerId:'synthetic_owner_identifier',fencingToken:1}}),/invalid trusted resource mapping/);
});

test('fences Secret Manager pointer update against the live Firestore lease in the same transaction',async()=>{
 const versions=new Map([['1',{accessToken:'synthetic-access-token-0001',refreshToken:'synthetic-refresh-token-0001',expiresAt:900000}]]);
 let activeVersion='1';
 let lease={ownerId:'owner_identifier_123',fencingToken:7,expiresAt:50000};
 let clock=10000;
 const pointerRef={get:async()=>({exists:true,data:()=>({version:activeVersion})})};
 const leaseRef={get:async()=>({exists:true,data:()=>lease})};
 const firestore={runTransaction:async callback=>{
  const writes=[];
  const tx={get:async ref=>ref.get(),update:(ref,value)=>writes.push([ref,value])};
  await callback(tx);
  for(const [ref,value] of writes) {
   if(ref===pointerRef) activeVersion=value.version;
   if(ref===leaseRef) lease={...lease,...value};
  }
 }};
 let next=2;
 const secretManager={
  addSecretVersion:async({parent,payload})=>{
   const version=String(next++);
   versions.set(version,JSON.parse(Buffer.from(payload.data).toString('utf8')));
   return [{name:parent+'/versions/'+version}];
  },
  accessSecretVersion:async({name})=>[{payload:{data:Buffer.from(JSON.stringify(versions.get(name.split('/').at(-1))))}}],
  destroySecretVersion:async({name})=>{versions.delete(name.split('/').at(-1));}
 };
 const backend=createGoogleCalendarSecretManagerTokenCasBackend({allowUnjournaledOperations:true,
  secretManager,firestore,now:()=>clock,
  secretNameForRef:()=> 'projects/test-project/secrets/google-calendar-test',
  pointerRefForRef:()=>pointerRef,
  leaseRefForConnection:()=>leaseRef
 });
 const proof={ownerId:lease.ownerId,fencingToken:lease.fencingToken};
 const result=await backend.replaceSecret({
  secretRef:ref,payload:{accessToken:'synthetic-access-token-0002',refreshToken:'synthetic-refresh-token-0002',expiresAt:990000},
  expectedVersion:'1',leaseProof:proof
 });
 assert.equal(result.version,'2');
 assert.equal(activeVersion,'2');
 // A successor takes over the lease; the stale owner's otherwise-current CAS must fail.
 lease={ownerId:'successor_owner_identifier',fencingToken:8,expiresAt:60000};
 await assert.rejects(()=>backend.replaceSecret({
  secretRef:ref,payload:{accessToken:'synthetic-access-token-0003',refreshToken:'synthetic-refresh-token-0003',expiresAt:999000},
  expectedVersion:'2',leaseProof:proof
 }),{code:'conflict'});
 assert.equal(activeVersion,'2');
});


test('requires a trusted Google Calendar lease mapper at construction', () => {
 assert.throws(() => createGoogleCalendarSecretManagerTokenCasBackend({allowUnjournaledOperations:true,
  secretManager:{accessSecretVersion:async()=>[],addSecretVersion:async()=>[],destroySecretVersion:async()=>{}},
  firestore:{runTransaction:async()=>{}},
  secretNameForRef:()=> 'projects/test-project/secrets/x',
  pointerRefForRef:()=>({get:async()=>({})})
 }), /google-calendar lease mapper is required/);
});

test('requires a lease proof for every backend configuration',async()=>{
 const secretManager={accessSecretVersion:async()=>[],addSecretVersion:async()=>[{name:'projects/test-project/secrets/x/versions/2'}],destroySecretVersion:async()=>{}};
 const pointerRef={get:async()=>({exists:true,data:()=>({version:'1'})})};
 const backend=createGoogleCalendarSecretManagerTokenCasBackend({allowUnjournaledOperations:true,
  secretManager,firestore:{runTransaction:async()=>{}},
  secretNameForRef:()=> 'projects/test-project/secrets/x',
  pointerRefForRef:()=>pointerRef,
  leaseRefForConnection:()=>({get:async()=>({exists:true,data:()=>({ownerId:'synthetic_owner_identifier',fencingToken:1,expiresAt:50000})})})
 });
 await assert.rejects(()=>backend.replaceSecret({
  secretRef:ref,payload:{},expectedVersion:'1'
 }),{code:'failed-precondition'});
});


test('retains a new Secret Manager version after an ambiguous Firestore transaction failure',async()=>{
 const versions=new Map();
 let activeVersion='1';
 const pointerRef={get:async()=>({exists:true,data:()=>({version:activeVersion})})};
 const lease={ownerId:'owner_identifier_123',fencingToken:7,expiresAt:50000};
 const leaseRef={get:async()=>({exists:true,data:()=>lease})};
 const secretManager={
  addSecretVersion:async({parent,payload})=>{
   versions.set('2',JSON.parse(Buffer.from(payload.data).toString('utf8')));
   return [{name:parent+'/versions/2'}];
  },
  accessSecretVersion:async()=>[],
  destroySecretVersion:async({name})=>{versions.delete(name.split('/').at(-1));}
 };
 const backend=createGoogleCalendarSecretManagerTokenCasBackend({allowUnjournaledOperations:true,
  secretManager,firestore:{runTransaction:async()=>{throw new Error('synthetic ambiguous firestore outage');}},
  secretNameForRef:()=> 'projects/test-project/secrets/google-calendar-test',
  pointerRefForRef:()=>pointerRef,leaseRefForConnection:()=>leaseRef,now:()=>10000
 });
 await assert.rejects(()=>backend.replaceSecret({
  secretRef:ref,payload:{accessToken:'synthetic-access-token-0002'},expectedVersion:'1',
  leaseProof:{ownerId:lease.ownerId,fencingToken:lease.fencingToken}
 }),/secret pointer update failed/);
 assert.equal(activeVersion,'1');
 assert.equal(versions.has('2'),true,'ambiguous transaction outcome must not destroy potentially active version');
});

test('CAS rejects malformed revocation marker and negative or unsafe lease expiry', async () => {
 for (const patch of [
  {revocationPending:'false'},
  {expiresAt:-1},
  {expiresAt:Number.MAX_SAFE_INTEGER+1}
 ]) {
  let activeVersion='1';
  let lease={ownerId:'owner_identifier_123',fencingToken:7,expiresAt:50000};
  const pointerRef={get:async()=>({exists:true,data:()=>({version:activeVersion})})};
  const leaseRef={get:async()=>({exists:true,data:()=>lease})};
  const firestore={runTransaction:async callback=>{
   const writes=[];
   const tx={get:async ref=>ref.get(),update:(ref,value)=>writes.push([ref,value])};
   await callback(tx);
   for(const [ref,value] of writes) if(ref===pointerRef) activeVersion=value.version;
  }};
  let next=2;
  const secretManager={
   addSecretVersion:async({parent})=>[{name:parent+'/versions/'+(next++)}],
   accessSecretVersion:async()=>[],
   destroySecretVersion:async()=>{}
  };
  const backend=createGoogleCalendarSecretManagerTokenCasBackend({allowUnjournaledOperations:true,
   secretManager,firestore,now:()=>10000,
   secretNameForRef:()=> 'projects/test-project/secrets/google-calendar-test',
   pointerRefForRef:()=>pointerRef,leaseRefForConnection:()=>leaseRef
  });
  lease={...lease,...patch};
  await assert.rejects(()=>backend.replaceSecret({
   secretRef:ref,payload:{accessToken:'synthetic-access-token-0002'},expectedVersion:'1',
   leaseProof:{ownerId:'owner_identifier_123',fencingToken:7}
  }),{code:'conflict'});
  assert.equal(activeVersion,'1');
 }
});


test('retains a Secret Manager version when the create response is malformed', async () => {
 const versions=new Map();
 let destroyed=0;
 const secretManager={
  addSecretVersion:async({payload})=>{
   versions.set('unreported-version',JSON.parse(Buffer.from(payload.data).toString('utf8')));
   // The provider may have created the immutable version even though its
   // response cannot be trusted to identify it for safe cleanup.
   return [{name:'malformed-resource-name'}];
  },
  accessSecretVersion:async()=>[],
  destroySecretVersion:async()=>{destroyed++;}
 };
 const backend=createGoogleCalendarSecretManagerTokenCasBackend({allowUnjournaledOperations:true,
  secretManager,
  firestore:{runTransaction:async()=>{throw new Error('must not reach pointer transaction');}},
  secretNameForRef:()=> 'projects/test-project/secrets/google-calendar-test',
  pointerRefForRef:()=>({get:async()=>({exists:true,data:()=>({version:'1'})})}),
  leaseRefForConnection:()=>({get:async()=>({exists:true,data:()=>({exists:true,ownerId:'owner_identifier_123',fencingToken:7,expiresAt:50000})})}),
  now:()=>10000
 });
 await assert.rejects(()=>backend.replaceSecret({
  secretRef:ref,payload:{accessToken:'synthetic-access-token-0002'},expectedVersion:'1',
  leaseProof:{ownerId:'owner_identifier_123',fencingToken:7}
 }),/secret version creation failed/);
 assert.equal(versions.has('unreported-version'),true);
 assert.equal(destroyed,0,'never destroy a version whose exact provider resource name is unknown');
});


test('preserves a possibly-created version when Secret Manager creation rejects ambiguously', async () => {
 const versions=new Map();
 let destroyed=0;
 let pointerTransactions=0;
 const secretManager={
  addSecretVersion:async({payload})=>{
   versions.set('provider-committed-version',JSON.parse(Buffer.from(payload.data).toString('utf8')));
   // Simulate provider commit followed by a lost response.
   throw new Error('synthetic response lost after provider commit');
  },
  accessSecretVersion:async()=>[],
  destroySecretVersion:async()=>{destroyed++;}
 };
 const backend=createGoogleCalendarSecretManagerTokenCasBackend({allowUnjournaledOperations:true,
  secretManager,
  firestore:{runTransaction:async()=>{pointerTransactions++;}},
  secretNameForRef:()=> 'projects/test-project/secrets/google-calendar-test',
  pointerRefForRef:()=>({get:async()=>({exists:true,data:()=>({version:'1'})})}),
  leaseRefForConnection:()=>({get:async()=>({exists:true,data:()=>({ownerId:'owner_identifier_123',fencingToken:7,expiresAt:50000})})}),
  now:()=>10000
 });
 await assert.rejects(()=>backend.replaceSecret({
  secretRef:ref,payload:{accessToken:'synthetic-access-token-0002'},expectedVersion:'1',
  leaseProof:{ownerId:'owner_identifier_123',fencingToken:7}
 }),/secret version creation failed/);
 assert.equal(versions.has('provider-committed-version'),true);
 assert.equal(destroyed,0,'a provider timeout must never trigger speculative version deletion');
 assert.equal(pointerTransactions,0,'pointer CAS must not run without a verified version resource name');
});


test('rejects malformed or incomplete lease proofs before creating a provider version', async () => {
 for (const leaseProof of [
  {ownerId:'short',fencingToken:1},
  {ownerId:'owner_identifier_123',fencingToken:0},
  {ownerId:'owner_identifier_123',fencingToken:Number.MAX_SAFE_INTEGER+1},
  {ownerId:'owner_identifier_123',fencingToken:1.5},
  null
 ]) {
  let createCalls=0;
  const secretManager={
   addSecretVersion:async()=>{createCalls++;return [{name:'projects/test-project/secrets/x/versions/2'}];},
   accessSecretVersion:async()=>[],
   destroySecretVersion:async()=>{}
  };
  const backend=createGoogleCalendarSecretManagerTokenCasBackend({allowUnjournaledOperations:true,
   secretManager,firestore:{runTransaction:async()=>{}},
   secretNameForRef:()=> 'projects/test-project/secrets/x',
   pointerRefForRef:()=>({get:async()=>({exists:true,data:()=>({version:'1'})})}),
   leaseRefForConnection:()=>({get:async()=>({exists:true,data:()=>({ownerId:'owner_identifier_123',fencingToken:1,expiresAt:50000})})}),
   now:()=>10000
  });
  await assert.rejects(()=>backend.replaceSecret({
   secretRef:ref,payload:{accessToken:'synthetic-access-token-0002'},expectedVersion:'1',leaseProof
  }),/invalid lease proof/);
  assert.equal(createCalls,0,'invalid proof must be rejected before creating a Secret Manager version');
 }
});

test('reports cleanup failure when a definitive CAS conflict cannot destroy its unreferenced version', async () => {
 let activeVersion='1';
 const pointerRef={get:async()=>({exists:true,data:()=>({version:activeVersion})})};
 const lease={ownerId:'owner_identifier_123',fencingToken:7,expiresAt:50000};
 const leaseRef={get:async()=>({exists:true,data:()=>lease})};
 let destroyed=0;
 const secretManager={
  addSecretVersion:async({parent})=>[{name:parent+'/versions/2'}],
  accessSecretVersion:async()=>[],
  destroySecretVersion:async()=>{destroyed++;throw new Error('synthetic provider cleanup outage');}
 };
 const backend=createGoogleCalendarSecretManagerTokenCasBackend({allowUnjournaledOperations:true,
  secretManager,
  firestore:{runTransaction:async callback=>{
   const tx={get:async()=>({exists:true,data:()=>({version:'stale'})}),update:()=>{}};
   await callback(tx);
  }},
  secretNameForRef:()=> 'projects/test-project/secrets/google-calendar-test',
  pointerRefForRef:()=>pointerRef,leaseRefForConnection:()=>leaseRef,now:()=>10000
 });
 await assert.rejects(()=>backend.replaceSecret({
  secretRef:ref,payload:{accessToken:'synthetic-access-token-0002'},expectedVersion:'1',
  leaseProof:{ownerId:lease.ownerId,fencingToken:lease.fencingToken}
 }),{code:'cleanup-failed'});
 assert.equal(destroyed,1);
 assert.equal(activeVersion,'1');
});


test('records journal completion failure after successful cleanup of a definitive conflict', async () => {
 const events=[];
 const operationJournal={
  begin:async()=>{},
  claimProviderWrite:async()=>{},
  complete:async()=>{throw new Error('synthetic completion transaction uncertainty');},
  recordReview:async value=>{events.push(value.reason);}
 };
 let destroyed=0;
 const secretManager={
  addSecretVersion:async({parent})=>[{name:parent+'/versions/2'}],
  accessSecretVersion:async()=>[],
  destroySecretVersion:async()=>{destroyed++;}
 };
 const pointerRef={get:async()=>({exists:true,data:()=>({version:'9'})})};
 const leaseRef={get:async()=>({exists:true,data:()=>({ownerId:'synthetic_owner_identifier',fencingToken:3,expiresAt:50000})})};
 const backend=createGoogleCalendarSecretManagerTokenCasBackend({allowUnjournaledOperations:true,
  secretManager,operationJournal,
  firestore:{runTransaction:async callback=>callback({get:async ref=>ref.get(),update:()=>{}})},
  secretNameForRef:()=> 'projects/test-project/secrets/google-calendar-test',
  pointerRefForRef:()=>pointerRef,
  leaseRefForConnection:()=>leaseRef,
  now:()=>10000
 });
 await assert.rejects(()=>backend.replaceSecret({
  secretRef:ref,payload:{accessToken:'synthetic-access-token-0002'},
  expectedVersion:'1',leaseProof:{ownerId:'synthetic_owner_identifier',fencingToken:3},
  operationId:'0123456789abcdef01234567'
 }),{code:'review-record-failed'});
 assert.equal(destroyed,1);
 assert.deepEqual(events,['journal_completion_failed']);
});


test("rejects unjournaled CAS construction unless explicitly opted into legacy mode", () => {
 const dependencies = {
  secretManager:{accessSecretVersion:async()=>[],addSecretVersion:async()=>[],destroySecretVersion:async()=>{}},
  firestore:{runTransaction:async()=>{}},
  secretNameForRef:()=>"projects/test-project/secrets/google-calendar-test",
  pointerRefForRef:()=>({get:async()=>({exists:true,data:()=>({version:"1"})})}),
  leaseRefForConnection:()=>({get:async()=>({exists:true,data:()=>({exists:true,data:()=>({ownerId:"owner_identifier_123",fencingToken:1,expiresAt:50000})})})})
 };
 assert.throws(() => createGoogleCalendarSecretManagerTokenCasBackend(dependencies), /durable google-calendar vault operation journal is required/);
 assert.doesNotThrow(() => createGoogleCalendarSecretManagerTokenCasBackend({
  ...dependencies, allowUnjournaledOperations:true
 }));
});


test("bootstraps the first immutable version and creates the pointer only under a live Calendar lease",async()=>{
 const versions=new Map(); let pointer=null; let destroyed=0;
 const pointerRef={get:async()=>({exists:pointer!==null,data:()=>pointer||{}})};
 const lease={ownerId:"calendar_owner_identifier",fencingToken:9,expiresAt:50000,revocationPending:false};
 const leaseRef={get:async()=>({exists:true,data:()=>lease})};
 const firestore={runTransaction:async callback=>{
  const writes=[];
  const tx={get:async ref=>ref===pointerRef?pointerRef.get():leaseRef.get(),
   create:(ref,value)=>writes.push([ref,value]),update:()=>{}};
  await callback(tx);
  for(const [ref,value] of writes) if(ref===pointerRef) pointer=value;
 }};
 const secretManager={
  addSecretVersion:async({parent,payload})=>{const version="1";versions.set(version,JSON.parse(Buffer.from(payload.data).toString("utf8")));return [{name:parent+"/versions/"+version}];},
  accessSecretVersion:async({name})=>[{payload:{data:Buffer.from(JSON.stringify(versions.get(name.split("/").at(-1))))}}],
  destroySecretVersion:async({name})=>{destroyed++;versions.delete(name.split("/").at(-1));}
 };
 const backend=createGoogleCalendarSecretManagerTokenCasBackend({allowUnjournaledOperations:true,
  secretManager,firestore,secretNameForRef:()=>"projects/test-project/secrets/calendar-bootstrap",
  pointerRefForRef:()=>pointerRef,leaseRefForConnection:()=>leaseRef,now:()=>10000});
 const result=await backend.createSecret({secretRef:ref,payload:{provider:"google_calendar_api",accessToken:"synthetic-calendar-access-token"},
  leaseProof:{ownerId:lease.ownerId,fencingToken:lease.fencingToken}});
 assert.deepEqual(result,{version:"1"});
 assert.deepEqual(pointer,{version:"1",createdAt:10000,provider:"google_calendar_api"});
 assert.equal((await backend.readSecret({secretRef:ref})).payload.accessToken,"synthetic-calendar-access-token");
 assert.equal(destroyed,0);
});

test("bootstrap never replaces an existing pointer and cleans only its definitely orphaned version",async()=>{
 let pointer={version:"4"}; let destroyed=[];
 const pointerRef={get:async()=>({exists:true,data:()=>pointer})};
 const leaseRef={get:async()=>({exists:true,data:()=>({ownerId:"calendar_owner_identifier",fencingToken:2,expiresAt:50000})})};
 const secretManager={
  addSecretVersion:async({parent})=>[{name:parent+"/versions/5"}],
  destroySecretVersion:async({name})=>destroyed.push(name),
  accessSecretVersion:async()=>[]
 };
 const firestore={runTransaction:async callback=>callback({get:async ref=>ref===pointerRef?pointerRef.get():leaseRef.get(),create:()=>{throw new Error("must not create");}})};
 const backend=createGoogleCalendarSecretManagerTokenCasBackend({allowUnjournaledOperations:true,
  secretManager,firestore,secretNameForRef:()=>"projects/test-project/secrets/calendar-bootstrap",
  pointerRefForRef:()=>pointerRef,leaseRefForConnection:()=>leaseRef,now:()=>10000});
 await assert.rejects(()=>backend.createSecret({secretRef:ref,payload:{provider:"google_calendar_api",accessToken:"synthetic-calendar-access-token"},
  leaseProof:{ownerId:"calendar_owner_identifier",fencingToken:2}}),{code:"conflict"});
 assert.deepEqual(pointer,{version:"4"});
 assert.deepEqual(destroyed,["projects/test-project/secrets/calendar-bootstrap/versions/5"]);
});

test("bootstrap retains an ambiguously committed version instead of speculative deletion",async()=>{
 let destroyed=0;
 const pointerRef={get:async()=>({exists:false,data:()=>null})};
 const leaseRef={get:async()=>({exists:true,data:()=>({ownerId:"calendar_owner_identifier",fencingToken:2,expiresAt:50000})})};
 const secretManager={addSecretVersion:async({parent})=>[{name:parent+"/versions/1"}],destroySecretVersion:async()=>{destroyed++;},accessSecretVersion:async()=>[]};
 const backend=createGoogleCalendarSecretManagerTokenCasBackend({allowUnjournaledOperations:true,
  secretManager,firestore:{runTransaction:async()=>{throw new Error("ambiguous commit");}},
  secretNameForRef:()=> "projects/test-project/secrets/calendar-bootstrap",
  pointerRefForRef:()=>pointerRef,leaseRefForConnection:()=>leaseRef,now:()=>10000});
 await assert.rejects(()=>backend.createSecret({secretRef:ref,payload:{provider:"google_calendar_api",accessToken:"synthetic-calendar-access-token"},
  leaseProof:{ownerId:"calendar_owner_identifier",fencingToken:2}}),/pointer creation failed/);
 assert.equal(destroyed,0);
});


test("revocation tombstones the pointer before destroying only its referenced version", async()=>{
 let pointer={version:"7",provider:"google_calendar_api"};
 const pointerRef={get:async()=>({exists:true,data:()=>pointer})};
 const lease={ownerId:null,fencingToken:4,expiresAt:0,revocationPending:true};
 const leaseRef={get:async()=>({exists:true,data:()=>lease})};
 const destroyed=[];
 const secretManager={
  accessSecretVersion:async()=>[],
  addSecretVersion:async()=>[],
  destroySecretVersion:async({name})=>destroyed.push(name)
 };
 const firestore={runTransaction:async callback=>{
  const writes=[];
  const tx={get:async ref=>ref===pointerRef?pointerRef.get():leaseRef.get(),
   update:(ref,value)=>writes.push([ref,value])};
  await callback(tx);
  for(const [ref,value] of writes) if(ref===pointerRef) pointer={...pointer,...value};
 }};
 const backend=createGoogleCalendarSecretManagerTokenCasBackend({allowUnjournaledOperations:true,
  secretManager,firestore,secretNameForRef:()=>"projects/test-project/secrets/calendar",
  pointerRefForRef:()=>pointerRef,leaseRefForConnection:()=>leaseRef,now:()=>10000});
 const result=await backend.revokeSecret({secretRef:ref});
 assert.equal(result.status,"revoked");
 assert.equal(pointer.version,null);
 assert.equal(pointer.provider,"google_calendar_api");
 assert.deepEqual(destroyed,["projects/test-project/secrets/calendar/versions/7"]);
 await assert.rejects(()=>backend.readSecret({secretRef:ref}),/secret backend read failed/);
});

test("revocation refuses an active lease and retains the credential", async()=>{
 let pointer={version:"7",provider:"google_calendar_api"};
 const pointerRef={get:async()=>({exists:true,data:()=>pointer})};
 const leaseRef={get:async()=>({exists:true,data:()=>({ownerId:"calendar_owner_identifier",fencingToken:4,expiresAt:20000,revocationPending:true})})};
 let destroyed=0;
 const backend=createGoogleCalendarSecretManagerTokenCasBackend({allowUnjournaledOperations:true,
  secretManager:{accessSecretVersion:async()=>[],addSecretVersion:async()=>[],destroySecretVersion:async()=>{destroyed++;}},
  firestore:{runTransaction:async callback=>callback({get:async ref=>ref.get(),update:()=>{}})},
  secretNameForRef:()=> "projects/test-project/secrets/calendar",
  pointerRefForRef:()=>pointerRef,leaseRefForConnection:()=>leaseRef,now:()=>10000});
 await assert.rejects(()=>backend.revokeSecret({secretRef:ref}),{code:"lease-held"});
 assert.equal(pointer.version,"7");
 assert.equal(destroyed,0);
});

test("ambiguous revocation transaction never destroys a possibly referenced version", async()=>{
 let destroyed=0;
 const pointerRef={get:async()=>({exists:true,data:()=>({version:"7",provider:"google_calendar_api"})})};
 const leaseRef={get:async()=>({exists:true,data:()=>({ownerId:null,fencingToken:4,expiresAt:0,revocationPending:true})})};
 const backend=createGoogleCalendarSecretManagerTokenCasBackend({allowUnjournaledOperations:true,
  secretManager:{accessSecretVersion:async()=>[],addSecretVersion:async()=>[],destroySecretVersion:async()=>{destroyed++;}},
  firestore:{runTransaction:async()=>{throw new Error("ambiguous Firestore result");}},
  secretNameForRef:()=> "projects/test-project/secrets/calendar",
  pointerRefForRef:()=>pointerRef,leaseRefForConnection:()=>leaseRef,now:()=>10000});
 await assert.rejects(()=>backend.revokeSecret({secretRef:ref}),/outcome is uncertain/);
 assert.equal(destroyed,0);
});


test("retries destruction from the durable tombstone after a provider cleanup outage", async()=>{
 let pointer={version:"8",provider:"google_calendar_api"};
 const pointerRef={get:async()=>({exists:true,data:()=>pointer})};
 const leaseRef={get:async()=>({exists:true,data:()=>({ownerId:null,fencingToken:5,expiresAt:0,revocationPending:true})})};
 let attempts=0;
 const secretManager={
  accessSecretVersion:async()=>[],addSecretVersion:async()=>[],
  destroySecretVersion:async({name})=>{attempts++;if(attempts===1)throw new Error("temporary provider outage");}
 };
 const firestore={runTransaction:async callback=>{
  const writes=[];const tx={get:async ref=>ref===pointerRef?pointerRef.get():leaseRef.get(),
   update:(ref,value)=>writes.push([ref,value])};
  await callback(tx);for(const [ref,value] of writes)if(ref===pointerRef)pointer={...pointer,...value};
 }};
 const backend=createGoogleCalendarSecretManagerTokenCasBackend({allowUnjournaledOperations:true,
  secretManager,firestore,secretNameForRef:()=>"projects/test-project/secrets/calendar",
  pointerRefForRef:()=>pointerRef,leaseRefForConnection:()=>leaseRef,now:()=>10000});
 await assert.rejects(()=>backend.revokeSecret({secretRef:ref}),{code:"cleanup-failed"});
 assert.equal(pointer.version,null);
 assert.equal(pointer.revokedVersion,"8");
 const result=await backend.revokeSecret({secretRef:ref});
 assert.equal(result.status,"revoked");
 assert.equal(result.destroyedVersion,"8");
 assert.equal(attempts,2);
});
