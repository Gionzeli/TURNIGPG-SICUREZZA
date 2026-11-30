import test from 'node:test';
import assert from 'node:assert/strict';
import { createMailboxTokenLifecycleCoordinator as createCoordinator } from '../src/membership/mailbox-token-lifecycle-coordinator.js';

const testLeaseService = {
 acquire: async () => ({ ownerId: 'test_owner_identifier_123', fencingToken: 1, expiresAt: 200000 }),
 renew: async ({ lease }) => ({ ...lease, expiresAt: 300000 }),
 release: async () => true
};
function createMailboxTokenLifecycleCoordinator(options) {
 return createCoordinator({ leaseService: testLeaseService, allowUnjournaledOperations: true, ...options });
}

test('coordinator refuses construction without distributed lease service', () => {
 assert.throws(() => createCoordinator({
  vault: { loadSecret: async () => ({}), storeSecret: async () => {} },
  refreshService: { refresh: async () => ({}) }
 }), TypeError);
});


test('coordinator requires a durable operation journal by default', () => {
 assert.throws(() => createCoordinator({
  vault: { loadSecret: async () => expired, storeSecret: async () => {} },
  refreshService: { refresh: async () => ({}) },
  leaseService: testLeaseService
 }), /Mailbox token lifecycle dependencies are required/);
});

const expired = { accessToken: 'synthetic-old-access-token', refreshToken: 'synthetic-refresh-token', expiresAt: 0, version: 'v1', scopes: ['Mail.Read'] };

test('returns current token when expiry is outside refresh skew', async () => {
 const coordinator = createMailboxTokenLifecycleCoordinator({
  vault: { loadSecret: async () => ({ ...expired, expiresAt: 5000000 }), storeSecret: async () => {} },
  refreshService: { refresh: async () => { throw new Error('should not refresh'); } }, now: () => 1000
 });
 const result = await coordinator.ensureFresh({ accountId:'acct', connectionId:'conn', provider:'gmail_api', secretRef:'opaque', clientId:'client-id-12345', clientSecret:'secret' });
 assert.equal(result.status,'active'); assert.equal(result.refreshed,false);
});

test('refreshes expired token and retains refresh token if provider omits rotation', async () => {
 let stored;
 const coordinator = createMailboxTokenLifecycleCoordinator({
  vault: { loadSecret: async () => expired, storeSecret: async ({secretRef,secretMaterial,expectedVersion}) => { stored={secretRef,secretMaterial,expectedVersion}; } },
  refreshService: { refresh: async () => ({ accessToken:'synthetic-new-access-token', refreshToken:null, expiresInSeconds:3600, scope:'Mail.Read' }) },
  now: () => 10000
 });
 const result = await coordinator.ensureFresh({accountId:'acct',connectionId:'conn',provider:'microsoft_graph',secretRef:'opaque',clientId:'client-id-12345',clientSecret:'secret',tenant:'organizations'});
 assert.equal(result.refreshed,true); assert.equal(stored.secretRef,'opaque'); assert.equal(stored.expectedVersion,'v1');
 assert.equal(stored.secretMaterial.refreshToken,expired.refreshToken);
 assert.equal(stored.secretMaterial.expiresAt,3610000);
});

test('deduplicates concurrent refreshes within one process', async () => {
 let refreshes=0, writes=0;
 const coordinator = createMailboxTokenLifecycleCoordinator({
  vault:{loadSecret:async()=>expired,storeSecret:async()=>{writes++;}},
  refreshService:{refresh:async()=>{refreshes++; await new Promise(resolve=>setImmediate(resolve)); return {accessToken:'synthetic-new-access-token',refreshToken:'synthetic-new-refresh-token',expiresInSeconds:3600,scope:'scope'};}},
  now:()=>5000
 });
 const args={accountId:'a',connectionId:'c',provider:'gmail_api',secretRef:'r',clientId:'client-id-12345',clientSecret:'secret'};
 const [a,b]=await Promise.all([coordinator.ensureFresh(args),coordinator.ensureFresh(args)]);
 assert.equal(refreshes,1); assert.equal(writes,1); assert.equal(a.refreshed,true); assert.deepEqual(a,b);
});

