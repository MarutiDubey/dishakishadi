/**
 * Google Apps Script — Disha & Harsh Wedding Guest Traffic & RSVP Tracker
 *
 * SETUP (1 minute):
 * 1. Open Google Sheets -> create a new sheet named "Disha & Harsh Guest Tracker".
 * 2. Click Extensions -> Apps Script -> paste this entire code -> Save.
 * 3. Click Deploy -> New deployment -> Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 4. Copy the Web App URL (https://script.google.com/macros/s/.../exec)
 *    and paste it into src/config/wedding.js -> trackerWebhookUrl.
 */
function doPost(e) {
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
    if (sheet.getLastRow() === 0) {
      sheet.appendRow([
        "Timestamp (IST)",
        "Event",
        "Guest (?to=)",
        "Visitor ID",
        "Visit #",
        "Extra / Note",
        "Scroll %",
        "Duration",
        "Location",
        "Postal",
        "IP",
        "ISP",
        "Device",
        "Network",
        "Screen",
        "Language",
        "Referrer",
        "URL"
      ]);
      sheet.getRange(1, 1, 1, 18).setFontWeight("bold");
    }

    var data = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    var istTime = Utilities.formatDate(new Date(), "Asia/Kolkata", "dd-MMM-yyyy hh:mm:ss a");

    sheet.appendRow([
      istTime,
      data.event || "",
      data.guest || "",
      data.visitorId || "",
      data.visitNum || "",
      data.extra || "",
      data.scrollPct || "",
      data.durationSec || "",
      data.location || "",
      data.postal || "",
      data.ip || "",
      data.isp || "",
      data.device || "",
      data.network || "",
      data.screen || "",
      data.lang || "",
      data.referrer || "",
      data.url || ""
    ]);

    return ContentService.createTextOutput(JSON.stringify({ ok: true }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
