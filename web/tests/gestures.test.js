import test from 'node:test';
import assert from 'node:assert/strict';
import { swipeStep, adjacentView } from '../src/lib/gestures.js';

test('geser horizontal berpindah ke menu berikutnya atau sebelumnya', () => {
  assert.equal(swipeStep(-100, 5, 180), 1);
  assert.equal(swipeStep(115, -20, 230), -1);
});

test('seretan kecil, vertikal, terlalu lambat dan tidak valid tidak pindah menu', () => {
  assert.equal(swipeStep(69,0,100),0);
  assert.equal(swipeStep(120,110,100),0);
  assert.equal(swipeStep(-110,0,2001),0);
  assert.equal(swipeStep(NaN,0,100),0);
});

test('navigasi berhenti pada menu pertama dan terakhir tanpa putaran', () => {
  const views=['dashboard','transactions','budgets'];
  assert.equal(adjacentView('dashboard',views,1),'transactions');
  assert.equal(adjacentView('transactions',views,-1),'dashboard');
  assert.equal(adjacentView('dashboard',views,-1),null);
  assert.equal(adjacentView('budgets',views,1),null);
  assert.equal(adjacentView('missing',views,1),null);
  assert.equal(adjacentView('transactions',views,0),null);
});
