/**
 * AccRe — Google Sheets → Web "Sheet đồng bộ" (ACC SHARE only, chế độ cách ly an toàn)
 *
 * Dữ liệu đẩy lên sẽ lưu riêng vào tab /admin/otp/google-sheet để bạn kiểm tra,
 * KHÔNG tự động đè lên bảng quản lý cũ (/admin/otp) hay quyền OTP của khách.
 *
 * Cách cài đặt:
 * 1. Mở Google Sheet -> Tiện ích mở rộng (Extensions) -> Apps Script.
 * 2. Dán toàn bộ nội dung file này vào Code.gs rồi bấm Lưu (Ctrl+S).
 * 3. Tải lại trang Google Sheet -> sẽ thấy menu "AccRe Sync".
 * 4. Bấm "AccRe Sync" -> "Cấu hình URL & Secret":
 *    - URL: https://accre-shop.vercel.app/api/integrations/google-sheets/otp-sync
 *    - Secret: đúng giá trị GOOGLE_SHEETS_SYNC_SECRET đã đặt trên Vercel
 *    - Tên tab: GPT PLUS
 * 5. Bấm "Đồng bộ sang tab Sheet đồng bộ" để test, hoặc bật "Tự động đồng bộ mỗi 5 phút".
 */

var PROP_URL = "ACCRE_SYNC_URL";
var PROP_SECRET = "ACCRE_SYNC_SECRET";
var PROP_SHEET = "ACCRE_SHEET_NAME";
var DEFAULT_SHEET_NAME = "GPT PLUS";
var TZ = "Asia/Ho_Chi_Minh";

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("AccRe Sync")
    .addItem("Đồng bộ sang tab Sheet đồng bộ", "syncAccShareToStaging")
    .addSeparator()
    .addItem("Bật tự động đồng bộ mỗi 5 phút", "installAutoSyncTrigger")
    .addItem("Tắt tự động đồng bộ", "removeAutoSyncTrigger")
    .addSeparator()
    .addItem("Cấu hình URL & Secret", "configureSyncSettings")
    .addToUi();
}

function configureSyncSettings() {
  var ui = SpreadsheetApp.getUi();
  var props = PropertiesService.getScriptProperties();

  var currentUrl = props.getProperty(PROP_URL) || "https://accre-shop.vercel.app/api/integrations/google-sheets/otp-sync";
  var urlRes = ui.prompt("1/3 · URL API đồng bộ", "Mặc định: " + currentUrl, ui.ButtonSet.OK_CANCEL);
  if (urlRes.getSelectedButton() !== ui.Button.OK) return;
  var url = urlRes.getResponseText().trim() || currentUrl;

  var secretRes = ui.prompt("2/3 · Khóa bí mật (GOOGLE_SHEETS_SYNC_SECRET)", "Nhập khóa bí mật đã đặt trên Vercel:", ui.ButtonSet.OK_CANCEL);
  if (secretRes.getSelectedButton() !== ui.Button.OK) return;
  var secret = secretRes.getResponseText().trim();
  if (secret.length < 16) {
    ui.alert("Secret phải từ 16 ký tự trở lên.");
    return;
  }

  var currentSheet = props.getProperty(PROP_SHEET) || DEFAULT_SHEET_NAME;
  var sheetRes = ui.prompt("3/3 · Tên tab Sheet", "Mặc định: " + currentSheet, ui.ButtonSet.OK_CANCEL);
  if (sheetRes.getSelectedButton() !== ui.Button.OK) return;
  var sheetName = sheetRes.getResponseText().trim() || currentSheet;

  props.setProperties({
    ACCRE_SYNC_URL: url,
    ACCRE_SYNC_SECRET: secret,
    ACCRE_SHEET_NAME: sheetName,
  });
  ui.alert("Đã lưu cấu hình đồng bộ cho tab \"" + sheetName + "\".");
}

function installAutoSyncTrigger() {
  removeAutoSyncTrigger_(true);
  ScriptApp.newTrigger("syncAccShareAuto")
    .timeBased()
    .everyMinutes(5)
    .create();
  SpreadsheetApp.getUi().alert("Đã bật tự động đồng bộ sang tab Sheet đồng bộ mỗi 5 phút.");
}

