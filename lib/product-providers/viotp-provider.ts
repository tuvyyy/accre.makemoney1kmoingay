import { env } from "@/lib/env";
import {
  readLimitedProviderText,
  secureProviderFetch,
} from "@/lib/product-providers/security";
import type {
  FulfillmentInput,
  FulfillmentResult,
  ProductProviderAdapter,
} from "@/lib/product-providers/types";

const VIETNAM_NETWORKS = [
  "MOBIFONE",
  "VINAPHONE",
  "VIETTEL",
  "VIETNAMOBILE",
  "ITELECOM",
  "WINTEL",
] as const;
const MAX_SESSION_AGE_MS = 20 * 60 * 1000;

type ViotpResponse<T> = {
  status_code?: number | string;
  success?: boolean;
  message?: string;
  data?: T;
};

type RentData = {
  phone_number?: string;
  re_phone_number?: string;
  countryISO?: string;
  countryCode?: string;
  balance?: number;
  request_id?: string | number;
};

type SessionData = {
  ID?: string | number;
  ServiceID?: string | number;
  ServiceName?: string;
  Status?: string | number;
  Price?: string | number;
  Phone?: string;
  SmsContent?: string;
  IsSound?: string | boolean;
  CreatedTime?: string;
  Code?: string;
  PhoneOriginal?: string;
  CountryISO?: string;
  CountryCode?: string;
};

type ViotpCheckpoint = {
  provider: "VIOTP";
  requestId: string;
  phoneNumber: string;
  serviceId: string;
  serviceName: string;
  countryISO: "VN";
  countryCode: "84";
  rentedAt: string;
};

function statusCode(payload: ViotpResponse<unknown>) {
  const parsed = Number(payload.status_code);
  return Number.isFinite(parsed) ? parsed : null;
}

function message(payload: ViotpResponse<unknown>, fallback: string) {
  return typeof payload.message === "string" && payload.message.trim()
    ? payload.message.trim()
    : fallback;
}

function formatVietnamPhone(value: unknown) {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (/^0\d{9}$/.test(digits)) return digits;
  if (/^84\d{9}$/.test(digits)) return `0${digits.slice(2)}`;
  if (/^\d{9}$/.test(digits)) return `0${digits}`;
  return "";
}

function isVietnam(countryISO: unknown, countryCode: unknown) {
  return String(countryISO ?? "").toUpperCase() === "VN"
    && String(countryCode ?? "") === "84";
}

function readCheckpoint(value: Record<string, unknown> | null | undefined) {
  if (!value || value.provider !== "VIOTP") return null;
  const requestId = String(value.requestId ?? "").trim();
  const phoneNumber = formatVietnamPhone(value.phoneNumber);
  const serviceId = String(value.serviceId ?? "").trim();
  if (!requestId || !phoneNumber || !serviceId) return null;
  return {
    provider: "VIOTP",
    requestId,
    phoneNumber,
    serviceId,
    serviceName: String(value.serviceName ?? "Thuê SIM OTP").trim(),
    countryISO: "VN",
    countryCode: "84",
    rentedAt: String(value.rentedAt ?? new Date().toISOString()),
  } satisfies ViotpCheckpoint;
}