test('fails closed without refresh token and masks vault errors', async () => {
 const noRefresh=createMailboxTokenLifecycleCoordinator({vault:{loadSecret:async()=>({accessToken:'synthetic-access-token',expiresAt:0}),storeSecret:async()=>{}},refreshService:{refresh:async()=>{}},now:()=>1});
 await assert.rejects(()=>noRefresh.ensureFresh({accountId:'a',connectionId:'c',provider:'gmail_api',secretRef:'r',clientId:'client-id-12345',clientSecret:'secret'}),{code:'reauth-required'});
 const vaultFail=createMailboxTokenLifecycleCoordinator({vault:{loadSecret:async()=>{throw new Error('sensitive');},storeSecret:async()=>{}},refreshService:{refresh:async()=>{}},now:()=>1});
 await assert.rejects(()=>vaultFail.ensureFresh({accountId:'a',connectionId:'c',provider:'gmail_api',secretRef:'r',clientId:'client-id-12345',clientSecret:'secret'}),/Mailbox credential unavailable/);
});

test('uses distributed lease before refresh and renews before persisting rotated credentials',async()=>{
 const events=[];
 const coordinator=createMailboxTokenLifecycleCoordinator({
  vault:{loadSecret:async()=>expired,storeSecret:async args=>{events.push(['store',args.expectedVersion,args.leaseProof]);}},
  refreshService:{refresh:async()=>{events.push(['refresh']);return {accessToken:'synthetic-new-access-token',refreshToken:'synthetic-new-refresh-token',expiresInSeconds:3600};}},
  leaseService:{
   acquire:async args=>{events.push(['acquire',args.ttlMs]);return {ownerId:'owner_identifier_123',fencingToken:4,expiresAt:200000};},
   renew:async args=>{events.push(['renew',args.lease.fencingToken]);return {...args.lease,expiresAt:300000};},
   release:async args=>{events.push(['release',args.lease.fencingToken]);return true;}
  },
  now:()=>5000
 });
 const result=await coordinator.ensureFresh({accountId:'acct',connectionId:'conn',provider:'gmail_api',secretRef:'opaque',clientId:'client-id-12345',clientSecret:'secret'});
 assert.equal(result.refreshed,true);
 assert.deepEqual(events.map(x=>x[0]),['acquire','refresh','renew','store','release']);
 assert.deepEqual(events.find(x=>x[0]==='store')[2],{ownerId:'owner_identifier_123',fencingToken:4});
});

test('does not persist refreshed credentials when revocation invalidates the lease before commit',async()=>{
 let writes=0, releases=0;
 const coordinator=createMailboxTokenLifecycleCoordinator({
  vault:{loadSecret:async()=>expired,storeSecret:async()=>{writes++;}},
  refreshService:{refresh:async()=>({accessToken:'synthetic-new-access-token',refreshToken:'synthetic-new-refresh-token',expiresInSeconds:3600})},
  leaseService:{
   acquire:async()=>({ownerId:'owner_identifier_revocation',fencingToken:7,expiresAt:200000}),
   renew:async()=>{const error=new Error('revocation gate set');error.code='lease-lost';throw error;},
   release:async()=>{releases++;return true;}
  },
  now:()=>5000
 });
 await assert.rejects(()=>coordinator.ensureFresh({
  accountId:'acct',connectionId:'conn',provider:'gmail_api',secretRef:'opaque',
  clientId:'client-id-12345',clientSecret:'secret'
 }),{code:'unavailable'});
 assert.equal(writes,0);
 assert.equal(releases,1);
});

