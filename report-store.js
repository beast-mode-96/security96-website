// Bound and normalize report data before rendering or opt-in local storage.
// Unknown response fields (e.g. raw HTTP content or contact data) are discarded.
(function(root){
  const KEY="security96-reports",SEVERITIES=["high","medium","low","info"],LIMIT=50,MAX_BYTES=1024*1024;
  function origin(value){
    try{const u=new URL(value);return u.protocol==="https:"&&!u.username&&!u.password&&!u.hash&&!u.search&&u.pathname==="/"?u.origin:null;}catch{return null;}
  }
  function normalize(value,expected){
    if(!value||typeof value!=="object"||Array.isArray(value))return null;
    const target=origin(value.target??expected);
    if(!target||(expected&&target!==expected)||typeof value.report_id!=="string"||!/^[A-Za-z0-9._-]{1,128}$/.test(value.report_id)||
      !value.counts||!Array.isArray(value.findings)||value.findings.length>250)return null;
    const checked_at=value.checked_at??"";
    if(typeof checked_at!=="string"||checked_at.length>128)return null;
    const counts=Object.fromEntries(SEVERITIES.map(k=>[k,0]));
    const findings=[];
    for(const f of value.findings){
      if(!f||!SEVERITIES.includes(f.severity)||typeof f.title!=="string"||f.title.length>512||
        typeof f.fix!=="string"||f.fix.length>4096)return null;
      findings.push({severity:f.severity,title:f.title,fix:f.fix});counts[f.severity]++;
    }
    if(!SEVERITIES.every(k=>Number.isSafeInteger(value.counts[k])&&value.counts[k]===counts[k]))return null;
    return {target,report_id:value.report_id,checked_at,counts,findings};
  }
  function list(storage){
    try{const raw=storage.getItem(KEY);if(!raw||raw.length>MAX_BYTES)return [];
      const rows=JSON.parse(raw);return Array.isArray(rows)?rows.slice(0,LIMIT).map(r=>normalize(r)).filter(Boolean):[];
    }catch{return [];}
  }
  const identity=r=>JSON.stringify([r.target,r.report_id,r.checked_at]);
  function write(storage,rows){
    try{
      const safe=rows.slice(0,LIMIT).map(r=>normalize(r)).filter(Boolean);
      let data=JSON.stringify(safe);
      while(data.length>MAX_BYTES&&safe.length){safe.pop();data=JSON.stringify(safe);}
      if(rows.length&&!safe.length)return false;
      storage.setItem(KEY,data);return true;
    }catch{return false;}
  }
  function add(storage,row){
    const r=normalize(row);
    if(!r)return false;
    const rows=list(storage).filter(x=>identity(x)!==identity(r));return write(storage,[r,...rows]);
  }
  function remove(storage,row){
    const id=identity(row);return write(storage,list(storage).filter(x=>identity(x)!==id));
  }
  root.Security96Reports=Object.freeze({key:KEY,origin,normalize,list,write,add,remove});
})(globalThis);
