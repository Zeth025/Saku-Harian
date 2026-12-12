import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyState } from '../src/lib/ledger.js';

async function storageScenario(t,{raw='not json', denyRead=false, denyCopy=false}={}) {
  const entries=new Map([['saku-harian-v1',raw]]);
  globalThis.localStorage={getItem(key){if(denyRead)throw Error('locked');return entries.get(key)??null;},setItem(key,value){if(denyCopy&&key.includes('-rusak-'))throw Error('quota');entries.set(key,value);}};
  t.after(()=>delete globalThis.localStorage);
  return {entries, store:await import(`../src/lib/storage.js?${t.name}`)};
}

test('invalid data copied verbatim, remains read-only until confirmed valid restore',async t=>{
  const {entries,store}=await storageScenario(t);
  assert.equal(store.readSavedLedger(),null);
  assert.deepEqual(store.storageRecovery(),{kind:'corrupt',copied:true});
  assert.equal([...entries].find(([key])=>key.includes('-rusak-'))[1],'not json');
  assert.equal(store.rawRecoveryData(),'not json');
  assert.equal(store.persist(emptyState()),false);
  assert.equal(store.restoreConfirmedBackup({version:1}),false);
  assert.equal(entries.get(store.STORAGE_KEY),'not json');
  assert.equal(store.restoreConfirmedBackup(emptyState()),true);
  assert.equal(store.storageRecovery(),null);
  assert.deepEqual(store.readSavedLedger(),emptyState());
});

test('failed copy never overwrites original even after ordinary saves',async t=>{
  const {entries,store}=await storageScenario(t,{denyCopy:true});
  store.readSavedLedger();
  assert.deepEqual(store.storageRecovery(),{kind:'corrupt',copied:false});
  assert.equal(store.persist(emptyState()),false);
  assert.equal(entries.get(store.STORAGE_KEY),'not json');
  assert.equal(store.rawRecoveryData(),'not json');
});

test('inaccessible storage cannot be treated as a fresh ledger',async t=>{
  const {entries,store}=await storageScenario(t,{denyRead:true});
  assert.equal(store.readSavedLedger(),null);
  assert.equal(store.storageRecovery().kind,'unavailable');
  assert.equal(store.persist(emptyState()),false);
  assert.equal(store.restoreConfirmedBackup(emptyState()),false);
  assert.equal(entries.get(store.STORAGE_KEY),'not json');
});

test('recovery will not replace newer data written elsewhere',async t=>{
  const {entries,store}=await storageScenario(t);
  store.readSavedLedger();
  entries.set(store.STORAGE_KEY,JSON.stringify({...emptyState(),demo:true}));
  assert.equal(store.restoreConfirmedBackup(emptyState()),false);
  assert.equal(JSON.parse(entries.get(store.STORAGE_KEY)).demo,true);
});

test('parseable JSON with invalid rows is also protected',async t=>{
  const raw=JSON.stringify({...emptyState(),transactions:[null]});
  const {entries,store}=await storageScenario(t,{raw});
  assert.equal(store.readSavedLedger(),null);
  assert.equal(store.storageRecovery().kind,'corrupt');
  assert.equal(store.persist(emptyState()),false);
  assert.equal(entries.get(store.STORAGE_KEY),raw);
});
