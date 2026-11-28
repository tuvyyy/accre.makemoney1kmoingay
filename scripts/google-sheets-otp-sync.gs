/**
 * AccRe — Google Sheets ⇄ Web "Sheet đồng bộ" (Realtime 2 chiều, ACC SHARE only)
 *
 * - Google Sheets -> Web: tự đồng bộ tức thì (1-2 giây) mỗi khi bạn sửa ô (onEdit),
 *   ẩn/hiện dòng (onChange) trên cả máy tính lẫn app điện thoại, kèm dự phòng mỗi 1 phút.
 * - Web -> Google Sheets: nhận chỉnh sửa (tên khách, SĐT, ngày bắt đầu, ngày hết hạn, gia hạn +1T)
 *   qua Web App doPost(e) ngay lập tức (~1-2 giây) và tự điền ngược cột SĐT cho ô trống.
 * - Cách ly hoàn toàn với bảng quản lý cũ (/admin/otp) và quyền OTP của khách cho đến khi bấm Áp dụng.
 */

var PROP_URL = "ACCRE_SYNC_URL";
var PROP_SECRET = "ACCRE_SYNC_SECRET";
var PROP_SHEET = "ACCRE_SHEET_NAME";
var DEFAULT_SHEET_NAME = "GPT PLUS";
var TZ = "Asia/Ho_Chi_Minh";

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("AccRe Sync")
    .addItem("Đồng bộ ngay với web", "syncAccShareToStaging")
    .addSeparator()
    .addItem("Bật đồng bộ realtime (sửa là đồng bộ ngay)", "installAutoSyncTrigger")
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
  installRealtimeTriggers();
  SpreadsheetApp.getUi().alert(
    "Đã bật đồng bộ REALTIME (tự đẩy ngay sau 1-2 giây khi sửa ô hoặc ẩn/hiện hàng, kèm kiểm tra dự phòng mỗi 1 phút).",
  );
}

/**
 * Có thể chạy trực tiếp từ Apps Script Editor (không cần UI) để bật toàn bộ trigger realtime.
 */
function installRealtimeTriggers() {
  removeAutoSyncTrigger_(true);
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  ScriptApp.newTrigger("onSheetEditSync")
    .forSpreadsheet(ss)
    .onEdit()
    .create();

  ScriptApp.newTrigger("onSheetChangeSync")
    .forSpreadsheet(ss)
    .onChange()
    .create();

  ScriptApp.newTrigger("syncAccShareAuto")
    .timeBased()
    .everyMinutes(1)
    .create();

  Logger.log("Đã cài đặt đủ 3 trigger realtime: onSheetEditSync (onEdit), onSheetChangeSync (onChange), syncAccShareAuto (1 phút).");
}

function removeAutoSyncTrigger() {
  removeAutoSyncTrigger_(false);
}

function removeAutoSyncTrigger_(silent) {
  var managed = {
    syncAccShareAuto: true,
    onSheetEditSync: true,
    onSheetChangeSync: true,
  };
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (managed[triggers[i].getHandlerFunction()]) {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
  if (!silent) {
    SpreadsheetApp.getUi().alert("Đã tắt toàn bộ lịch tự động đồng bộ.");
  }
}

function syncAccShareToStaging() {
  runSync_(true);
}

function syncAccShareAuto() {
  runSync_(false);
}

function onSheetEditSync(e) {
  try {
    var props = PropertiesService.getScriptProperties();
    var targetSheetName = (props.getProperty(PROP_SHEET) || DEFAULT_SHEET_NAME).trim();
    if (e && e.range && e.range.getSheet && e.range.getSheet().getName() !== targetSheetName) {
      return;
    }
  } catch (err) {
    // fallback to normal sync
  }
  runSyncWithLock_(false);
}

function onSheetChangeSync(e) {
  runSyncWithLock_(false);
}

function runSyncWithLock_(interactive) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(2500)) {
    return;
  }
  try {
    runSync_(interactive);
  } finally {
    lock.releaseLock();
  }
}