test('fails closed on invalid or overflowing token lifecycle clocks before vault access', async () => {
  for (const clock of [() => Number.NaN, () => -1, () => Number.MAX_SAFE_INTEGER]) {
    let reads = 0, refreshes = 0, writes = 0;
    const coordinator = createMailboxTokenLifecycleCoordinator({
      vault: {
        loadSecret: async () => { reads++; return expired; },
        storeSecret: async () => { writes++; }
      },
      refreshService: { refresh: async () => { refreshes++; return {
        accessToken: 'synthetic-new-access-token', refreshToken: 'synthetic-new-refresh-token', expiresInSeconds: 3600
      }; } },
      now: clock
    });
    await assert.rejects(() => coordinator.ensureFresh({
      accountId: 'acct', connectionId: 'conn', provider: 'gmail_api', secretRef: 'opaque',
      clientId: 'client-id-12345', clientSecret: 'secret'
    }), { code: 'unavailable' });
    assert.equal(reads, 0);
    assert.equal(refreshes, 0);
    assert.equal(writes, 0);
  }
});

test('rechecks freshness after a slow vault read instead of using a stale initial clock', async () => {
  let clockReads = 0, refreshes = 0;
  const coordinator = createMailboxTokenLifecycleCoordinator({
    vault: {
      loadSecret: async () => ({ ...expired, expiresAt: 301001 }),
      storeSecret: async () => {}
    },
    refreshService: { refresh: async () => { refreshes++; return {
      accessToken: 'synthetic-new-access-token', refreshToken: null, expiresInSeconds: 3600
    }; } },
    now: () => (++clockReads === 1 ? 1000 : 2000)
  });
  const result = await coordinator.ensureFresh({
    accountId: 'acct', connectionId: 'conn', provider: 'gmail_api', secretRef: 'opaque',
    clientId: 'client-id-12345', clientSecret: 'secret'
  });
  assert.equal(result.refreshed, true);
  assert.equal(refreshes, 1);
});

test('does not persist refreshed tokens if the clock becomes invalid after provider response', async () => {
  let clockReads = 0, writes = 0;
  const coordinator = createMailboxTokenLifecycleCoordinator({
    vault: { loadSecret: async () => expired, storeSecret: async () => { writes++; } },
    refreshService: { refresh: async () => ({
      accessToken: 'synthetic-new-access-token', refreshToken: null, expiresInSeconds: 3600
    }) },
    now: () => (++clockReads <= 2 ? 1000 : Number.NaN)
  });
  await assert.rejects(() => coordinator.ensureFresh({
    accountId: 'acct', connectionId: 'conn', provider: 'gmail_api', secretRef: 'opaque',
    clientId: 'client-id-12345', clientSecret: 'secret'
  }), { code: 'unavailable' });
  assert.equal(writes, 0);
});

test('rejects malformed account and connection identifiers before vault access', async () => {
  let reads = 0;
  const coordinator = createMailboxTokenLifecycleCoordinator({
    vault: { loadSecret: async () => { reads++; return expired; }, storeSecret: async () => {} },
    refreshService: { refresh: async () => ({}) }, now: () => 1000
  });
  for (const [accountId, connectionId] of [['bad/id', 'conn'], ['acct', 'bad/id'], ['', 'conn']]) {
    await assert.rejects(() => coordinator.ensureFresh({
      accountId, connectionId, provider: 'gmail_api', secretRef: 'opaque',
      clientId: 'client-id-12345', clientSecret: 'secret'
    }), { code: 'invalid-argument' });
  }
  assert.equal(reads, 0);
});

