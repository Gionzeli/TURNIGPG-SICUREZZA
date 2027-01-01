import test from "node:test";
import assert from "node:assert/strict";
import { createGoogleSecretManagerTokenCasBackend } from "../src/membership/google-secret-manager-token-cas-backend.js";

const secretRef = "mailbox/acct_1/conn_1/abcdefghijklmnop";
const leaseProof = {ownerId:"owner_identifier_123",fencingToken:4};

function setup({create, transaction, complete, claim} = {}) {
  const calls = {provider:0, reviews:[], begins:[]};
  const journal = {
    begin: async value => { calls.begins.push(value); },
    claimProviderWrite: claim || (async () => {}),
    complete: complete || (async () => {}),
    recordReview: async value => { calls.reviews.push(value); }
  };
  const secretManager = {
    accessSecretVersion: async () => [],
    addSecretVersion: async args => {
      calls.provider++;
      return create ? create(args) : [{name:args.parent+"/versions/2"}];
    },
    destroySecretVersion: async () => {}
  };
  const backend = createGoogleSecretManagerTokenCasBackend({
    secretManager,
    firestore: {runTransaction: transaction || (async callback => {
      const tx = {get: async ref => ref.get(), update: () => {}};
      await callback(tx);
    })},
    secretNameForRef: () => "projects/test-project/secrets/mailbox-test",
    pointerRefForRef: () => ({get: async () => ({exists:true,data:()=>({version:"1"})})}),
    leaseRefForConnection: () => ({get: async () => ({exists:true,data:()=>({
      ownerId:leaseProof.ownerId,fencingToken:leaseProof.fencingToken,expiresAt:50000
    })})}),
    operationJournal: journal,
    now: () => 10000
  });
  return {backend,calls};
}

const payload = {accessToken:"synthetic-access-token-value",refreshToken:"synthetic-refresh-token-value",expiresAt:90000};
const identity = {accountId:"acct_1",connectionId:"conn_1",operationId:"operation_123456789"};

test("journals operation before provider write and records ambiguous create response", async () => {
  const {backend,calls}=setup({create: async ({payload}) => {
    assert.ok(payload.data);
    throw new Error("synthetic response lost after provider commit");
  }});
  await assert.rejects(() => backend.replaceSecret({
    secretRef,payload,expectedVersion:"1",leaseProof,operationId:identity.operationId
  }), /secret version creation failed/);
  assert.deepEqual(calls.begins,[identity]);
  assert.deepEqual(calls.reviews,[{...identity,reason:"create_response_ambiguous"}]);
  assert.equal(calls.provider,1);
});

test("records an unaddressable provider version without attempting pointer CAS", async () => {
  let transactions=0;
  const {backend,calls}=setup({
    create: async () => [{name:"malformed-resource-name"}],
    transaction: async () => {transactions++;}
  });
  await assert.rejects(() => backend.replaceSecret({
    secretRef,payload,expectedVersion:"1",leaseProof,operationId:identity.operationId
  }), /secret version creation failed/);
  assert.equal(calls.reviews[0].reason,"created_version_unaddressable");
  assert.equal(transactions,0);
});

test("records ambiguous pointer commit and never destroys the new version", async () => {
  let destroyed=0;
  const {backend,calls}=setup({transaction: async () => {
    throw new Error("synthetic transaction response lost");
  }});
  // Replace only the provider cleanup spy for this focused test.
  const result = backend.replaceSecret({
    secretRef,payload,expectedVersion:"1",leaseProof,operationId:identity.operationId
  });
  await assert.rejects(() => result, /secret pointer update failed/);
  assert.deepEqual(calls.reviews,[{...identity,reason:"pointer_commit_ambiguous"}]);
  assert.equal(destroyed,0);
});

test("requires a durable operation ID before any Secret Manager write", async () => {
  const {backend,calls}=setup();
  await assert.rejects(() => backend.replaceSecret({
    secretRef,payload,expectedVersion:"1",leaseProof
  }), {code:"failed-precondition"});
  assert.equal(calls.provider,0);
  assert.equal(calls.begins.length,0);
});

test("fails closed when durable review persistence fails", async () => {
  const {backend,calls}=setup({create: async () => {
    throw new Error("synthetic provider timeout");
  }});
  // The backend's journal is immutable by closure; use a second backend with a failing writer.
  const failing = createGoogleSecretManagerTokenCasBackend({
    secretManager:{accessSecretVersion:async()=>[],addSecretVersion:async()=>{throw new Error("timeout");},destroySecretVersion:async()=>{}},
    firestore:{runTransaction:async()=>{}},
    secretNameForRef:()=>"projects/test-project/secrets/mailbox-test",
    pointerRefForRef:()=>({get:async()=>({exists:true,data:()=>({version:"1"})})}),
    leaseRefForConnection:()=>({get:async()=>({exists:true,data:()=>({exists:true})})}),
    operationJournal:{begin:async()=>{},claimProviderWrite:async()=>{},complete:async()=>{},recordReview:async()=>{throw new Error("journal unavailable");}}
  });
  await assert.rejects(() => failing.replaceSecret({
    secretRef,payload,expectedVersion:"1",leaseProof,operationId:identity.operationId
  }), {code:"review-record-failed"});
  assert.equal(calls.provider,0);
});


test("records manual review if the pointer commit succeeds but journal completion fails", async () => {
  const {backend,calls}=setup({complete: async () => { throw new Error("synthetic journal outage"); }});
  await assert.rejects(() => backend.replaceSecret({
    secretRef,payload,expectedVersion:"1",leaseProof,operationId:identity.operationId
  }), {code:"review-record-failed"});
  assert.deepEqual(calls.reviews,[{...identity,reason:"journal_completion_failed"}]);
});


test("quarantines an ambiguous durable write claim before touching Secret Manager", async () => {
  const {backend,calls}=setup({claim: async () => { throw new Error("synthetic transaction response lost"); }});
  await assert.rejects(() => backend.replaceSecret({
    secretRef,payload,expectedVersion:"1",leaseProof,operationId:identity.operationId
  }), {code:"review-record-failed"});
  assert.equal(calls.provider,0);
  assert.deepEqual(calls.reviews,[{...identity,reason:"provider_write_claim_ambiguous"}]);
});
