(function () {
  // Supabase Project URL (Project Settings -> API -> Project URL)
  const SUPABASE_URL = "https://mxdvrsogknitdamfbwmd.supabase.co";

  function isConfigured(url) {
    return (
      typeof url === "string" &&
      url.startsWith("https://") &&
      !url.includes("YOUR_PROJECT_REF")
    );
  }

  function getFunctionUrl(functionName) {
    if (!isConfigured(SUPABASE_URL)) {
      return "";
    }
    return `${SUPABASE_URL.replace(/\/+$/, "")}/functions/v1/${functionName}`;
  }

  window.EMPRESARIO_BACKEND = {
    supabaseUrl: SUPABASE_URL,
    isConfigured: function () {
      return isConfigured(SUPABASE_URL);
    },
    getFunctionUrl: getFunctionUrl,
  };

  document.addEventListener("DOMContentLoaded", function () {
    const contactUrl = getFunctionUrl("contact");
    if (!contactUrl) return;
    document
      .querySelectorAll('form.contact-form-style-03, form[action="email-templates/contact-form.php"]')
      .forEach(function (form) {
        form.setAttribute("action", contactUrl);
      });
  });
})();
