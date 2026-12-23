import { createClient } from "npm:@supabase/supabase-js@2";
import {
  corsHeaders,
  isValidEmail,
  parseRequestParams,
  textResponse,
} from "../_shared/cors.ts";

const OTP_EXPIRY_MS = 5 * 60 * 1000;
const OTP_RATE_WINDOW_MS = 15 * 60 * 1000;
const OTP_MAX_REQUESTS_PER_WINDOW = 5;
const OTP_MAX_ATTEMPTS = 5;
const VERIFIED_SESSION_WINDOW_MS = 60 * 60 * 1000;

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function generateSixDigitOtp(): string {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return String((buf[0] % 900000) + 100000);
}

function getSupabaseAdmin() {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function sendOtpEmail(toEmail: string, otp: string): Promise<void> {
  const resendApiKey = Deno.env.get("RESEND_API_KEY");
  if (!resendApiKey) {
    throw new Error(
      "RESEND_API_KEY is not configured in Supabase Edge Function secrets."
    );
  }

  const fromEmail =
    Deno.env.get("RESEND_FROM_EMAIL") || "Empresario <onboarding@resend.dev>";

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [toEmail],
      reply_to: "Empresario2027@ecell-iitkgp.org",
      subject: "Your OTP for Empresario Registration",
      text:
        `This is your OTP for Empresario registration: ${otp}\n\n` +
        `It is valid for 5 minutes.\n\n` +
        `Team Empresario\nE-Cell IIT Kharagpur`,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Email provider error (${res.status}): ${errText}`);
  }
}

async function handleSendOtp(params: Record<string, string>): Promise<Response> {
  const email = (params.email || "").trim().toLowerCase();
  if (!isValidEmail(email)) {
    return textResponse("Email is required", 400);
  }

  const supabase = getSupabaseAdmin();
  const windowStart = new Date(Date.now() - OTP_RATE_WINDOW_MS).toISOString();

  const { count, error: countError } = await supabase
    .from("otp_verifications")
    .select("id", { count: "exact", head: true })
    .eq("email", email)
    .gte("created_at", windowStart);

  if (countError) {
    console.error("OTP rate check error:", countError);
    return textResponse("Server error checking OTP rate limit", 500);
  }

  if ((count ?? 0) >= OTP_MAX_REQUESTS_PER_WINDOW) {
    return textResponse(
      "Too many OTP requests. Please wait a few minutes and try again.",
      429
    );
  }

  const otp = generateSixDigitOtp();
  const otpHash = await sha256Hex(`${email}:${otp}`);
  const expiresAt = new Date(Date.now() + OTP_EXPIRY_MS).toISOString();

  const { error: insertError } = await supabase
    .from("otp_verifications")
    .insert({
      email,
      otp_hash: otpHash,
      expires_at: expiresAt,
    });

  if (insertError) {
    console.error("OTP insert error:", insertError);
    return textResponse("Error storing OTP", 500);
  }

  try {
    await sendOtpEmail(email, otp);
  } catch (err) {
    console.error("sendOtpEmail error:", err);
    return textResponse(
      `Error sending OTP: ${err instanceof Error ? err.message : String(err)}`,
      500
    );
  }

  return textResponse("OTP sent");
}

async function handleVerifyOtp(
  params: Record<string, string>
): Promise<Response> {
  const email = (params.email || "").trim().toLowerCase();
  const otp = (params.otp || "").trim();

  if (!isValidEmail(email) || !/^\d{6}$/.test(otp)) {
    return textResponse("Email and valid 6-digit OTP are required", 400);
  }

  const supabase = getSupabaseAdmin();
  const { data: rows, error } = await supabase
    .from("otp_verifications")
    .select("id, otp_hash, verified, attempts, expires_at")
    .eq("email", email)
    .eq("verified", false)
    .order("created_at", { ascending: false })
    .limit(1);

  if (error) {
    console.error("OTP lookup error:", error);
    return textResponse("Error verifying OTP", 500);
  }

  const record = rows?.[0];
  if (!record) {
    return textResponse("Invalid OTP");
  }

  if (new Date(record.expires_at).getTime() < Date.now()) {
    return textResponse("OTP expired");
  }

  if (record.attempts >= OTP_MAX_ATTEMPTS) {
    return textResponse("Too many invalid attempts. Request a new OTP.");
  }

  const candidateHash = await sha256Hex(`${email}:${otp}`);
  if (candidateHash !== record.otp_hash) {
    await supabase
      .from("otp_verifications")
      .update({ attempts: record.attempts + 1 })
      .eq("id", record.id);
    return textResponse("Invalid OTP");
  }

  const { error: updateError } = await supabase
    .from("otp_verifications")
    .update({ verified: true })
    .eq("id", record.id);

  if (updateError) {
    console.error("OTP verify update error:", updateError);
    return textResponse("Error verifying OTP", 500);
  }

  return textResponse("OTP valid");
}

async function hasRecentVerifiedOtp(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  email: string
): Promise<boolean> {
  const cutoff = new Date(Date.now() - VERIFIED_SESSION_WINDOW_MS).toISOString();
  const { data, error } = await supabase
    .from("otp_verifications")
    .select("id")
    .eq("email", email)
    .eq("verified", true)
    .gte("created_at", cutoff)
    .limit(1);

  if (error) {
    console.error("Verified OTP check error:", error);
    return false;
  }
  return Boolean(data && data.length > 0);
}

async function handleSaveRegistration(
  params: Record<string, string>,
  isDraft: boolean
): Promise<Response> {
  const email = (params.email || "").trim().toLowerCase();
  if (!isValidEmail(email)) {
    return textResponse("Valid email is required", 400);
  }

  const supabase = getSupabaseAdmin();
  const verified = await hasRecentVerifiedOtp(supabase, email);
  if (!verified) {
    return textResponse("Please verify your email via OTP before submitting.", 403);
  }

  const row = {
    email,
    full_name: (params.fullName || "").trim(),
    personal_email: (params.personalEmail || "").trim(),
    phone: (params.phone || "").trim(),
    organization: (params.organization || "").trim(),
    city: (params.city || "").trim(),
    startup_name: (params.startupName || "").trim(),
    website: (params.website || "").trim(),
    industry: (params.industry || "").trim(),
    social_impact: (params.socialImpact || "").trim(),
    iitkgp_affiliation: (params.iitkgpAffiliation || "").trim(),
    ai_ml_core: (params.aiMlCore || "").trim(),
    tis: (params.tis || "").trim(),
    problem: (params.problem || "").trim(),
    solution: (params.solution || "").trim(),
    market: (params.market || "").trim(),
    traction: (params.traction || "").trim(),
    revenue: (params.revenue || "").trim(),
    extra: (params.extra || "").trim(),
    status: isDraft ? "draft" : "submitted",
    submitted_at: isDraft
      ? null
      : params.submittedAt || new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const { error } = await supabase
    .from("registrations")
    .upsert(row, { onConflict: "email" });

  if (error) {
    console.error("Registration upsert error:", error);
    return textResponse("Registration failed: " + error.message, 500);
  }

  // Optional real-time sync to Google Sheets via Apps Script Web App webhook
  if (!isDraft) {
    const sheetWebhookUrl = Deno.env.get("GOOGLE_SHEET_WEBHOOK_URL");
    if (sheetWebhookUrl) {
      await fetch(sheetWebhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(row),
      }).catch((e) => console.warn("Google Sheet webhook sync failed:", e));
    }
  }

  return textResponse(isDraft ? "PRESAVED" : "OK");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return textResponse("Method not allowed", 405);
  }

  try {
    const params = await parseRequestParams(req);
    const action = (params.action || "").trim();

    if (action === "sendOTP" || action === "sendOtp") {
      return await handleSendOtp(params);
    }
    if (action === "verifyOTP" || action === "verifyOtp") {
      return await handleVerifyOtp(params);
    }
    if (action === "presave" || action === "preSave") {
      return await handleSaveRegistration(params, true);
    }
    if (action === "register") {
      return await handleSaveRegistration(params, false);
    }

    return textResponse("Invalid action", 400);
  } catch (error) {
    console.error("Unhandled registration function error:", error);
    return textResponse(
      `Server error: ${error instanceof Error ? error.message : String(error)}`,
      500
    );
  }
});
