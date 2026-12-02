import {readSpecialistPaymentRisk} from "./risk.ts";
import Stripe from "npm:stripe@17.7.0";
// Private specialist course draft content. Never expose the content in the public static repository.
import {createClient} from "npm:@supabase/supabase-js@2.49.4";
const origin="https://flatoutbuiltuproofing.co.uk";
const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization,apikey,content-type","Access-Control-Allow-Methods":"GET,OPTIONS","Cache-Control":"no-store","Content-Type":"application/json","X-Content-Type-Options":"nosniff","Vary":"Origin"};
const catalogue={};
const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers});
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="GET")return json(405,{error:"Method not allowed"});
 if(req.headers.get("origin")!==origin)return json(403,{error:"Forbidden origin"});
 const token=req.headers.get("authorization")?.replace(/^Bearer /,"");
 if(!token)return json(401,{error:"Sign in required"});
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY");
 if(!url||!anon)return json(503,{error:"Service unavailable"});
 const client=createClient(url,anon,{global:{headers:{Authorization:"Bearer "+token}},auth:{persistSession:false,autoRefreshToken:false}});
 const {data:auth,error:identityError}=await client.auth.getUser(token);
 if(identityError||!auth?.user||auth.user.is_anonymous)return json(401,{error:"Sign in required"});
 const id=new URL(req.url).searchParams.get("course")||"";
 if(!/^(bu|ts|ms|la)-(0[1-9]|[1-4][0-9]|50)$/.test(id))return json(404,{error:"Course not found"});
 const serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
 if(!serviceKey)return json(503,{error:"Course service unavailable"});
 const admin=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:record,error:recordError}=await admin.from("academy_course_content_private").select("course_id,title,discipline,content,review_status,nfrc_dependent,release_locked,checkout_enabled").eq("course_id",id).maybeSingle();
 if(recordError)return json(503,{error:"Course content unavailable"});
 if(!record)return json(404,{error:"Course not found"});
 if(record.nfrc_dependent===true)return json(403,{error:"This course contains excluded technical material"});
 const course=record.content;
 if(!course||!Array.isArray(course.sections)||!Array.isArray(course.assessment))return json(503,{error:"Course content is incomplete"});
 const learnerCourse={...course,id:record.course_id,title:record.title,discipline:record.discipline,assessment:course.assessment.map((q:any)=>({question:q.question,options:q.options}))};
 const ownerPreview=auth.user.email_confirmed_at!==null&&auth.user.email?.toLowerCase()==="flatoutbuiltuproofing@gmail.com";
 if(ownerPreview)return json(200,{course:learnerCourse,entitled:true,owner_preview:true,preview_only:true});
 if(record.release_locked===true||record.review_status!=="approved")return json(423,{error:"Course is locked pending competent content review"});
 const {data:access,error}=await client.from("course_access").select("id,stripe_checkout_session_id").eq("user_id",auth.user.id).eq("course_id",id).like("stripe_checkout_session_id","cs_live_%").limit(1);
 if(error)return json(503,{error:"Course access unavailable"});
 if(!access?.length)return json(403,{error:"Individual verified course purchase required"});
 const key=Deno.env.get("STRIPE_SECRET_KEY")||"";
 if(!key.startsWith("sk_live_")&&!key.startsWith("rk_live_"))return json(503,{error:"Payment verification unavailable"});
 try{
  const stripe=new Stripe(key,{apiVersion:"2025-03-31.basil"});
  const session=await stripe.checkout.sessions.retrieve(access[0].stripe_checkout_session_id);
  if(session.metadata?.specialist_course!=="true"||session.metadata?.course_id!==id||session.client_reference_id!==auth.user.id||session.metadata?.supabase_user_id!==auth.user.id)return json(403,{error:"Purchase identity mismatch"});
  const risk=await readSpecialistPaymentRisk(stripe,session,true);
  if(!["active","partial_refund_active"].includes(risk))return json(risk==="review"?503:403,{error:"Course payment requires reconciliation"});
 }catch{return json(503,{error:"Payment verification unavailable"});}
 return json(200,{course:learnerCourse,entitled:true});
});