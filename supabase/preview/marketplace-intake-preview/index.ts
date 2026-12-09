// PREVIEW ONLY — not deployed. This server-side source is staged for review.
import { createClient } from "npm:@supabase/supabase-js@2.57.0";

const allowedOrigin = (Deno.env.get("MARKETPLACE_ALLOWED_ORIGIN") ?? "").replace(/\/$/, "");
const cors = (origin: string) => ({
  "Access-Control-Allow-Origin": origin === allowedOrigin && allowedOrigin ? origin : "null",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
});
const reply = (body: unknown, status: number, headers: HeadersInit) =>
  new Response(JSON.stringify(body), { status, headers });

const clean = (value: unknown, max: number) =>
  String(value ?? "").replace(/[\u0000-\u001F\u007F]/g, " ").trim().slice(0, max);
const validEmail = (value: string) =>
  value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const validPhone = (value: string) => {
  const digits = value.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15;
};
const validArea = (value: string) => /^[A-Z]{1,2}[0-9][A-Z0-9]?$/.test(value);
const validContactChoice = (allowEmail: boolean, allowPhone: boolean, phone: string) =>
  (allowEmail || allowPhone) && (!allowPhone || validPhone(phone));

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  const headers = cors(origin);
  if (!allowedOrigin || origin !== allowedOrigin)
    return reply({ error: "Not available" }, 403, headers);
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405, headers);

  try {
    const bodyBytes = await req.arrayBuffer();
    if (bodyBytes.byteLength === 0 || bodyBytes.byteLength > 16000)
      return reply({ error: "Request too large or empty" }, 413, headers);
    const payload = JSON.parse(new TextDecoder().decode(bodyBytes));
    if (!payload || typeof payload !== "object" || Array.isArray(payload))
      return reply({ error: "Invalid submission" }, 400, headers);

    // Honeypot: do not store an automated submission.
    if (typeof payload.website === "string" && payload.website.trim() !== "")
      return reply({ accepted: true }, 202, headers);

    const type = clean(payload.type, 40);
    const email = clean(payload.email, 254).toLowerCase();
    const phone = clean(payload.phone, 30);
    const area = clean(payload.area, 8).toUpperCase();
    const allowEmail = payload.allowEmail === true;
    const allowPhone = payload.allowPhone === true;

    if (!["customer_project", "company_workforce", "trade_profile"].includes(type) ||
        !validEmail(email) || !validArea(area) ||
        !validContactChoice(allowEmail, allowPhone, phone)) {
      return reply({ error: "Please check the required fields and contact choices." }, 400, headers);
    }

    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const pepper = Deno.env.get("MARKETPLACE_RATE_LIMIT_PEPPER");
    if (!url || !serviceKey || !pepper)
      return reply({ error: "Service not configured" }, 503, headers);

    const db = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Hash the gateway-provided network address with a server-only pepper.
    // The raw address is never written to the database.
    const forwarded = req.headers.get("x-forwarded-for") ?? "";
    const ip = forwarded.split(",")[0].trim() || "unknown";
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(pepper + ":" + ip),
    );
    const keyHash = Array.from(new Uint8Array(digest))
      .map((value) => value.toString(16).padStart(2, "0")).join("");

    const { data: rateOk, error: rateError } = await db.rpc("marketplace_consume_rate_limit", {
      p_key_hash: keyHash,
      p_limit: 5,
      p_window_seconds: 600,
    });
    if (rateError || rateOk !== true)
      return reply({ error: "Please wait before trying again." }, 429, headers);

    if (type === "trade_profile") {
      const profile = {
        display_name: clean(payload.displayName, 80),
        main_trade: clean(payload.mainTrade, 80),
        outward_postcode_area: area,
        availability: clean(payload.availability, 80),
        experience_and_skills: clean(payload.skills, 1000),
        contact_email: email,
        contact_phone: allowPhone ? phone : null,
        allow_email_contact: allowEmail,
        allow_phone_contact: allowPhone,
        discoverable: payload.discoverable === true,
      };
      if (profile.display_name.length < 2 ||
          profile.main_trade.length < 2 ||
          profile.availability.length < 2 ||
          profile.experience_and_skills.length < 10 ||
          profile.discoverable !== true) {
        return reply({ error: "Please complete the trade profile and opt in to discovery." }, 400, headers);
      }
      const { data: id, error } = await db.rpc("marketplace_create_trade_profile", {
        p_profile: profile,
      });
      if (error || !id) return reply({ error: "Unable to register this profile." }, 500, headers);
      return reply({ accepted: true, reference: id, status: "pending_review" }, 201, headers);
    }

    const description = clean(payload.description ?? payload.skills, 1200);
    if (description.length < 10)
      return reply({ error: "Please add a little more detail." }, 400, headers);

    if (type === "customer_project" &&
        (!clean(payload.discipline, 80) || !clean(payload.property, 40) ||
         !clean(payload.timescale, 80))) {
      return reply({ error: "Please complete the roofing project details." }, 400, headers);
    }

    const companyName = type === "company_workforce" ? clean(payload.company, 100) : "";
    if (type === "company_workforce" &&
        (companyName.length < 2 || clean(payload.peopleType, 80).length < 2 ||
         clean(payload.headcount, 20).length < 1 || clean(payload.duration, 80).length < 2)) {
      return reply({ error: "Please complete the company workforce details." }, 400, headers);
    }

    const record = {
      request_type: type,
      roofing_discipline: type === "customer_project" ? clean(payload.discipline, 80) : null,
      property_type: type === "customer_project" ? clean(payload.property, 40) : null,
      outward_postcode_area: area,
      description,
      timescale: clean(payload.timescale ?? payload.startDate, 80),
      company_name: companyName || null,
      people_type: type === "company_workforce" ? clean(payload.peopleType, 80) : null,
      headcount: type === "company_workforce" ? clean(payload.headcount, 20) : null,
      duration: type === "company_workforce" ? clean(payload.duration, 80) : null,
      skills_required: type === "company_workforce" ? clean(payload.skills, 1000) : null,
      contact_email: email,
      contact_phone: allowPhone ? phone : null,
      allow_email_contact: allowEmail,
      allow_phone_contact: allowPhone,
    };
    const { data: id, error } = await db.rpc("marketplace_create_request", {
      p_request: record,
    });
    if (error || !id)
      return reply({ error: "Unable to submit this request." }, 500, headers);

    return reply({ accepted: true, reference: id, status: "pending_review" }, 201, headers);
  } catch {
    return reply({ error: "Please check the form and try again." }, 400, headers);
  }
});
