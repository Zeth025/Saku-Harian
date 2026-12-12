import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APPEARANCE_KEY, DEFAULT_APPEARANCE, PALETTES, normalizeAppearance, readAppearance, saveAppearance, resolveTheme } from '../src/lib/appearance.js';

const storage = () => { const m=new Map(); return {getItem:k=>m.get(k) ?? null,setItem:(k,v)=>m.set(k,v)}; };
test('appearance has three intentional palettes and follows system by default', () => {
  assert.deepEqual(Object.keys(PALETTES),['sun','sky','mint']);
  assert.deepEqual(normalizeAppearance(null),DEFAULT_APPEARANCE);
  assert.equal(resolveTheme('system',true),'dark');
  assert.equal(resolveTheme('system',false),'light');
  assert.equal(resolveTheme('dark',false),'dark');
  assert.equal(resolveTheme('light',true),'light');
});
test('preferences persist across reads; malformed preferences fall back safely', () => {
  const s=storage();
  assert.equal(saveAppearance(s,{mode:'dark',palette:'mint'}),true);
  assert.deepEqual(readAppearance(s),{mode:'dark',palette:'mint',swipeHintSeen:false,layout:'bold'});
  assert.equal(saveAppearance(s,{mode:'dark',palette:'mint',swipeHintSeen:true,layout:'compact'}),true);
  assert.equal(readAppearance(s).swipeHintSeen,true);
  assert.equal(readAppearance(s).layout,'compact');
  assert.equal(normalizeAppearance({swipeHintSeen:'true'}).swipeHintSeen,false);
  s.setItem(APPEARANCE_KEY,'{"mode":"bad","palette":"__proto__"}');
  assert.deepEqual(readAppearance(s),DEFAULT_APPEARANCE);
  s.setItem(APPEARANCE_KEY,'{broken');
  assert.deepEqual(readAppearance(s),DEFAULT_APPEARANCE);
  assert.equal(saveAppearance({setItem(){throw Error('blocked')}},{mode:'dark',palette:'sky'}),false);
});
test('preferensi versi awal tanpa layout menjadi Neo tanpa mengubah tema atau aksen', () => {
  const s=storage();
  s.setItem(APPEARANCE_KEY,JSON.stringify({mode:'dark',palette:'sky'}));
  assert.deepEqual(readAppearance(s),{mode:'dark',palette:'sky',swipeHintSeen:false,layout:'bold'});
  assert.equal(normalizeAppearance({layout:'other'}).layout,'bold');
  assert.equal(normalizeAppearance({layout:'BOLD'}).layout,'bold');
  assert.equal(normalizeAppearance({layout:'compact'}).layout,'compact');
});

test('versi awal style ids map to Neo/Hifi; Web 3 and other preferences persist', () => {
  const s=storage();
  for (const layout of ['bold','compact','web3']) {
    const prefs={mode:'dark',palette:'sky',swipeHintSeen:true,layout};
    s.setItem(APPEARANCE_KEY,JSON.stringify(prefs));
    assert.deepEqual(readAppearance(s),prefs);
    assert.equal(saveAppearance(s,prefs),true);
    assert.deepEqual(readAppearance(s),prefs);
  }
  assert.equal(normalizeAppearance({layout:'web-3'}).layout,'bold');
});
