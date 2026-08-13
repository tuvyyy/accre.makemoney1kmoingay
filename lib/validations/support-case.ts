import {
  SUPPORT_CASE_ISSUE_TYPES,
  SUPPORT_CASE_RESOLUTION_TYPES,
  type SupportCaseIssueType,
  type SupportCaseResolutionType,
} from "@/types";

export function parseSupportCaseCreateBody(body: unknown):
  | { ok: true; data: { orderCode?: string; issueType: SupportCaseIssueType; subject: string | null; description: string } }
  | { ok: false; message: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, message: "Dữ liệu yêu cầu không hợp lệ." };
  }
  const row = body as Record<string, unknown>;
  const allowedKeys = new Set(["order_code", "issue_type", "subject", "description"]);
  if (Object.keys(row).some((key) => !allowedKeys.has(key))) {
    return { ok: false, message: "Yêu cầu chứa trường không được phép." };
  }
  const issueType = typeof row.issue_type === "string" ? row.issue_type : "";
  const description = typeof row.description === "string" ? row.description.trim() : "";
  const subject = typeof row.subject === "string" ? row.subject.trim() : "";
  const orderCode = typeof row.order_code === "string" ? row.order_code.trim() : "";
  if (!SUPPORT_CASE_ISSUE_TYPES.includes(issueType as SupportCaseIssueType)) {
    return { ok: false, message: "Loại vấn đề không hợp lệ." };
  }
  if (description.length < 10 || description.length > 3000) {
    return { ok: false, message: "Mô tả phải có từ 10 đến 3.000 ký tự." };
  }
  if (/<\/?[a-z][^>]*>/i.test(description) || /<\/?[a-z][^>]*>/i.test(subject)) {
    return { ok: false, message: "Nội dung chỉ hỗ trợ văn bản thuần." };
  }
  if (subject.length > 160 || orderCode.length > 80) {
    return { ok: false, message: "Tiêu đề hoặc mã đơn không hợp lệ." };
  }
  return {
    ok: true,
    data: {
      orderCode: orderCode || undefined,
      issueType: issueType as SupportCaseIssueType,
      subject: subject || null,
      description,
    },
  };
}

export function parseSupportMessage(body: unknown) {
  const message = body && typeof body === "object" && !Array.isArray(body)
    && typeof (body as Record<string, unknown>).message === "string"
    ? ((body as Record<string, unknown>).message as string).trim()
    : "";
  return message.length >= 1 && message.length <= 3000 && !/<\/?[a-z][^>]*>/i.test(message) ? message : null;
}

export function parseAdminSupportCommand(body: unknown):
  | { ok: true; data: import("@/lib/services/support-case-service").AdminCaseCommand }
  | { ok: false; message: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, message: "Dữ liệu thao tác không hợp lệ." };
  }
  const row = body as Record<string, unknown>;
  const action = typeof row.action === "string" ? row.action : "";
  const message = typeof row.message === "string" ? row.message.trim() : "";
  const providerReference = typeof row.provider_reference === "string" ? row.provider_reference.trim() : "";
  const short = (value: unknown, max: number) => typeof value === "string" && value.trim().length <= max
    ? value.trim() || undefined : undefined;

  switch (action) {
    case "ACCEPT": return { ok: true, data: { action } };
    case "WAIT_PROVIDER": return { ok: true, data: { action } };
    case "WAIT_CUSTOMER":
    case "CUSTOMER_MESSAGE":
    case "INTERNAL_NOTE":
    case "PROVIDER_RESPONSE":
      if (message.length < 1 || message.length > 3000) return { ok: false, message: "Nội dung phải có từ 1 đến 3.000 ký tự." };
      return action === "PROVIDER_RESPONSE"
        ? { ok: true, data: {
            action,
            message,
            providerReference: providerReference.slice(0, 160) || undefined,
            result: short(row.result, 60),
            keepWaiting: row.keep_waiting === true,
          } }
        : { ok: true, data: { action, message } };
    case "PROVIDER_CONTACTED":
      return { ok: true, data: {
        action,
        message: message.slice(0, 3000) || undefined,
        contactId: short(row.contact_id, 80),
        channel: short(row.channel, 40),
        providerReference: providerReference.slice(0, 160) || undefined,
      } };
    case "RESOLVE": {
      const resolutionType = typeof row.resolution_type === "string" ? row.resolution_type : "";
      const resolutionNote = typeof row.resolution_note === "string" ? row.resolution_note.trim() : "";
      if (!SUPPORT_CASE_RESOLUTION_TYPES.includes(resolutionType as SupportCaseResolutionType)
        || resolutionNote.length < 3 || resolutionNote.length > 3000) {
        return { ok: false, message: "Kết quả hoặc ghi chú xử lý không hợp lệ." };
      }
      return { ok: true, data: {
        action,
        resolutionType: resolutionType as SupportCaseResolutionType,
        resolutionNote,
        internalNote: short(row.internal_note, 3000),
      } };
    }
    case "REJECT": {
      const reason = typeof row.reason === "string" ? row.reason.trim() : "";
      return reason.length >= 3 && reason.length <= 3000
        ? { ok: true, data: { action, reason, internalNote: short(row.internal_note, 3000) } }
        : { ok: false, message: "Lý do từ chối phải có từ 3 đến 3.000 ký tự." };
    }
    default: return { ok: false, message: "Thao tác không được hỗ trợ." };
  }
}