test('does not share an in-flight token result across different secret references', async () => {
  let releaseRead;
  const readGate = new Promise(resolve => { releaseRead = resolve; });
  let reads = 0;
  const coordinator = createMailboxTokenLifecycleCoordinator({
    vault: { loadSecret: async ({ secretRef }) => {
      reads++;
      if (secretRef === 'opaque-one') await readGate;
      return { ...expired, expiresAt: 5000000 };
    }, storeSecret: async () => {} },
    refreshService: { refresh: async () => ({}) }, now: () => 1000
  });
  const first = coordinator.ensureFresh({
    accountId: 'acct', connectionId: 'conn', provider: 'gmail_api', secretRef: 'opaque-one',
    clientId: 'client-id-12345', clientSecret: 'secret'
  });
  await new Promise(resolve => setImmediate(resolve));
  await assert.rejects(() => coordinator.ensureFresh({
    accountId: 'acct', connectionId: 'conn', provider: 'gmail_api', secretRef: 'opaque-two',
    clientId: 'client-id-12345', clientSecret: 'secret'
  }), { code: 'failed-precondition' });
  releaseRead();
  const result = await first;
  assert.equal(result.refreshed, false);
  assert.equal(reads, 1);
});



test('derives the same durable operation ID from the same persisted token version', async () => {
  const operationIds = [];
  const makeCoordinator = version => createMailboxTokenLifecycleCoordinator({
    vault: {
      loadSecret: async () => ({ ...expired, version }),
      storeSecret: async args => { operationIds.push(args.operationId); }
    },
    refreshService: { refresh: async () => ({
      accessToken: 'synthetic-new-access-token', refreshToken: null, expiresInSeconds: 3600
    }) },
    now: () => 1000
  });
  const args = {
    accountId: 'acct', connectionId: 'conn', provider: 'gmail_api', secretRef: 'opaque',
    clientId: 'client-id-12345', clientSecret: 'secret'
  };
  await makeCoordinator('version-17').ensureFresh(args);
  await makeCoordinator('version-17').ensureFresh(args);
  await makeCoordinator('version-18').ensureFresh(args);
  assert.match(operationIds[0], /^[a-f0-9]{64}$/);
  assert.equal(operationIds[0], operationIds[1]);
  assert.notEqual(operationIds[0], operationIds[2]);
});

test('refuses to refresh when the persisted token version is missing', async () => {
  let writes = 0;
  const coordinator = createMailboxTokenLifecycleCoordinator({
    vault: {
      loadSecret: async () => ({ ...expired, version: undefined }),
      storeSecret: async () => { writes++; }
    },
    refreshService: { refresh: async () => ({
      accessToken: 'synthetic-new-access-token', refreshToken: null, expiresInSeconds: 3600
    }) },
    now: () => 1000
  });
  await assert.rejects(() => coordinator.ensureFresh({
    accountId: 'acct', connectionId: 'conn', provider: 'gmail_api', secretRef: 'opaque',
    clientId: 'client-id-12345', clientSecret: 'secret'
  }), {code: 'unavailable'});
  assert.equal(writes, 0);
});


test('journals the refresh claim before calling the OAuth provider', async () => {
  const events = [];
  const operationJournal = {
    getOrCreateForTokenVersion: async () => '0123456789abcdef0123456789abcdef',
    begin: async value => { events.push(['begin', value.operationId]); },
    claimProviderRefresh: async value => { events.push(['claim', value.operationId]); },
    recordReview: async value => { events.push(['review', value.reason]); }
  };
  const coordinator = createMailboxTokenLifecycleCoordinator({
    operationJournal,
    vault: { loadSecret: async () => expired, storeSecret: async args => { events.push(['store', args.operationId]); } },
    refreshService: { refresh: async () => {
      events.push(['refresh']);
      return {accessToken:'synthetic-new-access-token',refreshToken:'synthetic-new-refresh-token',expiresInSeconds:3600};
    } },
    now: () => 1000
  });
  await coordinator.ensureFresh({
    accountId:'acct',connectionId:'conn',provider:'gmail_api',secretRef:'opaque',
    clientId:'client-id-12345',clientSecret:'secret'
  });
  assert.deepEqual(events.map(event => event[0]), ['begin','claim','refresh','store']);
  assert.equal(events[0][1], events[1][1]);
  assert.equal(events[1][1], events[3][1]);
});

