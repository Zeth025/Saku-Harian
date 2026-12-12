import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyState } from '../src/lib/ledger.js';
import { dailyAllowance, monthlyBills, billReference } from '../src/lib/planning.js';
import { setGeneralBudget } from '../src/lib/budgets.js';
import { validateBackup } from '../src/lib/backup.js';

test('fixed allowance uses all calendar days and deducts confirmed local-day spending one for one',()=>{
  const state=emptyState(), now=new Date(2028,1,20,12);
  assert.equal(dailyAllowance(state,now),null);
  setGeneralBudget(state,'month',2_000_000,now);
  const expenses = (amount,date,status='confirmed') => ({status,type:'expense',amount,date:date.toISOString()});
  state.transactions.push(expenses(500_000,new Date(2028,1,19,12)),expenses(20_000,now),expenses(100_000,now,'pending'));
  assert.equal(dailyAllowance(state,now).days,29);
  assert.equal(dailyAllowance(state,now).dailyLimit,68_965);
  assert.equal(dailyAllowance(state,now).daily,48_965);
  state.transactions[1].amount=80_000;
  assert.equal(dailyAllowance(state,now).daily,0);
  assert.equal(dailyAllowance(state,now).overToday,11_035);
  state.transactions[0].amount=1_990_000;
  assert.equal(dailyAllowance(state,new Date(2028,1,21,12)).daily,0);
});

test('monthly bills clamp to the last day and payments apply only to the referenced month',()=>{
  const state=emptyState(), now=new Date(2027,1,28,12);
  const bill={id:'bill-1',name:'Internet',amount:100000,day:31,categoryId:'bills'};
  state.bills.push(bill);
  assert.equal(monthlyBills(state,now)[0].due.getDate(),28);
  state.transactions.push({status:'confirmed',type:'expense',externalRef:billReference(bill,now)});
  assert.equal(monthlyBills(state,now)[0].paid,true);
  assert.equal(monthlyBills(state,new Date(2027,2,1))[0].paid,false);
  state.transactions=[];
  assert.deepEqual(validateBackup(state).bills,[bill]);
  delete state.bills;
  assert.doesNotThrow(()=>validateBackup(state));
  state.bills=[{...bill,day:32}];
  assert.throws(()=>validateBackup(state),/Tagihan/);
});
