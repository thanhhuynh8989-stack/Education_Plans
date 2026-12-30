// ============================================================================
// 06_Main_Router.gs - CỔNG ĐIỀU PHỐI HTTP POST & XỬ LÝ CORS CHO GITHUB PAGES
// ============================================================================

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return jsonResponse({
    success: true,
    service: "DTU Teaching Workload API",
    timestamp: new Date().toISOString()
  });
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({ success: false, message: "Dữ liệu yêu cầu trống." });
    }

    const req = JSON.parse(e.postData.contents);
    const action = String(req.action || "").trim();
    const token = String(req.token || "").trim();
    const payload = req.payload || {};

    // Các endpoint công khai (không cần token)
    if (action === "loginManual") {
      return jsonResponse(handleLoginManual(payload));
    }
    if (action === "loginSSO") {
      return jsonResponse(handleLoginSSO(payload));
    }

    // Xác thực phiên cho mọi endpoint nghiệp vụ
    const user = verifySessionToken(token);
    if (!user) {
      return jsonResponse({
        success: false,
        code: "UNAUTHORIZED",
        expired: true,
        message: "Phiên đăng nhập đã hết hạn hoặc không hợp lệ."
      });
    }

    switch (action) {
      case "getAccessibleTeachers":
        return jsonResponse(handleGetAccessibleTeachers(user));
      case "getMasterLockStatus":
        return jsonResponse(handleGetMasterLockStatus());
      case "toggleMasterLock":
        return jsonResponse(handleToggleMasterLock(user, payload));
      case "toggleTeacherLock":
        return jsonResponse(handleToggleTeacherLock(user, payload));
      case "getTeacherDetails":
        return jsonResponse(handleGetTeacherDetails(user, payload));
      case "saveTeacherDetails":
        return jsonResponse(handleSaveTeacherDetails_(payload, user));
      case "getAllTkbClasses":
        return jsonResponse(getAllTkbClasses(payload));
      case "getCompressedTkbCatalog":
        return jsonResponse(handleGetCompressedTkbCatalog());
      case "getAccessibleClasses":
        return jsonResponse(handleGetAccessibleClasses(user));
      case "updateClassAssignment":
        return jsonResponse(handleUpdateClassAssignment_(payload, user));
      case "getDmHocPhan":
        return jsonResponse(handleGetDmHocPhan(user));
      case "updateDmHocPhan":
        return jsonResponse(handleUpdateDmHocPhan(user, payload));
      case "getSpecialCourseRules":
        return jsonResponse(handleGetSpecialCourseRules_(payload, user));
      case "saveSpecialCourseRules":
        return jsonResponse(handleSaveSpecialCourseRules_(payload, user));
      case "importTkbData":
        return jsonResponse(handleImportTkbData_(payload, user));
      case "startBatchSync":
        return jsonResponse(handleBatchSyncSmartMerge_(payload, user));
      case "startBatchStatistics":
        return jsonResponse(handleStartBatchStatistics(user, payload));
      case "initSummaryReport":
        return jsonResponse(handleInitSummaryReport(user, payload));
      case "appendSummaryBatch":
        return jsonResponse(handleAppendSummaryBatch(user, payload));
      case "finalizeSummaryReport":
        return jsonResponse(handleFinalizeSummaryReport(user, payload));
      case "downloadSummaryFile":
        return jsonResponse(handleDownloadSummaryFile(user, payload));
      case "getQueueStatus":
        return jsonResponse(handleGetQueueStatus(payload));
      case "previewPersonalReport":
      case "getPersonalReportLink":
        return jsonResponse(handlePreviewPersonalReport(user, payload));
      case "exportPersonalPdf":
        return jsonResponse(handleExportPersonalPdf(user, payload));
      default:
        return jsonResponse({ success: false, message: "Action không được hỗ trợ: " + action });
    }
  } catch (err) {
    return jsonResponse({
      success: false,
      message: err && err.message ? err.message : String(err)
    });
  }
}