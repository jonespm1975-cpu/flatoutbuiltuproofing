(()=>{"use strict";
const PREVIEW_ONLY=true;
const FUNCTION_URL="https://fmnmnpolngtchtdtexrl.supabase.co/functions/v1/marketplace-intake-preview";
const PUBLISHABLE_KEY="sb_publishable_fMTtbrt3iLjbC-PNj6HxRg_okFhz_0a";
const $=(id)=>document.getElementById(id);
function status(id,message,kind){const el=$(id);el.textContent=message;el.className="leads-status"+(kind?" "+kind:"");}
function validArea(value){return /^[A-Z]{1,2}[0-9][A-Z0-9]?$/i.test(String(value||"").trim());}
async function submit(form,event,statusId){
 event.preventDefault();
 if(!form.reportValidity())return;
 const area=form.elements.area;
 if(!validArea(area.value)){status(statusId,"Enter a UK outward postcode area only, such as PO7 or GU34.","error");area.focus();return;}
 const trap=form.elements.website_confirm;
 if(trap&&trap.value.trim()){status(statusId,"Your form could not be accepted. Please try again.","error");return;}
 const button=form.querySelector('button[type="submit"]');
 const original=button.textContent;
 button.disabled=true;button.textContent="Checking...";
 try{
   if(PREVIEW_ONLY){
     status(statusId,"Preview only: nothing has been sent, stored or published. Please do not enter real personal details. Online submission will be enabled only after security, owner-access and contact tests are complete.");
     return;
   }
   const response=await fetch(FUNCTION_URL,{method:"POST",headers:{apikey:PUBLISHABLE_KEY},body:new FormData(form)});
   const data=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(data.error||"The online service is temporarily unavailable.");
   status(statusId,data.message||"Your submission has been received and is waiting for review.","success");
   form.reset();
 }catch(error){
   status(statusId,error.message+" Nothing has been confirmed as submitted. Please contact flatoutbuiltuproofing@gmail.com if you need help.","error");
 }finally{
   button.disabled=false;button.textContent=original;
 }
}
$("customer-form").addEventListener("submit",event=>submit($("customer-form"),event,"customer-status"));
$("customer-form").querySelector('button[type="submit"]').disabled=false;
$("roofer-form").addEventListener("submit",event=>submit($("roofer-form"),event,"roofer-status"));
$("roofer-form").querySelector('button[type="submit"]').disabled=false;
const roof=new URLSearchParams(location.search).get("roof");
const accepted=["built-up","tile-slate","metal-sheet","liquid-applied","other"];
if(roof&&accepted.includes(roof)){
 const select=$("customer-form").elements.category;
 if(Array.from(select.options).some(option=>option.value===roof))select.value=roof;
}
})();