test('quarantines ambiguous OAuth refresh responses before token persistence', async () => {
  const reviews = [];
  const operationJournal = {
    getOrCreateForTokenVersion: async () => '1123456789abcdef0123456789abcdef',
    begin: async () => {},
    claimProviderRefresh: async () => {},
    recordReview: async value => { reviews.push(value); }
  };
  let writes = 0;
  const coordinator = createMailboxTokenLifecycleCoordinator({
    operationJournal,
    vault: { loadSecret: async () => expired, storeSecret: async () => { writes++; } },
    refreshService: { refresh: async () => { throw new Error('synthetic provider timeout'); } },
    now: () => 1000
  });
  await assert.rejects(() => coordinator.ensureFresh({
    accountId:'acct',connectionId:'conn',provider:'gmail_api',secretRef:'opaque',
    clientId:'client-id-12345',clientSecret:'secret'
  }), {code:'reauth-required'});
  assert.equal(writes, 0);
  assert.equal(reviews.length, 1);
  assert.equal(reviews[0].reason, 'refresh_response_ambiguous');
  assert.match(reviews[0].operationId, /^[a-f0-9]{32}$/);
});

test('fails closed before provider refresh if the durable refresh claim cannot be recorded', async () => {
  let refreshes = 0;
  const coordinator = createMailboxTokenLifecycleCoordinator({
    operationJournal: {
      getOrCreateForTokenVersion: async () => '2123456789abcdef0123456789abcdef',
      begin: async () => {},
      claimProviderRefresh: async () => { throw new Error('synthetic transaction uncertainty'); },
      recordReview: async () => {}
    },
    vault: { loadSecret: async () => expired, storeSecret: async () => {} },
    refreshService: { refresh: async () => { refreshes++; return {}; } },
    now: () => 1000
  });
  await assert.rejects(() => coordinator.ensureFresh({
    accountId:'acct',connectionId:'conn',provider:'gmail_api',secretRef:'opaque',
    clientId:'client-id-12345',clientSecret:'secret'
  }), {code:'review-required'});
  assert.equal(refreshes, 0);
});


test('classifies a previously claimed refresh operation as interrupted on retry', async () => {
  const reviews = [];
  const coordinator = createMailboxTokenLifecycleCoordinator({
    operationJournal: {
      getOrCreateForTokenVersion: async () => '3123456789abcdef0123456789abcdef',
      begin: async () => {},
      claimProviderRefresh: async () => { const error = new Error('already claimed'); error.code = 'failed-precondition'; throw error; },
      recordReview: async value => { reviews.push(value); }
    },
    vault: { loadSecret: async () => expired, storeSecret: async () => {} },
    refreshService: { refresh: async () => { throw new Error('must not refresh again'); } },
    now: () => 1000
  });
  await assert.rejects(() => coordinator.ensureFresh({
    accountId:'acct',connectionId:'conn',provider:'gmail_api',secretRef:'opaque',
    clientId:'client-id-12345',clientSecret:'secret'
  }), {code:'review-required'});
  assert.equal(reviews[0].reason, 'operation_interrupted');
});


test('derives a valid fallback operation ID when the optional journal is absent', async () => {
 let storedOperationId;
 const coordinator=createMailboxTokenLifecycleCoordinator({
  vault:{loadSecret:async()=>expired,storeSecret:async args=>{storedOperationId=args.operationId;}},
  refreshService:{refresh:async()=>({accessToken:'synthetic-new-access-token',refreshToken:'synthetic-new-refresh-token',expiresInSeconds:3600})},
  now:()=>1000
 });
 await coordinator.ensureFresh({
  accountId:'acct',connectionId:'conn',provider:'gmail_api',secretRef:'opaque',
  clientId:'client-id-12345',clientSecret:'secret'
 });
 assert.match(storedOperationId,/^[a-f0-9]{64}$/);
});