/**
 * Web App endpoint (Web AccRe -> Google Sheet realtime)
 * Triển khai: Triển khai -> Lần triển khai mới -> Ứng dụng web (Thực thi dưới dạng: Tôi, Người có quyền truy cập: Bất kỳ ai)
 * Bảo mật: kiểm tra khớp tuyệt đối ACCRE_SYNC_SECRET trước khi ghi vào Sheet.
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(8000)) {
    return jsonResponse_({ ok: false, message: "Sheet đang bận đồng bộ, thử lại sau giây lát." });
  }
  try {
    var props = PropertiesService.getScriptProperties();
    var expectedSecret = (props.getProperty(PROP_SECRET) || "").trim();
    var sheetName = (props.getProperty(PROP_SHEET) || DEFAULT_SHEET_NAME).trim();
    if (!expectedSecret || expectedSecret.length < 16) {
      return jsonResponse_({ ok: false, message: "Chưa cấu hình ACCRE_SYNC_SECRET." });
    }

    var rawText = e && e.postData && e.postData.contents ? e.postData.contents : "";
    var payload = {};
    try {
      payload = JSON.parse(rawText);
    } catch (parseErr) {
      return jsonResponse_({ ok: false, message: "JSON không hợp lệ." });
    }

    if (!payload || typeof payload.secret !== "string" || payload.secret.trim() !== expectedSecret) {
      return jsonResponse_({ ok: false, message: "Unauthorized" });
    }

    if (payload.action === "PING") {
      return jsonResponse_({ ok: true, sheetName: sheetName });
    }

    if (payload.action === "APPLY_EDITS") {
      var edits = Array.isArray(payload.edits) ? payload.edits : [];
      var ss = SpreadsheetApp.getActiveSpreadsheet();
      var sheet = ss.getSheetByName(sheetName) || ss.getActiveSheet();
      if (!sheet) {
        return jsonResponse_({ ok: false, message: "Không tìm thấy tab Sheet." });
      }
      var applied = applyEditsToSheet_(sheet, edits);
      return jsonResponse_({
        ok: true,
        appliedIds: applied.appliedIds,
        resolvedDates: applied.resolvedDates,
        appliedCount: applied.appliedIds.length,
      });
    }

    return jsonResponse_({ ok: false, message: "Thao tác không hỗ trợ." });
  } catch (err) {
    return jsonResponse_({ ok: false, message: String(err && err.message ? err.message : err) });
  } finally {
    lock.releaseLock();
  }
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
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

  // 1. Apply any queued web edits that haven't been pushed via webhook yet
  var appliedEditIds = [];
  if (body.pendingEdits && body.pendingEdits.length) {
    var appliedRes = applyEditsToSheet_(sheet, body.pendingEdits);
    appliedEditIds = appliedRes.appliedIds || [];
    if (appliedEditIds.length > 0) {
      try {
        UrlFetchApp.fetch(url, {
          method: "post",
          contentType: "application/json",
          headers: { Authorization: "Bearer " + secret },
          payload: JSON.stringify({ action: "ACK_EDITS", editIds: appliedEditIds }),
          muteHttpExceptions: true,
        });
      } catch (ackErr) {
        // Non-fatal: will clear next cycle
      }
    }
  }

  // 2. Backfill empty SĐT cells from resolved web customers
  var backfill = backfillPhonesToSheet_(sheet, parsed, body.resolvedPhones || {});

  var s = body.staged || {};
  var lines = [
    "Đã đồng bộ realtime với tab Sheet đồng bộ (/admin/otp/google-sheet)!",
    "- Acc ACC SHARE đang hiển thị: " + (s.accountsStaged || 0),
    "- Tổng dòng khách đang hiển thị: " + (s.totalGrantRows || 0) + " (có SĐT: " + (s.rowsWithPhone || 0) + ", chưa có SĐT: " + (s.rowsWithoutPhone || 0) + ")",
    "- Hàng đang ẩn trên Sheet (đã bỏ qua): " + (parsed.hiddenRowsSkipped || 0),
    "- Tự bổ sung SĐT về Google Sheet: " + backfill.filledCount + " ô" + (backfill.createdColumn ? " (đã tự tạo thêm cột SĐT cạnh cột Khách)" : ""),
  ];
  if (appliedEditIds.length > 0) {
    lines.push("- Đã ghi ngược chỉnh sửa từ web về Sheet: " + appliedEditIds.length + " dòng");
  }
  lines.push("- Bảng quản lý cũ & quyền khách hiện tại vẫn giữ nguyên an toàn.");
  if (s.warnings && s.warnings.length) {
    lines.push("- Cảnh báo: " + s.warnings.slice(0, 5).join(" | "));
  }

  var report = lines.join("\n");
  Logger.log(report);
  if (interactive) {
    SpreadsheetApp.getUi().alert(report);
  }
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

function normalizeExactName_(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function formatCellDate_(value) {
  if (value === null || value === undefined || value === "") return "";
  if (Object.prototype.toString.call(value) === "[object Date]" && !isNaN(value.getTime())) {
    return Utilities.formatDate(value, TZ, "yyyy-MM-dd");
  }
  return String(value).trim();
}

function parseIsoDateToSheetDate_(iso) {
  if (!iso || typeof iso !== "string") return null;
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function cellToString_(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return String(value);
  return String(value).trim();
}

function applyEditsToSheet_(sheet, edits) {
  if (!edits || !edits.length) return { appliedIds: [], resolvedDates: {} };
  var parsed = extractAccShareAccounts_(sheet);
  if (parsed.error || parsed.headerRowIdx === -1) return { appliedIds: [], resolvedDates: {} };

  var cols = parsed.cols;
  var headerRowNum = parsed.headerRowIdx + 1;
  var phoneColNum = cols.phone !== -1 ? cols.phone + 1 : -1;
  var appliedIds = [];
  var touchedTargets = [];

  for (var i = 0; i < edits.length; i++) {
    var edit = edits[i];
    if (!edit || !edit.id || !edit.accountEmail) continue;
    var targetEmail = String(edit.accountEmail).trim().toLowerCase();

    // Locate the matching visible row for this account
    var targetSheetRow = -1;
    if (typeof edit.sheetRow === "number" && edit.sheetRow > headerRowNum) {
      for (var k = 0; k < parsed.visibleCustomerRows.length; k++) {
        var rowInfo = parsed.visibleCustomerRows[k];
        if (rowInfo.sheetRow === edit.sheetRow && rowInfo.accountEmail === targetEmail) {
          targetSheetRow = edit.sheetRow;
          break;
        }
      }
    }
    if (targetSheetRow === -1 && edit.previousCustomerName) {
      var prevKey = normalizeExactName_(edit.previousCustomerName);
      for (var k2 = 0; k2 < parsed.visibleCustomerRows.length; k2++) {
        var rowInfo2 = parsed.visibleCustomerRows[k2];
        if (rowInfo2.accountEmail === targetEmail && normalizeExactName_(rowInfo2.customerName) === prevKey) {
          targetSheetRow = rowInfo2.sheetRow;
          break;
        }
      }
    }

    if (targetSheetRow === -1) continue;

    // Update customer name
    if (cols.customer !== -1 && typeof edit.customerName === "string" && edit.customerName.trim()) {
      sheet.getRange(targetSheetRow, cols.customer + 1).setValue(edit.customerName.trim());
    }

    // Update SĐT if provided
    if (typeof edit.phone === "string" && edit.phone.trim()) {
      if (phoneColNum === -1 && cols.customer !== -1) {
        var customerColNum = cols.customer + 1;
        sheet.insertColumnAfter(customerColNum);
        phoneColNum = customerColNum + 1;
        // Shift column indices after inserted column
        if (cols.startsOn >= cols.customer + 1) cols.startsOn += 1;
        if (cols.endsOn >= cols.customer + 1) cols.endsOn += 1;
        var customerHeaderCell = sheet.getRange(headerRowNum, customerColNum);
        var phoneHeaderCell = sheet.getRange(headerRowNum, phoneColNum);
        customerHeaderCell.copyTo(phoneHeaderCell, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
        phoneHeaderCell.setValue("SĐT");
        sheet.setColumnWidth(phoneColNum, 120);
      }
      if (phoneColNum !== -1) {
        var phoneCell = sheet.getRange(targetSheetRow, phoneColNum);
        phoneCell.setNumberFormat("@");
        phoneCell.setValue(edit.phone.trim());
      }
    }

    // Update Ngày bắt đầu as real Date so formulas (Ngày hết hạn / Đã dùng / Còn lại) recalculate cleanly
    if (cols.startsOn !== -1 && typeof edit.startsOn === "string" && edit.startsOn.trim()) {
      var startDate = parseIsoDateToSheetDate_(edit.startsOn);
      if (startDate) {
        sheet.getRange(targetSheetRow, cols.startsOn + 1).setValue(startDate);
      }
    }

    // Update Ngày hết hạn: PRESERVE Sheet formula unless user explicitly typed a custom end date!
    if (cols.endsOn !== -1 && typeof edit.endsOn === "string" && edit.endsOn.trim()) {
      var endCell = sheet.getRange(targetSheetRow, cols.endsOn + 1);
      var existingFormula = endCell.getFormula();
      if (edit.endsOnExplicit === true) {
        var customEndDate = parseIsoDateToSheetDate_(edit.endsOn);
        if (customEndDate) {
          endCell.setValue(customEndDate);
        }
      } else if (!existingFormula) {
        // Self-heal formula from a nearby row in the same column if one exists
        var restoredFormula = false;
        var maxRow = sheet.getLastRow();
        var offsets = [1, -1, 2, -2, 3, -3, 4, -4, 5, -5];
        for (var oi = 0; oi < offsets.length; oi++) {
          var candRow = targetSheetRow + offsets[oi];
          if (candRow <= headerRowNum || candRow > maxRow) continue;
          var donor = sheet.getRange(candRow, cols.endsOn + 1);
          if (donor.getFormula()) {
            donor.copyTo(endCell, SpreadsheetApp.CopyPasteType.PASTE_FORMULA, false);
            restoredFormula = true;
            break;
          }
        }
        if (!restoredFormula) {
          var fallbackEndDate = parseIsoDateToSheetDate_(edit.endsOn);
          if (fallbackEndDate) {
            endCell.setValue(fallbackEndDate);
          }
        }
      }
      // If existingFormula is already present and !endsOnExplicit, leave the formula untouched so Google Sheets computes it!
    }

    appliedIds.push(edit.id);
    touchedTargets.push({ id: edit.id, row: targetSheetRow });
  }

  // Flush formulas and read back exact Sheet-calculated dates
  var resolvedDates = {};
  if (touchedTargets.length > 0) {
    SpreadsheetApp.flush();
    for (var ti = 0; ti < touchedTargets.length; ti++) {
      var t = touchedTargets[ti];
      resolvedDates[t.id] = {
        startsOn: cols.startsOn !== -1 ? formatCellDate_(sheet.getRange(t.row, cols.startsOn + 1).getValue()) : "",
        endsOn: cols.endsOn !== -1 ? formatCellDate_(sheet.getRange(t.row, cols.endsOn + 1).getValue()) : "",
      };
    }
  }

  return { appliedIds: appliedIds, resolvedDates: resolvedDates };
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
        sheetRow: sheetRowNumber,
        customerName: customerName,
        phone: phoneVal,
        startsOn: startsOn,
        endsOn: endsOn,
      });
    }

    if (customerName) {
      visibleCustomerRows.push({
        sheetRow: sheetRowNumber,
        accountEmail: key,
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
