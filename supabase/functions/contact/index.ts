import { createClient } from "npm:@supabase/supabase-js@2";
import {
  corsHeaders,
  isValidEmail,
  parseRequestParams,
  textResponse,
} from "../_shared/cors.ts";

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

function contactJsonText(alert: "alert-success" | "alert-danger", message: string, status = 200): Response {
  // js/main.js calls $.parseJSON(result) on the response string, so return text/plain JSON.
  return textResponse(JSON.stringify({ alert, message }), status);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return contactJsonText("alert-danger", "Method not allowed.", 405);
  }

  try {
    const params = await parseRequestParams(req);
    const name = (params.name || "").trim();
    const email = (params.email || "").trim().toLowerCase();
    const comment = (params.comment || "").trim();
    const sourcePage = (params.source_page || req.headers.get("referer") || "").trim();

    if (!name || !isValidEmail(email)) {
      return contactJsonText(
        "alert-danger",
        "Please provide a valid name and email address.",
        400
      );
    }

    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from("contact_messages").insert({
      name,
      email,
      comment,
      source_page: sourcePage,
    });

    if (error) {
      console.error("Contact insert error:", error);
      return contactJsonText(
        "alert-danger",
        "Unable to save your message right now. Please try again later.",
        500
      );
    }

    // Optional email notification if RESEND_API_KEY and CONTACT_NOTIFY_EMAIL are configured
    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    const notifyEmail = Deno.env.get("CONTACT_NOTIFY_EMAIL");
    if (resendApiKey && notifyEmail) {
      const fromEmail =
        Deno.env.get("RESEND_FROM_EMAIL") || "Empresario <onboarding@resend.dev>";
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [notifyEmail],
          reply_to: email,
          subject: `Empresario Contact Form: ${name}`,
          text: `Name: ${name}\nEmail: ${email}\nPage: ${sourcePage}\n\nMessage:\n${comment}`,
        }),
      }).catch((e) => console.warn("Optional contact notify email failed:", e));
    }

    return contactJsonText(
      "alert-success",
      "Your message has been sent successfully!"
    );
  } catch (error) {
    console.error("Unhandled contact function error:", error);
    return contactJsonText(
      "alert-danger",
      "Server error while sending your message. Please try again.",
      500
    );
  }
});
