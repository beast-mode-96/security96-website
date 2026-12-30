import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
const port=18765,base='http://127.0.0.1:'+port;
const server=spawn('python3',['-m','http.server',String(port),'--bind','127.0.0.1'],{stdio:'ignore'});
let browser;
// Locator reads do not require unsafe-eval in the page. Preserve CSP;
// poll the observable result with a strict deadline instead of evaluating
// a function string in the page's execution context.
async function waitForValue(read,expected){
  const deadline=Date.now()+5000;
  let actual;
  do { actual=await read();if(actual===expected)return;
    await new Promise(resolve=>setTimeout(resolve,50));
  }while(Date.now()<deadline);
  assert.equal(actual,expected);
}
try{
  for(let i=0;i<100;i++){try{if((await fetch(base)).ok)break;}catch{}await new Promise(r=>setTimeout(r,50));}
  browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{})});
  for(const width of [360,1280]){
    const page=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block',acceptDownloads:true});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    const cdp=await page.context().newCDPSession(page);
    await cdp.send('DOMStorage.enable');

    let checks=0, generated=0, mismatch=false;
    const api='https://security96-check.sultanramzanrana.workers.dev/';
    await page.route('**/*',async route=>{
      const url=route.request().url();
      if(url.startsWith(base))return route.continue();
      if(!url.startsWith(api))return route.abort();
      const headers={'access-control-allow-origin':'*','access-control-allow-headers':'content-type','access-control-allow-methods':'POST, OPTIONS'};
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
      const body=route.request().postDataJSON();
      if(url.endsWith('ownership-code')){
        generated++;
        return route.fulfill({status:200,headers,json:{ownership_code:'fixture-code-'+generated}});
      }
      checks++;
      assert.equal(body.permission,true);assert.equal(body.url,'https://example.invalid');assert.ok(body.ownership_code);
      return route.fulfill({status:200,headers,json:{report_id:'fixture-report',checked_at:'fixture date',target:mismatch?"https://wrong.invalid":body.url,counts:{high:1,medium:0,low:0,info:0},findings:[{severity:'high',title:'Fixture finding',fix:'Fixture fix'}]}});
    });
    await page.goto(base+'/index.html');
    await page.getByLabel('Website address').fill('https://example.invalid');
    await page.getByRole('button',{name:'Generate ownership code'}).click();
    await waitForValue(()=>page.locator('#ownership-code').inputValue(),'fixture-code-1');
    await page.getByLabel('Website address').fill('https://second.invalid');
    assert.equal(await page.locator('#ownership-code').inputValue(),'');
    await page.getByLabel('Website address').fill('https://example.invalid');
    await page.getByRole('button',{name:'Generate ownership code'}).click();
    await waitForValue(()=>page.locator('#ownership-code').inputValue(),'fixture-code-2');
    await page.getByLabel('Contact email').fill('fixture@example.invalid');
    await page.getByRole('button',{name:'Check my website',exact:true}).click();
    assert.equal(checks,0);
    await page.getByLabel('This is my website',{exact:false}).check();
    await page.getByRole('button',{name:'Check my website',exact:true}).click();
    await waitForValue(async()=> (await page.locator('#check-result').textContent()).includes('not saved'),true);
    const {entries}=await cdp.send('DOMStorage.getDOMStorageItems',{storageId:{securityOrigin:base,isLocalStorage:true}});
    assert.equal(entries.some(([key])=>key==='security96-reports'),false);
    await page.getByRole('button',{name:'Generate ownership code'}).click();
    await waitForValue(()=>page.locator('#ownership-code').inputValue(),'fixture-code-3');
    mismatch=true;
    await page.getByLabel('This is my website',{exact:false}).check();
    await page.getByLabel('Save this report',{exact:false}).check();
    await page.getByRole('button',{name:'Check my website',exact:true}).click();
    await waitForValue(async()=> (await page.locator('#check-result').textContent()).includes('matching report'),true);
    const rejected=await cdp.send('DOMStorage.getDOMStorageItems',{storageId:{securityOrigin:base,isLocalStorage:true}});
    assert.equal(rejected.entries.some(([key])=>key==='security96-reports'),false);
    mismatch=false;
    await page.getByRole('button',{name:'Generate ownership code'}).click();
    await waitForValue(()=>page.locator('#ownership-code').inputValue(),'fixture-code-4');
    await page.getByLabel('This is my website',{exact:false}).check();
    await page.getByLabel('Save this report',{exact:false}).check();
    await page.getByRole('button',{name:'Check my website',exact:true}).click();
    await page.getByRole('link',{name:'Report saved. Open My dashboard'}).waitFor();
    assert.equal(checks,3);
    const {cssContentSize,cssLayoutViewport}=await cdp.send('Page.getLayoutMetrics');
    assert.ok(cssContentSize.width<=cssLayoutViewport.clientWidth, 'horizontal overflow at '+width+'px');
    await page.screenshot({path:'frontend-report-'+width+'.png',fullPage:true});
    await page.getByRole('link',{name:'Report saved. Open My dashboard'}).click();
    assert.equal(await page.locator('#stat-reports').textContent(),'1');
    assert.equal(await page.getByRole('button',{name:'Download reports in this browser'}).isEnabled(),true);
    page.once('dialog',dialog=>dialog.accept());
    await page.getByRole('button',{name:'Delete reports in this browser'}).click();
    assert.equal(await page.locator('#stat-reports').textContent(),'0');
    assert.equal(await page.getByRole('button',{name:'Delete reports in this browser'}).isDisabled(),true);
    assert.deepEqual(errors,[]);
    await cdp.detach();
    await page.close();
  }
  console.log('Mobile and desktop UI checks passed');
}finally{if(browser)await browser.close();server.kill();}
