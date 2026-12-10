/** CI-only public visitor/mobile smoke audit; no payments, uploads or production writes. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const pages=["index.html","courses.html","training-availability.html","free-hub.html","members.html","gallery.html","sponsors.html",
  "built-up-roofing.html","tile-slate-roofing.html","metal-sheet-roofing.html","liquid-applied-roofing.html"];
const categories=["built-up-roofing.html","tile-slate-roofing.html","metal-sheet-roofing.html","liquid-applied-roofing.html"];
const sponsorPages = ["sponsors.html", "sponsors-tile-slate-roofing.html", "sponsors-metal-sheet-roofing.html", "sponsors-liquid-applied-roofing.html"];
const galleryNames = ["Moonlit London", "Art Deco Onyx", "Emerald Atrium", "Copper Rooftop"];
const failures=[];
for(const file of pages){
 const html=fs.readFileSync(path.join(root,file),"utf8");
 for(const match of html.matchAll(/(?:href|src)\s*=\s*["']([^"']+)["']/g)){
   const raw=match[1].trim();
   if(!raw||raw.includes("${")||/^(?:https?:|mailto:|tel:|data:|blob:|javascript:|#|\/\/)/i.test(raw))continue;
   const target=decodeURIComponent(raw.split(/[?#]/)[0]);
   if(!target||target.startsWith("/functions")||target.startsWith("/api"))continue;
   if(target.startsWith("/"))continue;
   const location=path.resolve(path.dirname(path.join(root,file)),target);
   if(!location.startsWith(root+path.sep)||!fs.existsSync(location))failures.push("MISSING_FILE "+file+" -> "+target);
 }
}
for(const name of ["index.html",...categories]){
 const html=fs.readFileSync(path.join(root,name),"utf8");
 for(let i=1;i<=4;i++)if(!html.includes('href="#roof-panel-'+i+'"'))failures.push("MISSING_ORIGINAL_TAB "+name+" "+i);
 if(!html.includes("viewport-fit=cover"))failures.push("MISSING_MOBILE_VIEWPORT "+name);
 if(!html.includes('class="page-art"')||!html.includes('id="roof-panel-4"'))failures.push("MISSING_APPROVED_ARTWORK "+name);
 if(!html.includes("live-category-navigation"))failures.push("CLICKABLE_ARTWORK_LINKS_MISSING "+name);
 if(!html.includes("FOUR SPECIALIST ROOFING AREAS"))failures.push("WRONG_FOUR_PAGE_DESIGN "+name);
}
if(fs.readFileSync(path.join(root,"training-availability.html"),"utf8").includes("section is in preparation"))failures.push("STALE_AVAILABILITY");
if(failures.length)throw Error("Static public audit failures:\n"+failures.join("\n"));

const MIME={".html":"text/html; charset=utf-8",".css":"text/css",".js":"text/javascript",".mjs":"text/javascript",".svg":"image/svg+xml",".webp":"image/webp",".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".mp4":"video/mp4",".json":"application/json"};
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,"http://localhost");
 const target=path.resolve(root,"."+decodeURIComponent(url.pathname));
 if(!target.startsWith(root+path.sep) && target!==root){res.writeHead(403);res.end();return;}
 const resolved=target===root?path.join(root,"index.html"):target;
 fs.readFile(resolved,(err,data)=>{if(err){res.writeHead(404);res.end("Not found");return;}
 res.writeHead(200,{"content-type":MIME[path.extname(resolved)]||"application/octet-stream","cache-control":"no-store"});res.end(data);});
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const port=server.address().port;
let browser;
try{
 browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 for(const width of [390,768,1024]){
  const context=await browser.newContext({viewport:{width,height:844},deviceScaleFactor:1,isMobile:width===390,hasTouch:width===390});
  for(const file of [...categories,"courses.html","training-availability.html"]){
   const page=await context.newPage();
   const errors=[];
   page.on("pageerror",err=>errors.push(err.message));
   const response=await page.goto("http://127.0.0.1:"+port+"/"+file,{waitUntil:"load"});
   if(response.status()!==200)failures.push("HTTP "+width+" "+file+" "+response.status());
   await page.waitForTimeout(120);
   const info=await page.evaluate(()=>({
     innerWidth:window.innerWidth,scrollWidth:document.documentElement.scrollWidth,
     title:document.title,
     navCount:document.querySelectorAll(".roof-tab").length,
     visible:document.body.getBoundingClientRect().height>300,
     tabLayout:(()=>{const tabs=[...document.querySelectorAll(".roof-tab")];const boxes=tabs.map(el=>{const r=el.getBoundingClientRect();return{left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height,visible:!!(el.getClientRects().length&&getComputedStyle(el).visibility!=="hidden")}});return{orderedRow:boxes.every((box,i)=>Math.abs(box.top-boxes[0].top)<=1 && (i===0 || box.left>=boxes[i-1].right-1)),boxes,allVisible:boxes.length===4&&boxes.every(b=>b.visible&&b.width>=44&&b.height>=44),withinViewport:boxes.every(b=>b.left>=-1&&b.right<=innerWidth+1),noOverlap:boxes.every((a,i)=>boxes.slice(i+1).every(b=>a.right<=b.left+1||b.right<=a.left+1||a.bottom<=b.top+1||b.bottom<=a.top+1))}})(),
     image:[...document.querySelectorAll(".page-panel .page-art")].every(im=>im.complete&&im.naturalWidth>0)
   }));
   if(info.scrollWidth>info.innerWidth+3)failures.push("HORIZONTAL_OVERFLOW "+width+" "+file+" "+JSON.stringify(info));
   if(categories.includes(file)&&info.navCount!==4)failures.push("WRONG_NAV_COUNT "+width+" "+file+" "+info.navCount);
   if(categories.includes(file)&&width===390&&(!info.tabLayout.orderedRow||!info.tabLayout.allVisible||!info.tabLayout.withinViewport||!info.tabLayout.noOverlap))failures.push("MOBILE_TAB_LAYOUT_INVALID "+file+" "+JSON.stringify(info.tabLayout));
   if(!info.visible)failures.push("EMPTY_PAGE "+width+" "+file);
   if(!info.image)failures.push("MISSING_HERO_IMAGE "+width+" "+file);
   if(errors.length)failures.push("JS_EXCEPTION "+width+" "+file+" "+errors.join(" | "));
   if (categories.includes(file)) {
     const index = categories.indexOf(file);
     const panel = page.locator("#roof-panel-" + (index + 1));
     const leads = panel.locator(".fobur-leads-section");
     assert.equal(await leads.count(),1,file+" one integrated leads section");
     assert.equal(await leads.locator(".fl-training-card").count(),4,file+" all four original training links");
     const leadButton=leads.getByRole("link",{name:"Access roofing leads"});
     assert.equal(await leadButton.getAttribute("href"),"roofing-connect.html?roof="+["built-up","tile-slate","metal-sheet","liquid-applied"][index]+"#enquiry");
     assert.equal(await leads.locator(".fl-sparkles i").count(),10);
     assert.ok(await leads.evaluate(el=>{const r=el.getBoundingClientRect(),a=el.querySelector(".fl-training-stack").getBoundingClientRect(),b=el.querySelector(".fl-leads-card").getBoundingClientRect(),c=[...el.querySelectorAll(".fl-training-card")].map(x=>x.getBoundingClientRect());return r.width>0&&a.bottom<=b.top+1&&Math.abs(a.left-b.left)<2&&Math.abs(a.width-b.width)<2&&b.right<=innerWidth+1&&c.length===4&&Math.abs(c[0].top-c[1].top)<2&&Math.abs(c[2].top-c[3].top)<2&&c[0].right<=c[1].left+1&&c[2].right<=c[3].left+1&&c[0].bottom<=c[2].top+1}),"two-column training grid and integrated full-width leads strip");
     const pause=leads.locator(".fl-sparkle-toggle");
     assert.equal(await pause.textContent(),"Pause sparkles");
     assert.equal(await pause.getAttribute("aria-pressed"),"false");
     await pause.click();
     assert.equal(await pause.textContent(),"Play sparkles");
     assert.equal(await pause.getAttribute("aria-pressed"),"true");
     assert.equal(await leads.locator(".fl-sparkles i").first().evaluate(el=>getComputedStyle(el).animationPlayState),"paused");
     await pause.click();
     assert.equal(await pause.textContent(),"Pause sparkles");
     assert.equal(await pause.getAttribute("aria-pressed"),"false");
     assert.equal(await leads.locator(".fl-sparkles i").first().evaluate(el=>getComputedStyle(el).animationPlayState),"running");
     const brand=leads.locator(".fl-leads-brand img");
     await brand.evaluate(img=>img.decode());
     assert.equal(await brand.getAttribute("src"),"assets/flat-out-built-up-roofing-logo.svg");
     const geometry=await leads.locator(".fl-leads-card").evaluate(el=>{
       const rect=e=>{const r=e.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,width:r.width,height:r.height}};
       return {card:rect(el),top:rect(el.querySelector(".fl-leads-top")),divider:rect(el.querySelector(".fl-leads-divider")),cta:rect(el.querySelector(".fl-leads-cta")),footer:rect(el.querySelector(".fl-leads-footer")),transform:getComputedStyle(el).transform,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth};
     });
     const {card:cardBox,top,divider,cta,footer,transform,scrollWidth,clientWidth}=geometry;
     // The owner-approved half-depth strip uses a side-by-side action at every viewport.
     const contained = b => b.left >= cardBox.left-1 && b.right <= cardBox.right+1 &&
       b.top >= cardBox.top-1 && b.bottom <= cardBox.bottom+1 && b.width > 0 && b.height > 0;
     const separate = (a,b) => a.right <= b.left+1 || b.right <= a.left+1 ||
       a.bottom <= b.top+1 || b.bottom <= a.top+1;
     assert.ok(transform==="none" && cardBox.height<220 && scrollWidth<=clientWidth+2 &&
       [top,cta,footer].every(contained) && separate(top,cta) &&
       top.right<=cta.left+1 && Math.min(top.bottom,cta.bottom)>Math.max(top.top,cta.top) &&
       Math.max(top.bottom,cta.bottom)<=footer.top+1 &&
       cta.height>=44 && cta.width>=44 && divider.height===0,
       "compact logo-led strip with side-by-side usable button and no overlap "+width+" "+file+" "+JSON.stringify(geometry));
     await leadButton.scrollIntoViewIfNeeded();
     assert.ok(await leadButton.evaluate(el=>{const r=el.getBoundingClientRect();const hit=document.elementFromPoint(r.left+r.width/2,r.bottom-42);return hit===el||el.contains(hit)}),"44px real Access Leads touch target");
     console.log("PASS_ROOFING_LEADS_HOME",width,file);
     const sponsorLinks = panel.getByRole("link", {name: /sponsor/i});
     assert.equal(await sponsorLinks.count(), 3, file + " sponsor links");
     for (const link of await sponsorLinks.all()) {
       assert.equal(await link.getAttribute("href"), sponsorPages[index]);
     }
     await panel.getByRole("link", {name: "Sponsorship and brand exposure"}).click();
     await page.waitForURL("**/" + sponsorPages[index]);
     const artwork = page.getByRole("img", {name: new RegExp("^" + galleryNames[index])});
     await artwork.evaluate(image => image.decode());
     assert.ok(await artwork.evaluate(image => image.naturalWidth > 0 && image.getBoundingClientRect().right <= innerWidth + 1));
     await page.getByRole("button", {name:"Enlarge the sponsor enquiry QR code"}).click();
     const dialog = page.getByRole("dialog", {name:"Sponsor Enquiry"});
     await dialog.waitFor();
     await dialog.getByRole("img").evaluate(image => image.decode());
     await dialog.getByRole("button", {name:"Close", exact:true}).click();
     await dialog.waitFor({state:"hidden"});
     console.log("PASS_SPONSOR_GALLERY", width, file, galleryNames[index]);
   }
   console.log("PASS_VIEW",width,file,"scroll",info.scrollWidth,"nav",info.navCount);
   await page.close();
  }
  await context.close();
 }
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const page=await ctx.newPage();
 await page.goto("http://127.0.0.1:"+port+"/courses.html");
 await page.getByRole("link",{name:"Explore Liquid Applied"}).click();
 await page.waitForURL("**/liquid-applied-roofing.html");
 await page.locator("#roof-panel-4 .page-art").waitFor({state:"visible"});
 assert.equal(await page.locator(".roof-tab").count(),4);
 await page.locator("#roof-tab-2").click();
 await page.locator("#roof-panel-2").waitFor({state:"visible"});
 await page.locator("#roof-tab-4").click();
 await page.locator("#roof-panel-4").waitFor({state:"visible"});
 const academy=page.locator('#roof-panel-4 .visual-hit[aria-label="Academy"]').first();
 await academy.click();
 await page.waitForURL("**/courses.html");
 console.log("PASS_NAVIGATION four original logo tabs, full artwork and academy hotspot");

 // Roofing Connect: verify the real enquiry code without opening a mail app or sending mail.
 const roofingKeys=["built-up","tile-slate","metal-sheet","liquid-applied"];
 for(const width of [390,768,1024]){
   const leadContext=await browser.newContext({viewport:{width,height:844}});
   // Intercept only the final external mailto navigation; run all other original code.
   await leadContext.route("**/roofing-connect.html*",async route=>{
     const response=await route.fetch();
     const original=await response.text();
     assert.ok(original.includes("location.href=uri;"));
     await route.fulfill({response,body:original.replace("location.href=uri;","window.__testMailto=uri;")});
   });
   await leadContext.addInitScript(()=>localStorage.setItem("fobur_analytics_consent_v1","no"));
   const lead=await leadContext.newPage();
   for(let i=0;i<sponsorPages.length;i++){
     await lead.goto("http://127.0.0.1:"+port+"/"+sponsorPages[i]);
     await lead.locator(".rc-entry a").click();
     await lead.waitForURL("**/roofing-connect.html?roof="+roofingKeys[i]+"#enquiry");
     assert.equal(await lead.locator("#rc-roof").inputValue(),roofingKeys[i]);
     assert.ok((await lead.locator("#rc-source").textContent()).includes("sponsor gallery"));
     assert.ok(await lead.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+3));
     await lead.locator("#rc-area").fill("INVALID");
     await lead.locator("#rc-submit").click();
     assert.equal(await lead.evaluate(()=>window.__testMailto),undefined);
     await lead.locator("#rc-area").fill("PO9");
     await lead.locator("#rc-detail").fill("TEST ONLY — synthetic project, no customer data.");
     await lead.locator("#rc-submit").click();
     const draft=await lead.evaluate(()=>window.__testMailto);
     const uri=new URL(draft);
     assert.equal(uri.protocol,"mailto:");
     assert.equal(uri.pathname,"flatoutbuiltuproofing@gmail.com");
     const expectedSubject=(await lead.title()).includes("Roofing Leads")?"Roofing Leads project enquiry":"Roofing Connect project enquiry";
     assert.equal(uri.searchParams.get("subject"),expectedSubject,"email subject should match the current Leads page name");
     assert.ok(uri.searchParams.get("body").includes("Postcode area: PO9"));
     assert.ok(uri.searchParams.get("body").includes("Enquiry source:"));
     assert.ok(uri.searchParams.get("body").includes("Ask me before sharing"));
     assert.ok(await lead.locator("#rc-result").isVisible());
     assert.equal(await lead.locator("#rc-partner option").nth(1).evaluate(option=>option.disabled),i!==0,"native sponsor option disabled state");
     if(i!==0)assert.equal(await lead.locator("#rc-partner").inputValue(),"");
     console.log("PASS_ROOFING_CONNECT",width,roofingKeys[i],"draft intercepted; no mail sent");
   }
   await lead.goto("http://127.0.0.1:"+port+"/gallery.html");
   await lead.locator(".rc-entry a").click();
   await lead.waitForURL("**/roofing-connect.html#enquiry");
   assert.equal(await lead.locator("#rc-source").textContent(),"From: Project gallery");
   await lead.locator("#rc-select-tmc").click();
   assert.equal(await lead.locator("#rc-partner").inputValue(),"TMC Roofing");
   console.log("PASS_ROOFING_CONNECT_GALLERY",width);
   await leadContext.close();
 }
 await ctx.close();

 // Authenticated Roofing Connect submission path: mocked Supabase only.
 // The real page module and form validation run, but no production database or email is touched.
 const onlineContext=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 await onlineContext.route("**/auth.js",route=>route.fulfill({
   status:200,contentType:"text/javascript",
   body:`const fakeUser={id:"test-user-no-production-write",email:"qa@example.invalid",is_anonymous:false};
const enquiryRows=[];
const emptyBuilder={select(){return this},order(){return this},limit(){return Promise.resolve({data:[],error:null})}};
export const supabase={
 auth:{getUser:async()=>({data:{user:fakeUser},error:null})},
 rpc:async()=>({data:[],error:null}),
 from(table){
   if(table==="roofing_project_enquiries")return{
     insert:async payload=>{globalThis.__capturedEnquiries??=[];globalThis.__capturedEnquiries.push(payload);return{error:null}},
     select:()=>emptyBuilder,
     update:()=>({eq:async()=>({error:null})})
   };
   return{select:()=>emptyBuilder,insert:async()=>({error:null}),update:()=>({eq:async()=>({error:null})})};
 }
};`
 }));
 const online=await onlineContext.newPage();
 const onlineErrors=[];
 online.on("pageerror",err=>onlineErrors.push(err.message));
 await online.goto("http://127.0.0.1:"+port+"/roofing-connect.html");
 await online.locator("#rcOnlineOptions").waitFor({state:"visible"});
 await online.locator("#rc-area").fill("PO9");
 await online.locator("#rcOnlineConsent").check();

 // TMC selected but the separate TMC-sharing checkbox is left unticked.
 await online.locator("#rc-partner").selectOption("TMC Roofing");
 await online.locator("#rcOnlineSubmit").click();
 await online.waitForFunction(()=>window.__capturedEnquiries?.length===1);
 let captured=await online.evaluate(()=>window.__capturedEnquiries[0]);
 assert.equal(captured.preferred_company,"TMC Roofing");
 assert.equal(captured.share_with_tmc,false);
 assert.equal(captured.share_with_tmc_consent_at,null);
 console.log("PASS_ONLINE_ENQUIRY TMC selected; sharing unticked => false/null");

 // Explicitly tick the separate checkbox: only this case may carry consent and a timestamp.
 await online.locator("#rcOnlineConsent").check();
 await online.locator("#rcTmcShareConsent").check();
 await online.locator("#rcOnlineSubmit").click();
 await online.waitForFunction(()=>window.__capturedEnquiries?.length===2);
 captured=await online.evaluate(()=>window.__capturedEnquiries[1]);
 assert.equal(captured.preferred_company,"TMC Roofing");
 assert.equal(captured.share_with_tmc,true);
 assert.ok(typeof captured.share_with_tmc_consent_at==="string" && !Number.isNaN(Date.parse(captured.share_with_tmc_consent_at)));
 console.log("PASS_ONLINE_ENQUIRY explicit TMC consent => true and valid timestamp");

 // Selecting another roofing system removes the TMC preference and consent.
 await online.locator("#rcOnlineConsent").check();
 await online.locator("#rc-roof").selectOption("tile-slate");
 await online.locator("#rcOnlineSubmit").click();
 await online.waitForFunction(()=>window.__capturedEnquiries?.length===3);
 captured=await online.evaluate(()=>window.__capturedEnquiries[2]);
 assert.equal(captured.roof,"tile-slate");
 assert.equal(captured.preferred_company,"");
 assert.equal(captured.share_with_tmc,false);
 assert.equal(captured.share_with_tmc_consent_at,null);
 assert.equal(await online.locator("#rcTmcConsentWrap").isHidden(),true);
 assert.equal(await online.evaluate(()=>location.protocol),"http:");
 assert.deepEqual(onlineErrors,[]);
 console.log("PASS_ONLINE_ENQUIRY non-Built-Up roof => no TMC sharing; no page errors; mocked writes only");
 await onlineContext.close();
}finally{
 if(browser)await browser.close();
 await new Promise(resolve=>server.close(resolve));
}
if(failures.length)throw Error("Browser audit FAILED:\n"+failures.join("\n"));
console.log("PUBLIC LAUNCH QA PASSED",pages.length,"static pages, four-way category routes, mobile/desktop views, interactive check. No payment made.");
