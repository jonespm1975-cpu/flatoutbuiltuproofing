// PREVIEW ONLY — not deployed. Requires a separate security review and secret configuration.
import { createClient } from "npm:@supabase/supabase-js@2.57.0";

const allowedOrigin = Deno.env.get("MARKETPLACE_ALLOWED_ORIGIN") ?? "";
const cors = (origin: string) => ({
  "Access-Control-Allow-Origin": origin === allowedOrigin ? origin : "null",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
  "Content-Type": "application/json",
});
const reply = (body: unknown, status: number, headers: HeadersInit) =>
  new Response(JSON.stringify(body), { status, headers });

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  const headers = cors(origin);
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST" || !allowedOrigin || origin !== allowedOrigin)
    return reply({ error: "Not available" }, 403, headers);
  const length = Number(req.headers.get("content-length") ?? "0");
  if (length > 16000) return reply({ error: "Request too large" }, 413, headers);

  try {
    const payload = await req.json();
    if (typeof payload?.website !== "string" || payload.website.trim() !== "")
      return reply({ error: "Invalid submission" }, 400, headers); // honeypot
    const email = String(payload.email ?? "").trim().toLowerCase();
    const area = String(payload.area ?? "").trim().toUpperCase();
    const description = String(payload.description ?? payload.skills ?? "").trim();
    const type = payload.type;
    if (!["customer_project", "company_workforce", "trade_profile"].includes(type) ||
        !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email) ||
        !/^[A-Z]{1,2}[0-9][A-Z0-9]?$/.test(area) ||
        (type !== "trade_profile" && (description.length < 10 || description.length > 1200)) ||
        payload.allowEmail !== true ||
        (type === "customer_project" && (payload.allowPhone !== true || String(payload.phone ?? "").trim().length < 7)) ||
        (type === "trade_profile" && payload.discoverable !== true)) {
      return reply({ error: "Please check the required fields and contact consent." }, 400, headers);
    }
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const pepper = Deno.env.get("MARKETPLACE_RATE_LIMIT_PEPPER");
    if (!url || !serviceKey || !pepper) return reply({ error: "Service not configured" }, 503, headers);
    const db = createClient(url, serviceKey, { auth: { persistSession: false } });

    // Hash the network address with a server-only pepper; never store raw IP addresses.
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    const bytes = new TextEncoder().encode(pepper + ":" + ip);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const keyHash = [...new Uint8Array(digest)].map(v => v.toString(16).padStart(2,"0")).join("");
    const { data: rateOk, error: rateError } = await db.rpc("marketplace_consume_rate_limit", {
      p_key_hash: keyHash, p_limit: 5, p_window_seconds: 600
    });
    if (rateError || rateOk !== true) return reply({ error: "Please wait before trying again." }, 429, headers);

    if (type === "trade_profile") {
      const profile = {
        display_name: String(payload.displayName ?? "").trim().slice(0,80),
        main_trade: String(payload.mainTrade ?? "").slice(0,80),
        outward_postcode_area: area,
        availability: String(payload.availability ?? "").slice(0,80),
        experience_and_skills: String(payload.skills ?? "").trim().slice(0,1000),
        contact_email: email,
        contact_phone: String(payload.phone ?? "").trim().slice(0,30) || null,
        allow_email_contact: payload.allowEmail === true,
        allow_phone_contact: payload.allowPhone === true,
        discoverable: true,
      };
      if (profile.display_name.length < 2 || profile.experience_and_skills.length < 10 ||
          (!profile.allow_email_contact && !profile.allow_phone_contact))
        return reply({ error: "Please complete your trade profile and choose a contact method." }, 400, headers);
      const { data, error } = await db.schema("private").from("marketplace_trade_profiles")
        .insert(profile).select("id").single();
      if (error || !data?.id) return reply({ error: "Unable to register this profile." }, 500, headers);
      return reply({ accepted: true, reference: data.id, status: "pending_review" }, 201, headers);
    }

    const record = {
      request_type: type,
      roofing_discipline: String(payload.discipline ?? "").slice(0,80),
      property_type: String(payload.property ?? "").slice(0,40),
      outward_postcode_area: area,
      description,
      timescale: String(payload.timescale ?? "").slice(0,80),
      company_name: type === "company_workforce" ? String(payload.company ?? "").slice(0,100) : null,
      people_type: String(payload.peopleType ?? "").slice(0,80),
      headcount: String(payload.headcount ?? "").slice(0,20),
      duration: String(payload.duration ?? "").slice(0,80),
      skills_required: String(payload.skills ?? "").slice(0,1000),
      contact_email: email,
      contact_phone: String(payload.phone ?? "").slice(0,30) || null,
      allow_email_contact: true,
      allow_phone_contact: payload.allowPhone === true,
    };
    const { data, error } = await db.schema("private").from("marketplace_requests")
      .insert(record).select("id").single();
    if (error || !data?.id) return reply({ error: "Unable to submit this request." }, 500, headers);
    return reply({ accepted: true, reference: data.id }, 201, headers);
  } catch {
    return reply({ error: "Please check the form and try again." }, 400, headers);
  }
});
