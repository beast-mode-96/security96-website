import test from "node:test";
import assert from "node:assert/strict";
import "../report-store.js";
const R=globalThis.Security96Reports;
const report={target:"https://example.invalid",report_id:"report-1",checked_at:"fixture-date",counts:{high:1,medium:0,low:0,info:0},findings:[{severity:"high",title:"Finding",fix:"Fix",raw:"sensitive"}],email:"private@example.invalid"};
const store=()=>{const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)}};
test("report binding, counts and severity must match; only safe fields are rendered/saved",()=>{
  assert.equal(R.normalize(report,"https://wrong.invalid"),null);
  assert.equal(R.normalize({...report,counts:{...report.counts,high:2}}),null);
  assert.equal(R.normalize({...report,findings:[{severity:"unknown",title:"x",fix:"x"}]}),null);
  assert.equal(R.normalize({...report,report_id:"../bad"}),null);
  const r=R.normalize(report,"https://example.invalid");assert.equal(r.target,report.target);
  assert.equal("email" in r,false);assert.equal("raw" in r.findings[0],false);
});
test("bad local records cannot crash dashboard; delete exact report after array ordering changes",()=>{
  const s=store();s.setItem(R.key,JSON.stringify([null,{},report]));
  assert.equal(R.list(s).length,1);
  const current=R.list(s)[0];
  assert.equal(R.add(s,{...report,report_id:"report-2"}),true);
  assert.equal(R.remove(s,current),true);
  assert.deepEqual(R.list(s).map(x=>x.report_id),["report-2"]);
  assert.equal(R.add(s,{...report,report_id:"report-2"}),true);
  assert.equal(R.list(s).length,1);
});
