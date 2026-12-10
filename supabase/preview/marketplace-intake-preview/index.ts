import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { hmacSha256Hex } from "./crypto.ts";
import { stripImageMetadata } from "./image_metadata.ts";

const SITE_ORIGIN = "https://flatoutbuiltuproofing.co.uk";
const BUCKET = "roofing-marketplace-private";
const MAX_BODY = 24 * 1024 * 1024;
const MAX_FILES = 4;
const MAX_FILE_BYTES = 4 * 1024 * 1024;
const MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const HEADERS = {
  "Access-Control-Allow-Origin": SITE_ORIGIN,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "Vary": "Origin",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: HEADERS });
const clean = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);
const emailOk = (value: string) => value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const phoneOk = (value: string) => { const digits = value.replace(/\D/g, ""); return digits.length >= 7 && digits.length <= 15; };
const validArea = (value: string) => /^[A-Z]{1,2}[0-9][A-Z0-9]?$/.test(value);
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] ?? c));
function validImage(bytes: Uint8Array, mime: string) {
  if (mime === "image/jpeg") return bytes.length > 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (mime === "image/png") return bytes.length > 8 && bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71 && bytes[4] === 13 && bytes[5] === 10 && bytes[6] === 26 && bytes[7] === 10;
  if (mime === "image/webp") return bytes.length > 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  return false;
}
async function sendPostmark(to: string, replyTo: string, subject: string, textBody: string) {
  const token = Deno.env.get("POSTMARK_SERVER_TOKEN");
  const from = Deno.env.get("POSTMARK_FROM_EMAIL");
  if (!token || !from) return { configured: false, sent: false };
  try {
    const response = await fetch("https://api.postmarkapp.com/email", {
      method: "POST",
      headers: { "X-Postmark-Server-Token": token, "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({
        From: from, To: to, ReplyTo: replyTo, Subject: subject, TextBody: textBody,
        HtmlBody: "<p>" + escapeHtml(textBody).replace(/\n/g, "<br>") + "</p>",
        MessageStream: Deno.env.get("POSTMARK_MESSAGE_STREAM") || "outbound",
        TrackOpens: false, TrackLinks: "None",
      }),
      signal: AbortSignal.timeout(8000),
    });
    return { configured: true, sent: response.ok };
  } catch {
    return { configured: true, sent: false };
  }
}
async function getMarketplaceOwner(req: Request, admin: { auth: { getUser: (token: string) => Promise<{ data: { user: { id: string } | null }; error: unknown }> } }) {
  const bearer = req.headers.get("authorization") || "";
  const token = bearer.startsWith("Bearer ") ? bearer.slice(7).trim() : "";
  const ownerId = Deno.env.get("MARKETPLACE_OWNER_USER_ID") || "";
  if (!ownerId) return { user: null, status: 503, message: "Owner moderation is not configured." };
  if (!token || token.length < 40) return { user: null, status: 401, message: "Owner authentication is required." };
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user || data.user.id !== ownerId) {
    return { user: null, status: 403, message: "Only the authorised marketplace owner can access moderation." };
  }
  return { user: data.user, status: 200, message: "" };
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (origin && origin !== SITE_ORIGIN) return json(403, { error: "This marketplace endpoint is only available from the official website." });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: HEADERS });
  if (req.method !== "POST") return json(405, { error: "Method not allowed." });
  const length = Number(req.headers.get("content-length") || "0");
  if (length > MAX_BODY) return json(413, { error: "The submission is too large." });
  let rawBody: ArrayBuffer;
  try {
    rawBody = await req.arrayBuffer();
  } catch {
    return json(400, { error: "The submitted form could not be read." });
  }
  if (rawBody.byteLength > MAX_BODY) return json(413, { error: "The submission is too large." });
  const safeHeaders = new Headers(req.headers);
  safeHeaders.delete("content-length");
  const safeRequest = new Request(req.url, { method: "POST", headers: safeHeaders, body: rawBody });

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return json(503, { error: "Marketplace service is not configured." });
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  // Only use cf-connecting-ip after a forged-header probe has verified the hosted
  // Supabase ingress overwrites caller input. Supabase logs capture this header, but
  // that alone is not a documented sanitisation guarantee. Fail closed until verified.
  // Never fall back to x-real-ip or x-forwarded-for.
  let form: FormData;
  let action = "";
  try {
    const type = req.headers.get("content-type") || "";
    if (type.includes("application/json")) {
      const body = await safeRequest.json();
      form = new FormData();
      for (const [key, value] of Object.entries(body)) {
        if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") form.set(key, String(value));
        else if (Array.isArray(value)) form.set(key, value.join(","));
      }
    } else {
      form = await safeRequest.formData();
    }
    action = clean(form.get("action"), 32);
  } catch {
    return json(400, { error: "Please check the submitted form and try again." });
  }

  // Scheduled retention worker. Invoke only from Supabase Cron using a secret stored in Vault.
  if (action === "purge_retained_data") {
    const expected = Deno.env.get("MARKETPLACE_RETENTION_SECRET") || "";
    const supplied = req.headers.get("x-marketplace-retention-secret") || "";
    let mismatch = expected.length === supplied.length ? 0 : 1;
    const width = Math.max(expected.length, supplied.length);
    for (let i = 0; i < width; i++) mismatch |= (expected.charCodeAt(i) || 0) ^ (supplied.charCodeAt(i) || 0);
    if (!expected || mismatch !== 0) return json(401, { error: "Retention worker authentication failed." });

    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const { data: candidates, error: candidateError } = await admin.from("roofing_marketplace_listings")
      .select("id,photo_paths,retention_started_at,expires_at")
      .is("private_data_purged_at", null)
      .or("retention_started_at.lte." + new Date(cutoff).toISOString() + ",and(retention_started_at.is.null,expires_at.lte." + new Date(cutoff).toISOString() + ")")
      .order("expires_at", { ascending: true }).limit(500);
    if (candidateError) return json(503, { error: "Retention candidates could not be checked." });

    let purged = 0;
    let skipped = 0;
    for (const item of candidates ?? []) {
      const retentionStart = item.retention_started_at
        ? Date.parse(item.retention_started_at)
        : Date.parse(item.expires_at);
      if (!Number.isFinite(retentionStart) || retentionStart > cutoff) continue;

      const paths = (item.photo_paths ?? []).filter((path: unknown) =>
        typeof path === "string" && path.startsWith(item.id + "/"));
      if (paths.length) {
        const { error: storageError } = await admin.storage.from(BUCKET).remove(paths);
        if (storageError) { skipped++; continue; }
      }
      const { data: didPurge, error: purgeError } = await admin.rpc("marketplace_purge_listing_private_data", {
        p_listing_id: item.id,
        p_retention_cutoff: new Date(cutoff).toISOString(),
      });
      if (purgeError || didPurge !== true) { skipped++; continue; }
      purged++;
    }
    return json(200, { processed: purged, skipped, policy_days: 7 });
  }

  // User-facing actions are rate-limited using trusted Supabase ingress IP.
  // Scheduled retention authenticates with its own secret, not a browser IP header.
  if (Deno.env.get("MARKETPLACE_TRUSTED_IP_HEADER_VERIFIED") !== "true") {
    return json(503, { error: "Traffic protection has not passed its hosted ingress verification." });
  }
  const ip = (req.headers.get("cf-connecting-ip") || "").trim();
  if (!ip || ip.length > 64) return json(503, { error: "Traffic protection is temporarily unavailable. Please try again shortly." });
  const ratePepper = Deno.env.get("MARKETPLACE_RATE_LIMIT_PEPPER") || "";
  if (!ratePepper) return json(503, { error: "Traffic protection is not configured." });
  const rateKey = await hmacSha256Hex(ratePepper, action + ":" + ip);
  const limits: Record<string, [number, number]> = {
    create_project: [4, 3600], create_vacancy: [4, 3600], create_tradesperson: [4, 3600],
    contact: [12, 3600], list: [90, 60], owner_list: [30, 60], review_listing: [30, 60],
    track_event: [60, 60],
  };
  const limit = limits[action];
  if (!limit) return json(400, { error: "Unknown marketplace action." });
  const { data: allowed, error: rateError } = await admin.rpc("marketplace_allow_request", {
    p_bucket_key: rateKey, p_limit: limit[0], p_window_seconds: limit[1],
  });
  if (rateError) return json(503, { error: "Marketplace traffic protection is temporarily unavailable." });
  if (allowed !== true) return json(429, { error: "Too many requests. Please try again later." });

  if (action === "track_event") {
    const eventName = clean(form.get("event_name"), 40);
    const section = clean(form.get("section"), 24);
    const sourceCategory = clean(form.get("source_category"), 16) || "Unknown";
    const allowedEvents = [
      "marketplace_view", "job_search", "job_post_started", "job_post_completed",
      "workforce_request_started", "workforce_request_completed",
      "trade_profile_started", "trade_profile_completed", "contact_route_opened",
    ];
    const allowedSections = ["jobs", "customer", "labour", "worker", "directory"];
    const allowedSources = ["Search", "Social", "Referral", "Direct", "Unknown"];
    if (!allowedEvents.includes(eventName) ||
        (section && !allowedSections.includes(section)) ||
        !allowedSources.includes(sourceCategory)) {
      return json(400, { error: "This marketplace activity event is not allowed." });
    }
    const { error } = await admin.from("roofing_marketplace_usage_events").insert({
      event_name: eventName,
      section: section || null,
      source_category: sourceCategory,
    });
    if (error) return json(503, { error: "Marketplace activity could not be recorded." });
    return json(202, { accepted: true });
  }

  if (action === "list") {
    const kind = clean(form.get("listing_type"), 24);
    if (!["project", "vacancy", "tradesperson"].includes(kind)) return json(400, { error: "Choose a valid listing type." });
    // Do not expose uploaded images publicly until EXIF/GPS metadata stripping
    // has been implemented and verified. Owners can still inspect originals in
    // the private moderation queue; public listing cards contain no photo URLs.
    const { data, error } = await admin.from("roofing_marketplace_listings")
      .select("id,listing_type,headline,category,area,description,timescale,availability,skills,company_name,display_name,property_type,people_type,headcount,duration,allow_email_contact,allow_phone_contact,created_at")
      .eq("listing_type", kind).eq("status", "approved").gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false }).limit(50);
    if (error) return json(503, { error: "Listings are temporarily unavailable." });
    return json(200, { listings: data ?? [] });
  }

  if (action === "owner_list") {
    const owner = await getMarketplaceOwner(req, admin);
    if (!owner.user) return json(owner.status, { error: owner.message });
    const { data, error } = await admin.from("roofing_marketplace_listings")
      .select("id,listing_type,headline,category,area,description,timescale,availability,skills,company_name,display_name,property_type,people_type,headcount,duration,contact_name,contact_email,contact_phone,allow_email_contact,allow_phone_contact,photo_paths,created_at")
      .eq("status", "pending").order("created_at", { ascending: true }).limit(100);
    if (error) return json(503, { error: "The moderation queue is temporarily unavailable." });
    const listings = [];
    for (const item of data ?? []) {
      const photos = [];
      for (const path of (item.photo_paths ?? []).slice(0, MAX_FILES)) {
        const { data: signed } = await admin.storage.from(BUCKET).createSignedUrl(path, 300);
        if (signed?.signedUrl) photos.push(signed.signedUrl);
      }
      const { photo_paths: _privatePaths, ...ownerListing } = item;
      listings.push({ ...ownerListing, photos });
    }
    return json(200, { listings });
  }

  if (action === "contact") {
    const listingId = clean(form.get("listing_id"), 64);
    const senderName = clean(form.get("sender_name"), 100);
    const senderEmail = clean(form.get("sender_email"), 254).toLowerCase();
    const senderPhone = clean(form.get("sender_phone"), 30);
    const contactMethod = clean(form.get("contact_method"), 12);
    const message = clean(form.get("message"), 3000);
    if (!/^[0-9a-f-]{36}$/i.test(listingId) || senderName.length < 2 || message.length < 10 ||
        !["email", "phone"].includes(contactMethod)) {
      return json(400, { error: "Enter your name, choose an available contact method and write a message of at least 10 characters." });
    }
    if (contactMethod === "email" && !emailOk(senderEmail)) {
      return json(400, { error: "Enter a valid email address for an email reply." });
    }
    const { data: listing, error: listingError } = await admin.from("roofing_marketplace_listings")
      .select("id,headline,contact_name,contact_email,contact_phone,allow_email_contact,allow_phone_contact,listing_type")
      .eq("id", listingId).eq("status", "approved")
      .gt("expires_at", new Date().toISOString()).maybeSingle();
    if (listingError || !listing) return json(404, { error: "This listing is no longer available." });

    if (contactMethod === "email" && (!listing.allow_email_contact || !listing.contact_email)) {
      return json(403, { error: "This listing has not permitted email contact." });
    }
    if (contactMethod === "phone" && (!listing.allow_phone_contact || !listing.contact_phone)) {
      return json(403, { error: "This listing has not permitted phone contact." });
    }

    const { data: contactId, error: insertError } = await admin.rpc("marketplace_record_contact", {
      p_listing_id: listing.id,
      p_sender_name: senderName,
      p_sender_email: contactMethod === "email" ? senderEmail : null,
      p_sender_phone: contactMethod === "phone" && phoneOk(senderPhone) ? senderPhone : null,
      p_contact_method: contactMethod,
      p_message: message,
    });
    if (insertError) return json(503, { error: "Your message could not be recorded. Please try again." });
    if (!contactId) return json(409, { error: "This listing has closed or its contact details have expired." });

    if (contactMethod === "phone") {
      return json(200, {
        accepted: true, contact_method: "phone", phone: listing.contact_phone,
        message: "The listing owner has chosen to accept phone contact. Their number is provided for this enquiry only.",
      });
    }

    const mail = await sendPostmark(
      listing.contact_email, senderEmail,
      "Flat Out Marketplace enquiry: " + listing.headline.slice(0, 90),
      "Hello " + listing.contact_name + ",\n\n" + senderName + " has contacted you about your Flat Out Roofing Marketplace listing: " + listing.headline + ".\n\n" + message + "\n\nYou can reply directly to this email to contact " + senderName + ".",
    );
    if (mail.sent) await admin.from("roofing_marketplace_contacts").update({ delivery_status: "sent" }).eq("id", contactId);
    else if (mail.configured) await admin.from("roofing_marketplace_contacts").update({ delivery_status: "failed" }).eq("id", contactId);
    return json(202, {
      accepted: true, contact_method: "email",
      delivery: mail.sent ? "sent" : mail.configured ? "failed" : "not_configured",
      message: mail.sent ? "Your message has been sent directly to the listing contact."
        : mail.configured ? "Your message was recorded, but email delivery failed. Please try again later."
        : "Your message is safely recorded, but direct email delivery is not yet configured.",
    });
  }

  if (action === "review_listing") {
    const owner = await getMarketplaceOwner(req, admin);
    if (!owner.user) return json(owner.status, { error: owner.message });
    const listingId = clean(form.get("listing_id"), 64);
    const newStatus = clean(form.get("new_status"), 16);
    if (!/^[0-9a-f-]{36}$/i.test(listingId) || !["approved", "rejected", "closed"].includes(newStatus))
      return json(400, { error: "Choose a valid listing and moderation action." });
    const { data: reviewed, error: reviewError } = await admin.rpc("marketplace_review_listing", {
      p_listing_id: listingId, p_new_status: newStatus, p_actor_user_id: owner.user.id,
    });
    if (reviewError) return json(503, { error: "The moderation action could not be saved." });
    if (reviewed !== true) return json(409, { error: "This listing has changed or is not eligible for that action." });
    return json(200, { updated: true, status: newStatus });
  }

  const honeypot = clean(form.get("website_confirm"), 120);
  if (honeypot) return json(202, { accepted: true });
  const listingType = action === "create_project" ? "project" : action === "create_vacancy" ? "vacancy" : "tradesperson";
  const headline = clean(form.get("headline"), 120);
  const category = clean(form.get("category") || form.get("people_type"), 80);
  const area = clean(form.get("area"), 8).toUpperCase();
  const description = clean(form.get("description"), 3000);
  const contactName = clean(form.get("contact_name"), 100);
  const contactEmail = clean(form.get("contact_email"), 254).toLowerCase();
  const contactPhone = clean(form.get("contact_phone"), 30);
  const allowEmailContact = form.get("allow_email_contact") === "true";
  const allowPhoneContact = form.get("allow_phone_contact") === "true";
  const companyName = clean(form.get("company_name"), 120);
  const displayName = clean(form.get("display_name"), 80);
  const propertyType = clean(form.get("property_type"), 40);
  const peopleType = clean(form.get("people_type"), 80);
  const headcount = clean(form.get("headcount"), 20);
  const duration = clean(form.get("duration"), 80);
  const timescale = clean(form.get("timescale"), 80);
  const availability = clean(form.get("availability"), 80);
  const skills = clean(form.get("skills"), 600).split(",").map((v) => v.trim()).filter(Boolean).slice(0, 12);
  const consentContact = allowEmailContact || allowPhoneContact;
  const consentProcess = form.get("consent_to_process") === "true";
  const consentAccuracy = form.get("consent_to_accuracy") === "true";
  const consentPublish = form.get("consent_to_publish") === "true";
  if (headline.length < 5 || category.length < 2 || !validArea(area) || description.length < 10 ||
      contactName.length < 2 || !consentContact || !consentProcess || !consentAccuracy || !consentPublish ||
      (allowEmailContact && !emailOk(contactEmail)) || (allowPhoneContact && !phoneOk(contactPhone)))
    return json(400, { error: "Complete the required fields and choose at least one valid contact method." });
  if (listingType === "project" && propertyType.length < 2) return json(400, { error: "Choose the project type." });
  if (listingType === "vacancy" && (companyName.length < 2 || peopleType.length < 2 || !headcount || !duration))
    return json(400, { error: "Complete the company name, people required, headcount and duration." });
  if (listingType === "tradesperson" && (!availability || displayName.length < 2))
    return json(400, { error: "Enter a public display name and choose your availability." });

  const files = form.getAll("photos").filter((v): v is File => v instanceof File && v.size > 0);
  if (files.length > MAX_FILES || files.some((file) => file.size > MAX_FILE_BYTES || !MIME_TYPES.has(file.type)))
    return json(400, { error: "Upload up to four JPEG, PNG or WebP images, each no larger than 4 MB." });
  const { data: listing, error: listingInsertError } = await admin.from("roofing_marketplace_listings")
    .insert({
      listing_type: listingType, headline, category, area, description, timescale: timescale || null,
      availability: availability || null, skills, contact_name: contactName,
      contact_email: allowEmailContact ? contactEmail : null,
      contact_phone: allowPhoneContact ? contactPhone : null,
      allow_email_contact: allowEmailContact, allow_phone_contact: allowPhoneContact,
      company_name: companyName || null,
      display_name: listingType === "tradesperson" ? displayName : null,
      property_type: listingType === "project" ? propertyType : null,
      people_type: listingType === "vacancy" ? peopleType : null,
      headcount: listingType === "vacancy" ? headcount : null,
      duration: listingType === "vacancy" ? duration : null,
      consent_to_contact: true, consent_to_process: true, consent_to_accuracy: true,
      consent_to_publish: true, status: "pending",
    }).select("id").single();
  if (listingInsertError || !listing) return json(503, { error: "Your listing could not be saved. Please try again." });

  const paths: string[] = [];
  for (const file of files) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!validImage(bytes, file.type)) {
      if (paths.length) await admin.storage.from(BUCKET).remove(paths);
      await admin.from("roofing_marketplace_listings").delete().eq("id", listing.id);
      return json(400, { error: "One of the selected files is not a valid image." });
    }
    const extension = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
    let sanitisedBytes: Uint8Array;
    try {
      sanitisedBytes = stripImageMetadata(bytes, file.type as "image/jpeg" | "image/png" | "image/webp");
    } catch {
      if (paths.length) await admin.storage.from(BUCKET).remove(paths);
      await admin.from("roofing_marketplace_listings").delete().eq("id", listing.id);
      return json(400, { error: "A photograph could not be safely checked. Please export it as a fresh JPEG, PNG or WebP and try again." });
    }
    const path = listing.id + "/" + crypto.randomUUID() + "." + extension;
    const { error: uploadError } = await admin.storage.from(BUCKET).upload(path, sanitisedBytes, { contentType: file.type, upsert: false });
    if (uploadError) {
      if (paths.length) await admin.storage.from(BUCKET).remove(paths);
      await admin.from("roofing_marketplace_listings").delete().eq("id", listing.id);
      return json(503, { error: "A photograph could not be stored. Please try again." });
    }
    paths.push(path);
  }
  if (paths.length) {
    const { error: photoUpdateError } = await admin.from("roofing_marketplace_listings").update({ photo_paths: paths }).eq("id", listing.id);
    if (photoUpdateError) {
      await admin.storage.from(BUCKET).remove(paths);
      await admin.from("roofing_marketplace_listings").delete().eq("id", listing.id);
      return json(503, { error: "Your photographs could not be attached. Please try again." });
    }
  }
  return json(201, { accepted: true, listing_id: listing.id, status: "pending", message: "Your listing has been received and will appear after moderation." });
});
