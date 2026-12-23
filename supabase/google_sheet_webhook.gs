// Paste this into Extensions -> Apps Script inside your Google Sheet,
// then Deploy -> New deployment -> Web app (Execute as: Me, Who has access: Anyone).

const SHEET_NAME = "Empresario Registrations";

const HEADERS = [
  "Email",
  "Full Name",
  "Personal Email",
  "Phone",
  "Organization",
  "City",
  "Startup Name",
  "Website",
  "Industry",
  "Social Impact",
  "IITKGP Affiliation",
  "AI/ML Core",
  "Heard About (TIS)",
  "Problem",
  "Solution",
  "Market",
  "Traction",
  "Revenue",
  "Extra",
  "Submitted At",
  "Synced At",
];

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents || "{}");
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sheet = ss.getSheetByName(SHEET_NAME);

    if (!sheet) {
      sheet = ss.insertSheet(SHEET_NAME);
      sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
    } else if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
    }

    const row = [
      data.email || "",
      data.full_name || "",
      data.personal_email || "",
      data.phone || "",
      data.organization || "",
      data.city || "",
      data.startup_name || "",
      data.website || "",
      data.industry || "",
      data.social_impact || "",
      data.iitkgp_affiliation || "",
      data.ai_ml_core || "",
      data.tis || "",
      data.problem || "",
      data.solution || "",
      data.market || "",
      data.traction || "",
      data.revenue || "",
      data.extra || "",
      data.submitted_at || "",
      new Date().toISOString(),
    ];

    // Update existing row if email already exists, otherwise append
    const email = (data.email || "").toLowerCase();
    const values = sheet.getDataRange().getValues();
    let rowIndex = -1;
    for (let i = 1; i < values.length; i++) {
      if (String(values[i][0]).toLowerCase() === email) {
        rowIndex = i + 1;
        break;
      }
    }

    if (rowIndex > 0) {
      sheet.getRange(rowIndex, 1, 1, row.length).setValues([row]);
    } else {
      sheet.appendRow(row);
    }

    return ContentService.createTextOutput("OK");
  } catch (err) {
    return ContentService.createTextOutput("Error: " + err.toString());
  }
}
