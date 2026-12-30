"use strict";
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
const CHECK_API="https://security96-check.sultanramzanrana.workers.dev/";
const form=document.querySelector("#check-form");
const codeBtn=document.querySelector("#make-code");
const codeOut=document.querySelector("#code-out");
const out=document.querySelector("#check-result");
let generation=0, downloadUrl=null;
function validWebsite(input){
  try{const u=new URL(input);return u.protocol==="https:"&&!u.username&&!u.password&&!u.hash&&!u.search&&u.pathname==="/" ? u.origin : null;}catch{return null}
}
async function post(path,body){
  const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),30000);
  try{
    const res=await fetch(CHECK_API+path,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body),signal:controller.signal,redirect:"error"});
    const data=await res.json().catch(()=>null);
    if(!res.ok)throw new Error(typeof data?.error==="string"?data.error:"The service refused the request. Check your details and try again.");
    if(!data||typeof data!=="object"||Array.isArray(data))throw new Error("Invalid service response.");
    return data;
  }finally{clearTimeout(timer)}
}
function errorText(error){return error.name==="AbortError"?"The request timed out. Please try again.":error.message||"The service could not be reached. Please try again."}
function resetCode(){
  generation++; if(downloadUrl){URL.revokeObjectURL(downloadUrl);downloadUrl=null;}
  if(form){form.elements.ownership_code.value="";form.elements.permission.checked=false;}
  if(codeOut)codeOut.replaceChildren();
}
if(form&&codeBtn){
  form.elements.url.addEventListener("input",resetCode);
  codeBtn.addEventListener("click",async()=>{
    const url=validWebsite(form.elements.url.value.trim());
    if(!url){codeOut.textContent="Enter the HTTPS homepage address of your website (without a path).";form.elements.url.focus();return}
    resetCode(); const request=generation;
    codeBtn.disabled=true;codeOut.textContent="Generating code…";
    try{
      const data=await post("ownership-code",{url});
      if(request!==generation)return;
      if(typeof data.ownership_code!=="string"||!data.ownership_code.trim()||data.ownership_code.length>1024)throw new Error("Invalid ownership code response.");
      const code=data.ownership_code;form.elements.ownership_code.value=code;
      downloadUrl=URL.createObjectURL(new Blob([code+"\n"],{type:"text/plain"}));
      const link=document.createElement("a");link.href=downloadUrl;link.download="security96-verify.txt";link.textContent="Download verification file";
      const label=document.createElement("code");label.textContent=code;
      codeOut.replaceChildren(label,document.createElement("br"),link);
    }catch(error){if(request===generation)codeOut.textContent=errorText(error)}
    finally{codeBtn.disabled=false}
  });
  form.addEventListener("submit",async event=>{
    event.preventDefault();
    if(!form.reportValidity())return;
    const url=validWebsite(form.elements.url.value.trim());
    if(!url){out.textContent="Enter the HTTPS homepage address.";form.elements.url.focus();return}
    if(!form.elements.permission.checked){out.textContent="Written permission is required.";return}
    const f=new FormData(form);
    const submit=form.querySelector('[type="submit"]');
    const controls=[...form.querySelectorAll("input,button")]; const prior=controls.map(c=>c.disabled);
    controls.forEach(c=>c.disabled=true);out.textContent="Checking your website…";out.setAttribute("aria-busy","true");
    try{
      const data=await post("",{url,email:f.get("email"),ownership_code:f.get("ownership_code"),permission:true});
      const counts=data.counts;
      if(typeof data.report_id!=="string"||!data.report_id||!counts||
       !["high","medium","low","info"].every(k=>Number.isSafeInteger(counts[k])&&counts[k]>=0)||
       !Array.isArray(data.findings)||data.findings.some(x=>!x||typeof x.title!=="string"||typeof x.fix!=="string"))throw new Error("The service did not return a complete report.");
      out.replaceChildren();
      const head=document.createElement("h3");head.textContent="Report "+data.report_id;out.append(head);
      const details=document.createElement("p");details.textContent=data.checked_at||"";out.append(details);
      const summary=document.createElement("div");summary.className="result-counts";
      for(const key of ["high","medium","low","info"]){const cell=document.createElement("div");const value=document.createElement("strong");value.textContent=String(counts[key]);cell.append(value,document.createTextNode(key));summary.append(cell)}
      out.append(summary);
      for(const finding of data.findings){
        const row=document.createElement("article");row.className="finding";
        const heading=document.createElement("h4");heading.textContent=(finding.severity?String(finding.severity).toUpperCase()+": ":"")+finding.title;
        const fix=document.createElement("p");fix.textContent=finding.fix;
        row.append(heading,fix);out.append(row);
      }
      if(f.get("save_local")==="on"){
        try{
          const key="security96-reports", existing=JSON.parse(localStorage.getItem(key)||"[]"), list=Array.isArray(existing)?existing:[];
          list.unshift({target:data.target||url,report_id:data.report_id,checked_at:data.checked_at||"",counts,findings:data.findings});
          localStorage.setItem(key,JSON.stringify(list.slice(0,50)));
          const link=document.createElement("a");link.href="dashboard.html";link.textContent="Report saved. Open My dashboard";out.append(link);
        }catch{const p=document.createElement("p");p.textContent="Browser storage is unavailable. Your report was not saved.";out.append(p)}
      }else{const p=document.createElement("p");p.textContent="Report was not saved on this device.";out.append(p)}
      form.elements.ownership_code.value="";form.elements.permission.checked=false;
    }catch(error){out.textContent=errorText(error)}
    finally{controls.forEach((c,i)=>c.disabled=prior[i]);out.removeAttribute("aria-busy")}
  });
}