async function requestJson<T>(endpoint: URL) {
  const response = await secureProviderFetch("VIOTP", endpoint, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  const text = await readLimitedProviderText(response);
  let payload: ViotpResponse<T>;
  try {
    payload = JSON.parse(text) as ViotpResponse<T>;
  } catch {
    throw new Error(
      response.ok
        ? "VIOTP returned a non-JSON response"
        : `VIOTP HTTP ${response.status}`,
    );
  }
  return { payload, response };
}

function pendingResult(
  checkpoint: ViotpCheckpoint,
  rawResponse: unknown,
): FulfillmentResult {
  return {
    success: true,
    providerOrderId: checkpoint.requestId,
    pending: {
      checkpoint,
      progressData: {
        type: "VIOTP_WAITING",
        content: checkpoint.phoneNumber,
        raw: {
          phone_number: checkpoint.phoneNumber,
          country_iso: "VN",
          service_name: checkpoint.serviceName,
          status: "WAITING_FOR_OTP",
        },
      },
      retryAfterSeconds: 5,
    },
    rawResponse,
  };
}

function rejectedResult(
  payload: ViotpResponse<unknown>,
  fallback: string,
): FulfillmentResult {
  const code = statusCode(payload);
  return {
    success: false,
    errorCode: code === -2
      ? "INSUFFICIENT_PROVIDER_BALANCE"
      : code === -3
        ? "VIOTP_OUT_OF_STOCK"
        : code === -4
          ? "VIOTP_SERVICE_UNAVAILABLE"
          : code === 401
            ? "VIOTP_AUTH_FAILED"
            : "VIOTP_REJECTED",
    errorMessage: message(payload, fallback),
    rawResponse: payload,
  };
}

async function rentVietnamNumber(input: FulfillmentInput) {
  const endpoint = new URL("/request/getv2", env.viotpApiBaseUrl);
  endpoint.searchParams.set("token", env.viotpApiToken);
  endpoint.searchParams.set("serviceId", input.externalProductId ?? "");
  endpoint.searchParams.set("country", "vn");
  endpoint.searchParams.set("network", VIETNAM_NETWORKS.join("|"));

  const { payload, response } = await requestJson<RentData>(endpoint);
  if (response.status >= 500) {
    throw new Error(
      `VIOTP HTTP ${response.status}; kết quả thuê số chưa rõ, cần đối soát`,
    );
  }
  if (!response.ok || payload.success !== true || statusCode(payload) !== 200) {
    return rejectedResult(payload, `VIOTP HTTP ${response.status}`);
  }

  const data = payload.data;
  if (!data) {
    throw new Error("VIOTP đã nhận yêu cầu nhưng không trả dữ liệu phiên thuê số");
  }
  if (!isVietnam(data.countryISO, data.countryCode)) {
    throw new Error(
      "VIOTP trả về SIM không phải Việt Nam; đã chặn giao và cần đối soát",
    );
  }
  const requestId = String(data?.request_id ?? "").trim();
  const phoneNumber = formatVietnamPhone(
    data?.re_phone_number ?? data?.phone_number,
  );
  if (!requestId || !phoneNumber) {
    throw new Error(
      "VIOTP đã nhận yêu cầu nhưng thiếu mã phiên hoặc số điện thoại; cần đối soát",
    );
  }
  const checkpoint: ViotpCheckpoint = {
    provider: "VIOTP",
    requestId,
    phoneNumber,
    serviceId: input.externalProductId ?? "",
    serviceName: input.productName,
    countryISO: "VN",
    countryCode: "84",
    rentedAt: new Date().toISOString(),
  };
  return pendingResult(checkpoint, payload);
}

async function pollVietnamOtp(checkpoint: ViotpCheckpoint) {
  const rentedAt = Date.parse(checkpoint.rentedAt);
  if (!Number.isFinite(rentedAt) || Date.now() - rentedAt > MAX_SESSION_AGE_MS) {
    return {
      success: false,
      errorCode: "VIOTP_SESSION_EXPIRED",
      errorMessage: "Phiên thuê SIM đã quá thời gian chờ OTP; cần admin xử lý",
    } satisfies FulfillmentResult;
  }

  const endpoint = new URL("/session/getv2", env.viotpApiBaseUrl);
  endpoint.searchParams.set("requestId", checkpoint.requestId);
  endpoint.searchParams.set("token", env.viotpApiToken);
  const { payload, response } = await requestJson<SessionData>(endpoint);

  if (!response.ok || payload.success !== true || statusCode(payload) !== 200) {
    return rejectedResult(payload, `VIOTP HTTP ${response.status}`);
  }

  const data = payload.data;
  if (!data) {
    return {
      success: false,
      errorCode: "VIOTP_EMPTY_SESSION",
      errorMessage: "VIOTP không trả thông tin phiên thuê số",
      rawResponse: payload,
    } satisfies FulfillmentResult;
  }
  if (!isVietnam(data.CountryISO, data.CountryCode)) {
    throw new Error("Phiên VIOTP không còn khớp SIM Việt Nam; cần đối soát");
  }

  const sessionStatus = Number(data.Status);
  if (sessionStatus === 0) return pendingResult(checkpoint, payload);
  if (sessionStatus === 2) {
    return {
      success: false,
      errorCode: "VIOTP_SESSION_EXPIRED",
      errorMessage: "Phiên thuê SIM đã hết hạn trước khi nhận được OTP",
      rawResponse: payload,
    } satisfies FulfillmentResult;
  }

  const code = String(data.Code ?? "").trim();
  const smsContent = String(data.SmsContent ?? "").trim();
  if (sessionStatus !== 1 || (!code && !smsContent)) {
    return {
      success: false,
      errorCode: "VIOTP_INCOMPLETE_OTP",
      errorMessage: "VIOTP báo hoàn tất nhưng chưa trả nội dung OTP",
      rawResponse: payload,
    } satisfies FulfillmentResult;
  }

  const phoneNumber = formatVietnamPhone(
    data.PhoneOriginal ?? data.Phone ?? checkpoint.phoneNumber,
  ) || checkpoint.phoneNumber;
  const deliveryLines = [
    `Tài khoản / Số điện thoại: ${phoneNumber}`,
    code ? `Mã OTP: ${code}` : "",
    smsContent ? `Ghi chú: ${smsContent}` : "",
  ].filter(Boolean);

  return {
    success: true,
    providerOrderId: checkpoint.requestId,
    deliveryData: {
      type: "VIOTP_OTP",
      content: deliveryLines.join("\n"),
      raw: {
        phone_number: phoneNumber,
        code,
        sms_content: smsContent,
        is_sound: data.IsSound === true || data.IsSound === "true",
        service_name: data.ServiceName ?? checkpoint.serviceName,
        country_iso: "VN",
      },
    },
    rawResponse: payload,
  } satisfies FulfillmentResult;
}

export const viotpProvider: ProductProviderAdapter = {
  code: "VIOTP",
  async fulfillOrder(input) {
    if (!env.viotpApiEnabled || !env.viotpApiToken) {
      return {
        success: false,
        errorCode: "VIOTP_NOT_CONFIGURED",
        errorMessage: "Kho VIOTP chưa được cấu hình hoặc đang tắt",
      };
    }
    if (!input.externalProductId) {
      return {
        success: false,
        errorCode: "VIOTP_PRODUCT_ID_MISSING",
        errorMessage: "Thiếu mã dịch vụ VIOTP",
      };
    }

    const checkpoint = readCheckpoint(input.checkpoint);
    if (!checkpoint) return rentVietnamNumber(input);

    try {
      return await pollVietnamOtp(checkpoint);
    } catch (error) {
      return {
        success: false,
        errorCode: "VIOTP_POLL_FAILED_SAFE",
        errorMessage: error instanceof Error
          ? error.message
          : "Không thể kiểm tra phiên OTP VIOTP",
      };
    }
  },
};