function removeAutoSyncTrigger() {
  removeAutoSyncTrigger_(false);
}

function removeAutoSyncTrigger_(silent) {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === "syncAccShareAuto") {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
  if (!silent) {
    SpreadsheetApp.getUi().alert("Đã tắt lịch tự động đồng bộ.");
  }
}

function syncAccShareToStaging() {
  runSync_(true);
}

function syncAccShareAuto() {
  runSync_(false);
}

function runSync_(interactive) {
  var props = PropertiesService.getScriptProperties();
  var url = (props.getProperty(PROP_URL) || "").trim();
  var secret = (props.getProperty(PROP_SECRET) || "").trim();
  var sheetName = (props.getProperty(PROP_SHEET) || DEFAULT_SHEET_NAME).trim();

  if (!url || !secret) {
    if (interactive) {
      SpreadsheetApp.getUi().alert("Chưa cấu hình URL & Secret. Hãy vào menu AccRe Sync -> Cấu hình URL & Secret.");
    }
    return;
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(sheetName) || ss.getActiveSheet();
  if (!sheet) {
    if (interactive) SpreadsheetApp.getUi().alert("Không tìm thấy tab Sheet \"" + sheetName + "\".");
    return;
  }

  var parsed = extractAccShareAccounts_(sheet);
  if (parsed.error) {
    if (interactive) SpreadsheetApp.getUi().alert(parsed.error);
    return;
  }

  var payload = {
    sheetName: sheet.getName(),
    accounts: parsed.accounts,
  };

  var response = UrlFetchApp.fetch(url, {
    method: "post",
    contentType: "application/json",
    headers: {
      Authorization: "Bearer " + secret,
    },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  });

  var code = response.getResponseCode();
  var text = response.getContentText();
  var body = {};
  try {
    body = JSON.parse(text);
  } catch (e) {
    body = { message: text };
  }

  if (code < 200 || code >= 300 || !body.ok) {
    var errMsg = "Đồng bộ thất bại (HTTP " + code + "): " + (body.message || "Lỗi không xác định");
    Logger.log(errMsg);
    if (interactive) SpreadsheetApp.getUi().alert(errMsg);
    return;
  }

  var s = body.staged || {};
  var backfill = backfillPhonesToSheet_(sheet, parsed, body.resolvedPhones || {});
  var lines = [
    "Đã đẩy sang tab Sheet đồng bộ trên web (/admin/otp/google-sheet)!",
    "- Acc ACC SHARE đang hiển thị: " + (s.accountsStaged || 0),
    "- Tổng dòng khách đang hiển thị: " + (s.totalGrantRows || 0) + " (có SĐT: " + (s.rowsWithPhone || 0) + ", chưa có SĐT: " + (s.rowsWithoutPhone || 0) + ")",
    "- Hàng đang ẩn trên Sheet (đã bỏ qua): " + (parsed.hiddenRowsSkipped || 0),
    "- Tự bổ sung SĐT về Google Sheet: " + backfill.filledCount + " ô" + (backfill.createdColumn ? " (đã tự tạo thêm cột SĐT cạnh cột Khách)" : ""),
    "- Bảng quản lý cũ & quyền khách hiện tại vẫn giữ nguyên an toàn.",
  ];
  if (s.warnings && s.warnings.length) {
    lines.push("- Cảnh báo: " + s.warnings.slice(0, 5).join(" | "));
  }

  var report = lines.join("\n");
  Logger.log(report);
  if (interactive) {
    SpreadsheetApp.getUi().alert(report);
  }
}

function normalizeExactName_(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function backfillPhonesToSheet_(sheet, parsed, resolvedPhones) {
  if (!resolvedPhones || typeof resolvedPhones !== "object") {
    return { filledCount: 0, createdColumn: false };
  }
  if (parsed.headerRowIdx === -1 || parsed.cols.customer === -1) {
    return { filledCount: 0, createdColumn: false };
  }

  var rowsToFill = [];
  var candidates = parsed.visibleCustomerRows || [];
  for (var i = 0; i < candidates.length; i++) {
    var item = candidates[i];
    if (item.hasPhone || !item.customerName) continue;
    var key = normalizeExactName_(item.customerName);
    var phone = resolvedPhones[key];
    if (phone && String(phone).trim()) {
      rowsToFill.push({
        sheetRow: item.sheetRow,
        phone: String(phone).trim(),
      });
    }
  }

  if (rowsToFill.length === 0) {
    return { filledCount: 0, createdColumn: false };
  }

  var headerRowNum = parsed.headerRowIdx + 1;
  var customerColNum = parsed.cols.customer + 1;
  var phoneColNum = parsed.cols.phone !== -1 ? parsed.cols.phone + 1 : -1;
  var createdColumn = false;

  if (phoneColNum === -1) {
    sheet.insertColumnAfter(customerColNum);
    phoneColNum = customerColNum + 1;
    createdColumn = true;

    var customerHeaderCell = sheet.getRange(headerRowNum, customerColNum);
    var phoneHeaderCell = sheet.getRange(headerRowNum, phoneColNum);
    customerHeaderCell.copyTo(phoneHeaderCell, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
    phoneHeaderCell.setValue("SĐT");
    sheet.setColumnWidth(phoneColNum, 120);

    var dataRowCount = Math.max(1, sheet.getLastRow() - headerRowNum);
    sheet.getRange(headerRowNum + 1, phoneColNum, dataRowCount, 1).setNumberFormat("@");
  }

  var filledCount = 0;
  for (var j = 0; j < rowsToFill.length; j++) {
    var target = rowsToFill[j];
    var cell = sheet.getRange(target.sheetRow, phoneColNum);
    var existing = cellToString_(cell.getDisplayValue());
    if (existing) continue;
    cell.setNumberFormat("@");
    cell.setValue(target.phone);
    filledCount += 1;
  }

  return { filledCount: filledCount, createdColumn: createdColumn };
}

function normalizeHeader_(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/\s+/g, " ");
}

function formatCellDate_(value) {
  if (value === null || value === undefined || value === "") return "";
  if (Object.prototype.toString.call(value) === "[object Date]" && !isNaN(value.getTime())) {
    return Utilities.formatDate(value, TZ, "yyyy-MM-dd");
  }
  return String(value).trim();
}

function cellToString_(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return String(value);
  return String(value).trim();
}

function extractAccShareAccounts_(sheet) {
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 4) {
    return { error: "Sheet chưa có đủ dữ liệu.", accounts: [] };
  }

  var range = sheet.getRange(1, 1, lastRow, lastCol);
  var values = range.getValues();
  var displayValues = range.getDisplayValues();

  // Resolve merged cells so every row inside a vertical merge inherits top-left value
  var mergedRanges = range.getMergedRanges();
  for (var m = 0; m < mergedRanges.length; m++) {
    var mr = mergedRanges[m];
    var r1 = mr.getRow() - 1;
    var c1 = mr.getColumn() - 1;
    var r2 = mr.getLastRow() - 1;
    var c2 = mr.getLastColumn() - 1;
    var topVal = values[r1][c1];
    var topDisp = displayValues[r1][c1];
    for (var rr = r1; rr <= r2; rr++) {
      for (var cc = c1; cc <= c2; cc++) {
        values[rr][cc] = topVal;
        displayValues[rr][cc] = topDisp;
      }
    }
  }

  // Locate header row (within top 10 rows)
  var headerRowIdx = -1;
  var cols = {
    email: -1,
    pass: -1,
    totp: -1,
    date: -1,
    purchased: -1,
    status: -1,
    type: -1,
    customer: -1,
    phone: -1,
    startsOn: -1,
    endsOn: -1,
  };

  var maxScan = Math.min(10, values.length);
  for (var r = 0; r < maxScan; r++) {
    var foundEmail = -1;
    var foundType = -1;
    for (var c = 0; c < lastCol; c++) {
      var h = normalizeHeader_(displayValues[r][c]);
      if (h === "email") foundEmail = c;
      if (h === "loai") foundType = c;
    }
    if (foundEmail !== -1 && foundType !== -1) {
      headerRowIdx = r;
      for (var col = 0; col < lastCol; col++) {
        var name = normalizeHeader_(displayValues[r][col]);
        if (name === "email") cols.email = col;
        else if (name === "pass" || name === "mat khau" || name === "password") cols.pass = col;
        else if (name === "2fa" || name === "totp") cols.totp = col;
        else if (name === "date" || name === "ngay") cols.date = col;
        else if (name === "date mua" || name === "ngay mua") cols.purchased = col;
        else if (name.indexOf("song") !== -1 || name === "trang thai") cols.status = col;
        else if (name === "loai") cols.type = col;
        else if (name === "khach" || name === "khach hang" || name === "ten khach") cols.customer = col;
        else if (name === "sdt" || name === "sdt zalo" || name === "so dien thoai" || name === "phone" || name === "zalo") cols.phone = col;
        else if (name === "ngay bat dau" || name === "bat dau") cols.startsOn = col;
        else if (name === "ngay het han" || name === "het han") cols.endsOn = col;
      }
      break;
    }
  }

  if (headerRowIdx === -1 || cols.email === -1 || cols.type === -1) {
    return { error: "Không tìm thấy hàng tiêu đề có cột Email và Loại trong tab \"" + sheet.getName() + "\".", accounts: [] };
  }

  var accountsMap = {};
  var accountsOrder = [];
  var hiddenRowsSkipped = 0;
  var visibleCustomerRows = [];

  for (var row = headerRowIdx + 1; row < values.length; row++) {
    var sheetRowNumber = row + 1;
    if (sheet.isRowHiddenByUser(sheetRowNumber) || sheet.isRowHiddenByFilter(sheetRowNumber)) {
      hiddenRowsSkipped += 1;
      continue;
    }

    var typeVal = cellToString_(displayValues[row][cols.type]).replace(/\s+/g, " ").toUpperCase();
    if (typeVal !== "ACC SHARE") continue;

    var emailVal = cellToString_(displayValues[row][cols.email]);
    if (!emailVal || emailVal.indexOf("@") === -1) continue;

    var key = emailVal.toLowerCase();
    if (!accountsMap[key]) {
      accountsMap[key] = {
        email: emailVal,
        password: cols.pass !== -1 ? cellToString_(displayValues[row][cols.pass]) : "",
        totp: cols.totp !== -1 ? cellToString_(displayValues[row][cols.totp]) : "",
        accountType: "ACC SHARE",
        status: cols.status !== -1 ? cellToString_(displayValues[row][cols.status]) : "Sống",
        recordedOn: cols.date !== -1 ? formatCellDate_(values[row][cols.date]) : "",
        purchasedOn: cols.purchased !== -1 ? formatCellDate_(values[row][cols.purchased]) : "",
        grants: [],
      };
      accountsOrder.push(accountsMap[key]);
    }

    var customerName = cols.customer !== -1 ? cellToString_(displayValues[row][cols.customer]) : "";
    var phoneVal = cols.phone !== -1 ? cellToString_(displayValues[row][cols.phone]) : "";
    var startsOn = cols.startsOn !== -1 ? formatCellDate_(values[row][cols.startsOn]) : "";
    var endsOn = cols.endsOn !== -1 ? formatCellDate_(values[row][cols.endsOn]) : "";

    if (customerName || phoneVal) {
      accountsMap[key].grants.push({
        customerName: customerName,
        phone: phoneVal,
        startsOn: startsOn,
        endsOn: endsOn,
      });
    }

    if (customerName) {
      visibleCustomerRows.push({
        sheetRow: sheetRowNumber,
        customerName: customerName,
        hasPhone: Boolean(phoneVal),
      });
    }
  }

  return {
    error: null,
    accounts: accountsOrder,
    hiddenRowsSkipped: hiddenRowsSkipped,
    headerRowIdx: headerRowIdx,
    cols: cols,
    visibleCustomerRows: visibleCustomerRows,
  };
}
