import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import Stripe from "npm:stripe@17.7.0";
import { readSpecialistPaymentRisk } from "./risk.ts";

const origin = "https://flatoutbuiltuproofing.co.uk";
const headers = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "authorization,apikey,content-type",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Cache-Control": "no-store",
  "Content-Type": "application/json",
  "X-Content-Type-Options": "nosniff",
  "Vary": "Origin"
};
const json = (status:number, body:unknown) => new Response(JSON.stringify(body), {status, headers});
const disciplines:Record<string,string> = {bu:"Built-Up Roofing",ts:"Tile & Slate Roofing",ms:"Metal & Sheet Roofing",la:"Liquid Applied Roofing Systems"};
const validCourse = (id:string) => /^(bu|ts|ms|la)-(0[1-9]|[1-4][0-9]|50)$/.test(id);
const prefix = (id:string) => id.slice(0,2);
const shuffle = <T>(items:T[]):T[] => {
  const a=[...items];
  for(let i=a.length-1;i>0;i--){const j=crypto.getRandomValues(new Uint32Array(1))[0]%(i+1);[a[i],a[j]]=[a[j],a[i]];}
  return a;
};
const hash = async (value:string) => {
  const bytes = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,"0")).join("");
};
const makeCertNumber = (d:string) => "FO-"+d.toUpperCase()+"-"+new Date().getUTCFullYear()+"-"+crypto.randomUUID().slice(0,8).toUpperCase();

