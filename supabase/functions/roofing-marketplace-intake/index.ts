import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SECRET_KEYS_RAW = Deno.env.get("SUPABASE_SECRET_KEYS");
let secretKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
if (SECRET_KEYS_RAW) {
  try {
    const keys = JSON.parse(SECRET_KEYS_RAW);
    secretKey = keys.default ?? Object.values(keys)[0] ?? secretKey;
  } catch {
    // Fall back to the legacy service-role environment variable.
  }
}
if (!SUPABASE_URL || !secretKey) {
  throw new Error("Supabase server credentials are not configured.");
}

const allowedOrigins = new Set([
  "https://flatoutbuiltuproofing.co.uk",
  "https://www.flatoutbuiltuproofing.co.uk",
  "https://jonespm1975-cpu.github.io",
  "http://localhost:8080",
  "http://127.0.0.1:8080",
]);

// Use the project secret as an API key only. The custom fetch removes the
// Authorization header so new sb_secret_* keys are never mis-sent as JWTs.
const admin = createClient(SUPABASE_URL, secretKey, {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  global: {
    fetch: (input, init = {}) => {
      const headers = new Headers(init.headers);
      headers.delete("authorization");
      headers.set("apikey", secretKey);
      return fetch(input, { ...init, headers });
    },
  },
});

const corsHeaders = (origin: string) => ({
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin",
});