Deno.serve(async (req:Request) => {
  if(req.method==="OPTIONS") return new Response(null,{status:204,headers});
  if(req.headers.get("origin")!==origin) return json(403,{error:"Forbidden origin"});
  if(!["GET","POST"].includes(req.method)) return json(405,{error:"Method not allowed"});
  const token=req.headers.get("authorization")?.replace(/^Bearer\s+/i,"");
  if(!token) return json(401,{error:"Sign in required"});
  const url=Deno.env.get("SUPABASE_URL")||"";
  const anon=Deno.env.get("SUPABASE_ANON_KEY")||"";
  const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
  if(!url||!anon||!service) return json(503,{error:"Learning service unavailable"});
  const userClient=createClient(url,anon,{global:{headers:{Authorization:"Bearer "+token}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:auth,error:authError}=await userClient.auth.getUser(token);
  if(authError||!auth?.user||auth.user.is_anonymous) return json(401,{error:"Sign in required"});
  const userId=auth.user.id;
  const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  const body=req.method==="POST"?await req.json().catch(()=>null):null;
  if(req.method==="POST"&&!body) return json(400,{error:"Invalid request body"});
  const params=new URL(req.url).searchParams;
  const action=String(body?.action||params.get("action")||"");
  const courseId=String(body?.course_id||params.get("course")||"");
  const discipline=String(body?.discipline||params.get("discipline")||"");
  
  async function loadCourse(id:string){
    if(!validCourse(id)) return {error:"Invalid course",status:404};
    const {data:row,error}=await admin.from("academy_course_content_private")
      .select("course_id,title,discipline,content,review_status,nfrc_dependent,release_locked,checkout_enabled")
      .eq("course_id",id).maybeSingle();
    if(error) return {error:"Course content unavailable",status:503};
    if(!row) return {error:"Course not found",status:404};
    if(row.nfrc_dependent===true) return {error:"Excluded technical content is not available",status:403};
    if(row.release_locked===true||row.review_status!=="approved") return {error:"Course is locked pending competent content review",status:423};
    const course=row.content;
    if(!course||!Array.isArray(course.sections)||!Array.isArray(course.assessment)) return {error:"Course content is incomplete",status:503};
    return {row,course,status:200};
  }

  async function verifyPurchase(id:string){
    const {data:access,error}=await userClient.from("course_access")
      .select("id,stripe_checkout_session_id")
      .eq("user_id",userId).eq("course_id",id)
      .like("stripe_checkout_session_id","cs_live_%").limit(1);
    if(error) return {ok:false,status:503,error:"Course access unavailable"};
    if(!access?.length) return {ok:false,status:403,error:"Individual verified course purchase required"};
    const key=Deno.env.get("STRIPE_SECRET_KEY")||"";
    if(!key.startsWith("sk_live_")&&!key.startsWith("rk_live_")) return {ok:false,status:503,error:"Payment verification unavailable"};
    try{
      const stripe=new Stripe(key,{apiVersion:"2025-03-31.basil"});
      const session=await stripe.checkout.sessions.retrieve(access[0].stripe_checkout_session_id);
      if(session.metadata?.specialist_course!=="true"||session.metadata?.course_id!==id||session.client_reference_id!==userId||session.metadata?.supabase_user_id!==userId)
        return {ok:false,status:403,error:"Purchase identity mismatch"};
      const risk=await readSpecialistPaymentRisk(stripe,session,true);
      if(!["active","partial_refund_active"].includes(risk)) return {ok:false,status:risk==="review"?503:403,error:"Course payment requires reconciliation"};
      return {ok:true,status:200};
    }catch{return {ok:false,status:503,error:"Payment verification unavailable"};}
  }

  async function requireCourse(id:string){
    const c=await loadCourse(id);
    if(c.status!==200) return c;
    const p=await verifyPurchase(id);
    if(!p.ok) return {error:p.error,status:p.status};
    return c;
  }

  async function issueTwoCourseCertificates(d:string){
    const {data:completed,error}=await admin.from("course_completions").select("course_id,completed_at")
      .eq("user_id",userId).like("course_id",d+"-%").order("completed_at",{ascending:true}).order("course_id",{ascending:true});
    if(error) throw new Error("Completion records unavailable");
    const pairs=[];
    for(let i=0;i+1<(completed||[]).length;i+=2){
      const ids=[completed[i].course_id,completed[i+1].course_id];
      const key=userId+":two_course:"+d+":"+ids.join(":");
      const {data:existing}=await admin.from("academy_certificates").select("certificate_number,course_ids,course_titles,discipline")
        .eq("certificate_key",key).maybeSingle();
      if(existing){pairs.push(existing);continue;}
      const {data:courseRows,error:courseRowsError}=await admin.from("academy_course_content_private")
        .select("course_id,title").in("course_id",ids);
      if(courseRowsError||!courseRows||courseRows.length!==2)throw new Error("Certificate course titles unavailable");
      const titleMap=new Map(courseRows.map((x:any)=>[x.course_id,x.title]));
      const courseTitles=ids.map(id=>titleMap.get(id));
      if(courseTitles.some(x=>!x))throw new Error("Certificate course title missing");
      const verifyToken=crypto.randomUUID()+crypto.randomUUID();
      const tokenHash=await hash(verifyToken);
      const certificateNumber=makeCertNumber(d);
      const {data:inserted,error:insertError}=await admin.from("academy_certificates").insert({
        user_id:userId,certificate_type:"two_course",certificate_number:certificateNumber,
        course_ids:ids,course_titles:courseTitles,verification_token_hash:tokenHash,discipline:d,certificate_key:key
      }).select("certificate_number,course_ids,course_titles,discipline").single();
      if(insertError){
        const {data:race}=await admin.from("academy_certificates").select("certificate_number,course_ids,course_titles,discipline").eq("certificate_key",key).maybeSingle();
        if(race)pairs.push(race);else throw new Error("Certificate issuance failed");
      }else pairs.push({...inserted,verification_code:verifyToken});
    }
    return pairs;
  }

  async function courseProgress(id:string){
    const [{data:lessons,error:lerr},{data:completion,error:cerr},{data:certificates,error:berr}] = await Promise.all([
      admin.from("course_lesson_progress").select("lesson_key,status,progress_percent,started_at,completed_at").eq("user_id",userId).eq("course_id",id).order("lesson_key"),
      admin.from("course_completions").select("completed_at,final_knowledge_check_score").eq("user_id",userId).eq("course_id",id).maybeSingle(),
      admin.from("academy_certificates").select("certificate_number,certificate_type,course_ids,course_titles,issued_at,discipline").eq("user_id",userId).contains("course_ids",[id])
    ]);
    if(lerr||cerr||berr) throw new Error("Progress records unavailable");
    return {course_id:id,lessons:lessons||[],completion:completion||null,certificates:certificates||[]};
  }

  if(action==="dashboard"&&req.method==="GET"){
    const [{data:progress,error:pErr},{data:completions,error:cErr},{data:certificates,error:bErr},{data:attempts,error:aErr}] = await Promise.all([
      admin.from("course_lesson_progress").select("course_id,lesson_key,status,progress_percent,started_at,completed_at").eq("user_id",userId).order("updated_at",{ascending:false}),
      admin.from("course_completions").select("course_id,completed_at,final_knowledge_check_score").eq("user_id",userId).order("completed_at",{ascending:false}),
      admin.from("academy_certificates").select("certificate_number,certificate_type,course_ids,issued_at,discipline").eq("user_id",userId).order("issued_at",{ascending:false}),
      admin.from("academy_assessment_attempts").select("assessment_type,course_id,discipline,score_percent,passed,submitted_at,next_attempt_at").eq("user_id",userId).order("submitted_at",{ascending:false})
    ]);
    if(pErr||cErr||bErr||aErr) return json(503,{error:"Dashboard records unavailable"});
    return json(200,{progress:progress||[],completions:completions||[],certificates:certificates||[],assessments:attempts||[]});
  }

  if(action==="progress"&&req.method==="GET"){
    const c=await requireCourse(courseId);
    if(c.status!==200)return json(c.status,{error:c.error});
    try{return json(200,await courseProgress(courseId));}catch{return json(503,{error:"Progress records unavailable"});}
  }

  if(req.method!=="POST") return json(400,{error:"Unknown action"});
  
  if(["start_section","heartbeat","complete_section","start_course_assessment","submit_course_assessment"].includes(action)){
    const c=await requireCourse(courseId);
    if(c.status!==200)return json(c.status,{error:c.error});
    const sectionCount=c.course.sections.length;
    if(sectionCount!==4)return json(503,{error:"Course section structure is not approved"});
    const d=prefix(courseId);
    if(action==="start_section"||action==="heartbeat"||action==="complete_section"){
      const n=Number(body?.section_number);
      if(!Number.isInteger(n)||n<1||n>4)return json(400,{error:"Invalid section number"});
      const lessonKey="section-"+String(n).padStart(2,"0");
      const now=new Date();
      if(action==="start_section"){
        const {data:old}=await admin.from("academy_lesson_sessions").select("*")
          .eq("user_id",userId).eq("course_id",courseId).eq("lesson_key",lessonKey).maybeSingle();
        if(old?.completed_at)return json(200,{section_number:n,completed:true,accumulated_seconds:old.accumulated_seconds});
        const {data:session,error}=await admin.from("academy_lesson_sessions").upsert({
          user_id:userId,course_id:courseId,lesson_key:lessonKey,
          started_at:old?.started_at||now.toISOString(),last_seen_at:now.toISOString(),
          accumulated_seconds:old?.accumulated_seconds||0
        },{onConflict:"user_id,course_id,lesson_key"}).select("*").single();
        if(error)return json(503,{error:"Could not start lesson section"});
        await admin.from("course_lesson_progress").upsert({
          user_id:userId,course_id:courseId,lesson_key:lessonKey,status:"in_progress",
          progress_percent:Math.min(99,Math.floor((session.accumulated_seconds/60)*100)),
          started_at:session.started_at,completed_at:null,updated_at:now.toISOString()
        },{onConflict:"user_id,course_id,lesson_key"});
        return json(200,{section_number:n,started:true,accumulated_seconds:session.accumulated_seconds});
      }
      const {data:session,error}=await admin.from("academy_lesson_sessions").select("*")
        .eq("user_id",userId).eq("course_id",courseId).eq("lesson_key",lessonKey).maybeSingle();
      if(error||!session)return json(409,{error:"Start this lesson section first"});
      if(session.completed_at)return json(200,{section_number:n,completed:true,accumulated_seconds:session.accumulated_seconds});
      const elapsed=Math.max(0,Math.floor((now.getTime()-new Date(session.last_seen_at).getTime())/1000));
      if(action==="heartbeat"){
        const add=elapsed>=5?Math.min(60,elapsed):0;
        const total=Math.min(7200,session.accumulated_seconds+add);
        const {data:updated,error:updateError}=await admin.from("academy_lesson_sessions").update({accumulated_seconds:total,last_seen_at:now.toISOString()})
          .eq("id",session.id).eq("last_seen_at",session.last_seen_at).select("id").maybeSingle();
        if(updateError)return json(503,{error:"Lesson activity could not be saved"});
        if(!updated)return json(409,{error:"Lesson activity was updated by another request; retry the heartbeat"});
        await admin.from("course_lesson_progress").upsert({
          user_id:userId,course_id:courseId,lesson_key:lessonKey,status:"in_progress",
          progress_percent:Math.min(99,Math.floor((total/60)*100)),started_at:session.started_at,updated_at:now.toISOString()
        },{onConflict:"user_id,course_id,lesson_key"});
        return json(200,{section_number:n,accumulated_seconds:total,seconds_added:add});
      }
      if(session.accumulated_seconds<60)return json(409,{error:"Complete at least 60 seconds of tracked study time in this section",seconds_recorded:session.accumulated_seconds});
      const {error:doneError}=await admin.from("academy_lesson_sessions").update({completed_at:now.toISOString(),last_seen_at:now.toISOString()}).eq("id",session.id);
      if(doneError)return json(503,{error:"Section completion could not be saved"});
      const {error:progressError}=await admin.from("course_lesson_progress").upsert({
        user_id:userId,course_id:courseId,lesson_key:lessonKey,status:"completed",progress_percent:100,
        started_at:session.started_at,completed_at:now.toISOString(),updated_at:now.toISOString()
      },{onConflict:"user_id,course_id,lesson_key"});
      if(progressError)return json(503,{error:"Section progress could not be saved"});
      return json(200,{section_number:n,completed:true,accumulated_seconds:session.accumulated_seconds});
    }

    if(action==="start_course_assessment"){
      const {data:done,error}=await admin.from("academy_lesson_sessions").select("lesson_key,completed_at")
        .eq("user_id",userId).eq("course_id",courseId).not("completed_at","is",null);
      if(error)return json(503,{error:"Lesson progress unavailable"});
      const keys=new Set((done||[]).map((x:any)=>x.lesson_key));
      if(!["section-01","section-02","section-03","section-04"].every(k=>keys.has(k)))return json(409,{error:"Complete all four lesson sections before the knowledge check"});
      const source=Array.isArray(c.course.assessment)?c.course.assessment:[];
      if(source.length<5)return json(503,{error:"Assessment question set is incomplete"});
      const selected=shuffle(source).slice(0,5);
      const questions=[];const answers=[];
      for(const q of selected){
        const opts=shuffle(q.options.map((v:string,i:number)=>({v,correct:i===q.correct})));
        const correct=opts.findIndex((x:any)=>x.correct);
        questions.push({question:q.question,options:opts.map((x:any)=>x.v)});
        answers.push(correct);
      }
      const {data:session,error:sessionError}=await admin.from("academy_assessment_sessions").insert({
        user_id:userId,assessment_type:"course",course_id:courseId,discipline:d,
        question_payload:questions,correct_answers:answers
      }).select("session_id,expires_at").single();
      if(sessionError)return json(503,{error:"Assessment could not be started"});
      return json(200,{session_id:session.session_id,expires_at:session.expires_at,questions});
    }

    if(action==="submit_course_assessment"){
      const sessionId=String(body?.session_id||"");
      const answers=body?.answers;
      if(!/^[0-9a-f-]{36}$/i.test(sessionId)||!Array.isArray(answers))return json(400,{error:"Invalid assessment submission"});
      const {data:session,error:sessionError}=await admin.from("academy_assessment_sessions").select("*")
        .eq("session_id",sessionId).eq("user_id",userId).eq("assessment_type","course").eq("course_id",courseId).maybeSingle();
      if(sessionError||!session)return json(404,{error:"Assessment session not found"});
      if(session.consumed_at)return json(409,{error:"Assessment session has already been submitted"});
      if(new Date(session.expires_at).getTime()<Date.now())return json(410,{error:"Assessment session expired"});
      const correct:number[]=session.correct_answers;
      if(answers.length!==correct.length||answers.some((x:any)=>!Number.isInteger(x)||x<0||x>3))return json(400,{error:"Answer set is invalid"});
      const consumed=await admin.from("academy_assessment_sessions").update({consumed_at:new Date().toISOString()})
        .eq("session_id",sessionId).is("consumed_at",null).select("session_id").maybeSingle();
      if(consumed.error||!consumed.data)return json(409,{error:"Assessment session already used"});
      const score=Math.round(answers.reduce((n:number,a:number,i:number)=>n+(a===correct[i]?1:0),0)/correct.length*100);
      const passed=score>=80;
      const {data:attempt,error:attemptError}=await admin.from("academy_assessment_attempts").insert({
        user_id:userId,assessment_type:"course",course_id:courseId,discipline:prefix(courseId),
        assessment_version:"course-general-learning-v1",score_percent:score,passed,next_attempt_at:null
      }).select("id,score_percent,passed,submitted_at").single();
      if(attemptError)return json(503,{error:"Assessment result could not be recorded"});
      let completion=null;let certificates=[];
      if(passed){
        const {data:done,error:doneError}=await admin.from("academy_lesson_sessions").select("lesson_key,completed_at")
          .eq("user_id",userId).eq("course_id",courseId).not("completed_at","is",null);
        if(doneError)return json(503,{error:"Lesson progress could not be verified"});
        const keys=new Set((done||[]).map((x:any)=>x.lesson_key));
        if(!["section-01","section-02","section-03","section-04"].every(k=>keys.has(k)))return json(409,{error:"Lesson completion requirements were not met"});
        const {error:completionError}=await admin.from("course_completions").upsert({
          user_id:userId,course_id:courseId,final_knowledge_check_score:score
        },{onConflict:"user_id,course_id",ignoreDuplicates:true});
        if(completionError)return json(503,{error:"Course completion could not be recorded"});
        const {data:storedCompletion,error:readCompletionError}=await admin.from("course_completions")
          .select("course_id,completed_at,final_knowledge_check_score").eq("user_id",userId).eq("course_id",courseId).single();
        if(readCompletionError)return json(503,{error:"Course completion could not be verified"});
        completion=storedCompletion;
        try{certificates=await issueTwoCourseCertificates(prefix(courseId));}catch{return json(503,{error:"Course passed but certificate issuance needs retry"});}
      }
      return json(200,{attempt,passed,completion,certificates});
    }
  }

  if(action==="start_final_exam"){
    if(!["bu","ts","ms","la"].includes(discipline))return json(400,{error:"Select a valid roofing discipline"});
    const {data:completions,error}=await admin.from("course_completions").select("course_id").eq("user_id",userId).like("course_id",discipline+"-%");
    if(error)return json(503,{error:"Course completion records unavailable"});
    const completed=new Set((completions||[]).map((x:any)=>x.course_id));
    const required=Array.from({length:50},(_,i)=>discipline+"-"+String(i+1).padStart(2,"0"));
    if(!required.every(id=>completed.has(id)))return json(409,{error:"Complete all 50 courses in this discipline before the final exam",completed:required.filter(id=>completed.has(id)).length,required:50});
    const {data:releaseRows,error:releaseError}=await admin.from("academy_course_content_private")
      .select("course_id,review_status,nfrc_dependent,release_locked").in("course_id",required);
    if(releaseError||!releaseRows||releaseRows.length!==50)return json(503,{error:"Current discipline release status could not be verified"});
    const lockedCourses=releaseRows.filter((x:any)=>x.nfrc_dependent||x.release_locked||x.review_status!=="approved").map((x:any)=>x.course_id);
    if(lockedCourses.length)return json(423,{error:"The discipline final exam remains locked until every course is approved and released",locked_courses:lockedCourses});
    const {data:last,error:lastError}=await admin.from("academy_assessment_attempts").select("next_attempt_at,passed")
      .eq("user_id",userId).eq("assessment_type","final_academy").eq("discipline",discipline)
      .order("submitted_at",{ascending:false}).limit(1).maybeSingle();
    if(lastError)return json(503,{error:"Exam attempt history unavailable"});
    if(last?.passed)return json(409,{error:"This discipline final examination has already been passed"});
    if(last&&!last.passed&&last.next_attempt_at&&new Date(last.next_attempt_at).getTime()>Date.now())
      return json(429,{error:"A 24-hour retake delay applies after a failed final exam",next_attempt_at:last.next_attempt_at});
    const {data:activeSessions,error:activeError}=await admin.from("academy_assessment_sessions").select("session_id")
      .eq("user_id",userId).eq("assessment_type","final_academy").eq("discipline",discipline)
      .is("consumed_at",null).gt("expires_at",new Date().toISOString()).limit(1);
    if(activeError)return json(503,{error:"Active exam session check unavailable"});
    if(activeSessions?.length)return json(409,{error:"You already have an active final examination session"});
    const {data:pool,error:poolError}=await admin.from("academy_final_exam_question_bank_private")
      .select("id,source_course_id,question,options,correct_index,rationale,content_version")
      .eq("discipline",discipline).eq("active",true).eq("approved",true).limit(1000);
    if(poolError)return json(503,{error:"Final exam question bank unavailable"});
    const unique=new Map<string,any>();
    for(const q of pool||[])unique.set(String(q.question).trim().toLowerCase(),q);
    const courseCoverage=new Map<string,number>();
    for(const q of unique.values())courseCoverage.set(q.source_course_id,(courseCoverage.get(q.source_course_id)||0)+1);
    const missingCoverage=required.filter(id=>(courseCoverage.get(id)||0)<2);
    if(unique.size<100||missingCoverage.length)
      return json(503,{error:"Final exam is not ready: load at least two unique reviewed questions for each of the 50 courses in this discipline (100 minimum)",available_unique_questions:unique.size,required_unique_questions:100,courses_below_question_coverage:missingCoverage});
    const selected:any[]=[];
    for(const courseId of required){
      const courseQuestions=shuffle([...unique.values()].filter((q:any)=>q.source_course_id===courseId));
      if(courseQuestions.length<2)return json(503,{error:"Final exam question coverage is incomplete for "+courseId});
      selected.push(courseQuestions[0]);
    }
    const questions=[];const correctAnswers=[];
    for(const q of shuffle(selected)){
      const opts=shuffle(q.options.map((v:string,i:number)=>({v,correct:i===q.correct_index})));
      correctAnswers.push(opts.findIndex((x:any)=>x.correct));
      questions.push({question:q.question,options:opts.map((x:any)=>x.v),source_course_id:q.source_course_id});
    }
    const {data:session,error:sessionError}=await admin.from("academy_assessment_sessions").insert({
      user_id:userId,assessment_type:"final_academy",course_id:null,discipline,
      question_payload:questions,correct_answers:correctAnswers
    }).select("session_id,expires_at").single();
    if(sessionError)return json(503,{error:"Final exam session could not be started"});
    return json(200,{session_id:session.session_id,expires_at:session.expires_at,discipline,question_count:50,pass_mark:90,questions});
  }

  if(action==="submit_final_exam"){
    const sessionId=String(body?.session_id||"");
    const answers=body?.answers;
    if(!/^[0-9a-f-]{36}$/i.test(sessionId)||!Array.isArray(answers))return json(400,{error:"Invalid final exam submission"});
    const {data:session,error:sessionError}=await admin.from("academy_assessment_sessions").select("*")
      .eq("session_id",sessionId).eq("user_id",userId).eq("assessment_type","final_academy").maybeSingle();
    if(sessionError||!session)return json(404,{error:"Final exam session not found"});
    if(session.consumed_at)return json(409,{error:"Final exam session has already been submitted"});
    if(new Date(session.expires_at).getTime()<Date.now())return json(410,{error:"Final exam session expired"});
    const d=session.discipline;
    const requiredNow=Array.from({length:50},(_,i)=>d+"-"+String(i+1).padStart(2,"0"));
    const {data:releaseRows,error:releaseError}=await admin.from("academy_course_content_private")
      .select("course_id,review_status,nfrc_dependent,release_locked").in("course_id",requiredNow);
    if(releaseError||!releaseRows||releaseRows.length!==50)return json(503,{error:"Current discipline release status could not be verified"});
    if(releaseRows.some((x:any)=>x.nfrc_dependent||x.release_locked||x.review_status!=="approved"))
      return json(423,{error:"The discipline final exam was locked before submission"});
    const correct:number[]=session.correct_answers;
    if(correct.length!==50||answers.length!==50||answers.some((x:any)=>!Number.isInteger(x)||x<0||x>3))return json(400,{error:"Final exam requires 50 valid answers"});
    const consumed=await admin.from("academy_assessment_sessions").update({consumed_at:new Date().toISOString()})
      .eq("session_id",sessionId).is("consumed_at",null).select("session_id").maybeSingle();
    if(consumed.error||!consumed.data)return json(409,{error:"Final exam session already used"});
    const score=Math.round(answers.reduce((n:number,a:number,i:number)=>n+(a===correct[i]?1:0),0)/50*100);
    const passed=score>=90;
    const nextAttempt=passed?null:new Date(Date.now()+24*60*60*1000).toISOString();
    const {data:attempt,error:attemptError}=await admin.from("academy_assessment_attempts").insert({
      user_id:userId,assessment_type:"final_academy",course_id:null,discipline:d,
      assessment_version:"discipline-final-50q-v1",score_percent:score,passed,next_attempt_at:nextAttempt
    }).select("id,score_percent,passed,submitted_at,next_attempt_at").single();
    if(attemptError)return json(503,{error:"Final exam result could not be recorded"});
    let certificate=null;
    if(passed){
      const {data:done,error:doneError}=await admin.from("course_completions").select("course_id")
        .eq("user_id",userId).like("course_id",d+"-%");
      if(doneError)return json(503,{error:"Final course completion check failed"});
      const ids=new Set((done||[]).map((x:any)=>x.course_id));
      const all=Array.from({length:50},(_,i)=>d+"-"+String(i+1).padStart(2,"0"));
      if(!all.every(id=>ids.has(id)))return json(409,{error:"All 50 course completions must still be present"});
      const {data:courseRows,error:courseRowsError}=await admin.from("academy_course_content_private")
        .select("course_id,title").in("course_id",all);
      if(courseRowsError||!courseRows||courseRows.length!==50)return json(503,{error:"Final certificate course titles unavailable"});
      const titleMap=new Map(courseRows.map((x:any)=>[x.course_id,x.title]));
      const courseTitles=all.map(id=>titleMap.get(id));
      if(courseTitles.some(x=>!x))return json(503,{error:"Final certificate course title missing"});
      const verifyToken=crypto.randomUUID()+crypto.randomUUID();
      const tokenHash=await hash(verifyToken);
      const key=userId+":final_academy:"+d;
      const {data:issued,error:certError}=await admin.from("academy_certificates").upsert({
        user_id:userId,certificate_type:"final_academy",certificate_number:makeCertNumber(d),
        course_ids:all,course_titles:courseTitles,assessment_attempt_id:attempt.id,verification_token_hash:tokenHash,
        discipline:d,certificate_key:key
      },{onConflict:"certificate_key",ignoreDuplicates:true}).select("certificate_number,certificate_type,course_ids,course_titles,issued_at,discipline").maybeSingle();
      if(certError)return json(503,{error:"Final certificate could not be issued"});
      certificate=issued?{...issued,verification_code:verifyToken}:null;
      if(!issued){
        const {data:existing}=await admin.from("academy_certificates").select("certificate_number,certificate_type,course_ids,course_titles,issued_at,discipline").eq("certificate_key",key).maybeSingle();
        certificate=existing;
      }
    }
    return json(200,{attempt,passed,pass_mark:90,next_attempt_at:nextAttempt,certificate});
  }

  return json(400,{error:"Unknown action"});
});