function jsonResponse(origin: string, body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function clean(value: FormDataEntryValue | null, max: number): string {
  return String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
}

function validEmail(value: string): boolean {
  return value.length >= 3 && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function validPhone(value: string): boolean {
  return value.length >= 7 && value.length <= 30 && /^[+0-9() .-]+$/.test(value);
}

function validArea(value: string): boolean {
  return /^[A-Z]{1,2}[0-9][A-Z0-9]?$/.test(value);
}

function contactFields(form: FormData) {
  const preference = clean(form.get("contact_preference"), 10);
  const email = clean(form.get("contact_email"), 254).toLowerCase();
  const phone = clean(form.get("contact_phone"), 30);
  if (!["email", "phone", "both"].includes(preference)) throw new Error("Choose how you would like companies to contact you.");
  const contactEmail = preference === "phone" ? null : email;
  const contactPhone = preference === "email" ? null : phone;
  if (contactEmail && !validEmail(contactEmail)) throw new Error("Enter a valid contact email address.");
  if (contactPhone && !validPhone(contactPhone)) throw new Error("Enter a valid contact phone number.");
  if (preference === "email" && !contactEmail) throw new Error("Enter your email address.");
  if (preference === "phone" && !contactPhone) throw new Error("Enter your phone number.");
  if (preference === "both" && (!contactEmail || !contactPhone)) throw new Error("Enter both your email address and phone number.");
  return { contact_preference: preference, contact_email: contactEmail, contact_phone: contactPhone };
}

async function digestClientIp(req: Request): Promise<string> {
  const rawIp = (
    req.headers.get("cf-connecting-ip") ??
    req.headers.get("x-real-ip") ??
    req.headers.get("x-forwarded-for")?.split(",")[0] ??
    ""
  ).trim();
  if (!rawIp) throw new Error("We could not verify the connection. Please retry from the website.");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secretKey),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signed = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawIp));
  return Array.from(new Uint8Array(signed), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function enforceLimit(req: Request, kind: "job" | "worker" | "event") {
  const keyDigest = await digestClientIp(req);
  const limits = {
    job: { max: 3, seconds: 3600 },
    worker: { max: 2, seconds: 86400 },
    event: { max: 120, seconds: 3600 },
  } as const;
  const limit = limits[kind];
  const { data, error } = await admin.rpc("roofing_marketplace_rate_limit_allow", {
    p_key_digest: keyDigest,
    p_kind: kind,
    p_max_requests: limit.max,
    p_window_seconds: limit.seconds,
  });
  if (error) {
    console.error("Marketplace rate-limit service unavailable.");
    throw new Error("The marketplace is temporarily unavailable. Please retry later.");
  }
  if (data !== true) {
    throw new Error("Too many submissions from this connection. Please try again later.");
  }
}

function extensionFor(file: File): string | null {
  if (file.type === "image/jpeg") return "jpg";
  if (file.type === "image/png") return "png";
  if (file.type === "image/webp") return "webp";
  return null;
}

async function validImage(file: File): Promise<boolean> {
  if (file.size <= 0 || file.size > 5 * 1024 * 1024) return false;
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (file.type === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (file.type === "image/png") return bytes.slice(0, 8).join(",") === "137,80,78,71,13,10,26,10";
  if (file.type === "image/webp") {
    return new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF" &&
      new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP";
  }
  return false;
}

async function removeUploaded(paths: string[]) {
  if (!paths.length) return;
  const { error } = await admin.storage.from("roofing-marketplace-photos").remove(paths);
  if (error) console.error("Marketplace photo cleanup was incomplete.");
}

async function recordEvent(eventName: string, resourceType: "job" | "worker" | "marketplace") {
  const { error } = await admin.from("roofing_marketplace_events").insert({
    event_name: eventName,
    resource_type: resourceType,
  });
  if (error) console.error("Marketplace analytics event could not be recorded.");
}

async function submitJob(req: Request, origin: string, form: FormData) {
  await enforceLimit(req, "job");
  if (clean(form.get("website"), 200)) throw new Error("Submission could not be accepted.");
  if (clean(form.get("direct_contact_consent"), 5) !== "yes") throw new Error("Please confirm that approved companies may contact you directly.");

  const customerName = clean(form.get("customer_name"), 100);
  const area = clean(form.get("area"), 4).toUpperCase();
  const roofSystem = clean(form.get("roof_system"), 40);
  const propertyType = clean(form.get("property_type"), 20);
  const workType = clean(form.get("work_type"), 100);
  const timescale = clean(form.get("timescale"), 80);
  const detail = clean(form.get("detail"), 800);
  const contact = contactFields(form);
  if (customerName.length < 2) throw new Error("Enter your name.");
  if (!validArea(area)) throw new Error("Enter a UK outward postcode area, such as PO9 or SW1A.");
  if (!["Built-up roofing", "Tile & slate roofing", "Metal & sheet roofing", "Liquid applied roofing"].includes(roofSystem)) throw new Error("Choose a valid roofing system.");
  if (!["Residential", "Commercial", "Industrial", "Other"].includes(propertyType)) throw new Error("Choose a valid property type.");
  if (workType.length < 3 || timescale.length < 3) throw new Error("Complete the work required and timescale fields.");

  const allFiles = form.getAll("photos");
  const files = allFiles.filter((entry): entry is File => entry instanceof File && entry.size > 0);
  if (allFiles.some((entry) => !(entry instanceof File) && String(entry).trim())) throw new Error("One or more photo uploads are invalid.");
  if (files.length > 4) throw new Error("Upload no more than four roof photographs.");
  let totalBytes = 0;
  for (const file of files) {
    totalBytes += file.size;
    if (!extensionFor(file) || !(await validImage(file))) throw new Error("Use genuine JPG, PNG or WebP photographs only.");
  }
  if (totalBytes > 16 * 1024 * 1024) throw new Error("The combined photograph size must be 16 MB or less.");

  const id = crypto.randomUUID();
  const paths: string[] = [];
  try {
    for (const file of files) {
      const path = `${id}/${crypto.randomUUID()}.${extensionFor(file)}`;
      const { error } = await admin.storage.from("roofing-marketplace-photos").upload(path, file, {
        contentType: file.type,
        upsert: false,
        cacheControl: "3600",
      });
      if (error) throw new Error("A photograph could not be stored securely. Please retry without that file.");
      paths.push(path);
    }
    const { error } = await admin.from("roofing_marketplace_jobs").insert({
      id,
      customer_name: customerName,
      ...contact,
      area,
      roof_system: roofSystem,
      property_type: propertyType,
      work_type: workType,
      timescale,
      detail,
      photo_paths: paths,
      direct_contact_consent: true,
      consent_version: "roofing-marketplace-contact-v1-2026-12-09",
    });
    if (error) throw new Error("Your enquiry could not be saved. Please check the details and retry.");
  } catch (error) {
    await removeUploaded(paths);
    throw error;
  }
  await recordEvent("job_posted", "job");
  return jsonResponse(origin, { ok: true, id, message: "Your roofing job is listed for approved companies to review and contact you directly." }, 201);
}

async function submitWorker(req: Request, origin: string, form: FormData) {
  await enforceLimit(req, "worker");
  if (clean(form.get("website"), 200)) throw new Error("Submission could not be accepted.");
  if (clean(form.get("direct_contact_consent"), 5) !== "yes") throw new Error("Please confirm that approved companies may contact you directly.");

  const workerName = clean(form.get("worker_name"), 100);
  const area = clean(form.get("area"), 4).toUpperCase();
  const coverage = clean(form.get("coverage"), 120);
  const speciality = clean(form.get("speciality"), 40);
  const experience = clean(form.get("experience"), 30);
  const availability = clean(form.get("availability"), 30);
  const bio = clean(form.get("bio"), 600);
  const contact = contactFields(form);
  if (workerName.length < 2) throw new Error("Enter your name.");
  if (!validArea(area)) throw new Error("Enter a UK outward postcode area, such as PO9 or SW1A.");
  if (coverage.length < 2) throw new Error("Enter the areas you can travel to.");
  if (!["Built-up roofing", "Tile & slate", "Metal & sheet", "Liquid applied", "Multiple systems", "Apprentice / learner", "Other roofing trade"].includes(speciality)) throw new Error("Choose a valid roofing trade.");
  if (!["Learning / apprentice", "Under 5 years", "5–10 years", "10–20 years", "20+ years", "Prefer not to say"].includes(experience)) throw new Error("Choose your experience level.");
  if (!["Immediately", "Within 2 weeks", "Within a month", "Weekends", "Flexible"].includes(availability)) throw new Error("Choose your availability.");

  const { error } = await admin.from("roofing_marketplace_workers").insert({
    worker_name: workerName,
    ...contact,
    area,
    coverage,
    speciality,
    experience,
    availability,
    bio,
    direct_contact_consent: true,
    consent_version: "roofing-marketplace-worker-contact-v1-2026-12-09",
  });
  if (error) {
    console.error("Marketplace worker profile could not be saved.");
    throw new Error("Your worker profile could not be saved. Please check the details and retry.");
  }
  await recordEvent("worker_posted", "worker");
  return jsonResponse(origin, { ok: true, message: "Your profile is listed for approved roofing companies to contact you directly." }, 201);
}

async function trackEvent(req: Request, origin: string) {
  await enforceLimit(req, "event");
  const body = await req.json();
  const allowedEvents = new Set([
    "job_board_view","worker_board_view","customer_contact_click","worker_contact_click","marketplace_filter",
  ]);
  const eventName = typeof body?.event_name === "string" ? body.event_name : "";
  const resourceType = typeof body?.resource_type === "string" ? body.resource_type : "";
  if (!allowedEvents.has(eventName) || !["job","worker","marketplace"].includes(resourceType)) {
    throw new Error("This marketplace event is not recognised.");
  }
  await recordEvent(eventName, resourceType as "job" | "worker" | "marketplace");
  return jsonResponse(origin, { ok: true });
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") ?? "";
  if (!allowedOrigins.has(origin)) return new Response("Origin not allowed.", { status: 403 });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (req.method !== "POST") return jsonResponse(origin, { error: "Method not allowed." }, 405);

  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > 22 * 1024 * 1024) {
    return jsonResponse(origin, { error: "The upload is too large. Use up to four photographs, 5 MB each." }, 413);
  }

  try {
    const contentType = req.headers.get("content-type") ?? "";
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const action = clean(form.get("action"), 20);
      if (action === "job") return await submitJob(req, origin, form);
      if (action === "worker") return await submitWorker(req, origin, form);
      return jsonResponse(origin, { error: "Choose a valid marketplace form." }, 400);
    }
    if (contentType.includes("application/json")) return await trackEvent(req, origin);
    return jsonResponse(origin, { error: "Use a supported marketplace form." }, 415);
  } catch (error) {
    const message = error instanceof Error ? error.message : "The marketplace could not process this request.";
    const status = message.startsWith("Too many submissions") ? 429 :
      message.startsWith("We could not verify") ? 503 :
      message.startsWith("The marketplace is temporarily unavailable") ? 503 : 400;
    return jsonResponse(origin, { error: message }, status);
  }
});
