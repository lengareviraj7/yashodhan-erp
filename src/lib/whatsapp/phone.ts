export interface NormalizedWhatsAppPhone {
  valid: boolean;
  e164: string | null;
  waDigits: string | null;
  local10: string | null;
  reason: string | null;
}

const INDIAN_MOBILE_10_REGEX = /^[6-9]\d{9}$/;

/**
 * Normalize an Indian mobile number to strict E.164 (`+91XXXXXXXXXX`) and
 * `wa.me` digits (`91XXXXXXXXXX`), stripping spaces, dashes, and leading 0/+91.
 */
export function normalizeIndianWhatsAppPhone(
  rawPhone?: string | null
): NormalizedWhatsAppPhone {
  const trimmed = (rawPhone ?? "").trim();
  if (!trimmed) {
    return {
      valid: false,
      e164: null,
      waDigits: null,
      local10: null,
      reason: "Mobile number is missing",
    };
  }

  // Keep digits only after stripping punctuation, spaces, dashes, and parentheses
  let digits = trimmed.replace(/\D/g, "");
  if (!digits) {
    return {
      valid: false,
      e164: null,
      waDigits: null,
      local10: null,
      reason: "Mobile number is missing",
    };
  }

  // Strip international dialing prefix `0091...` or `91...` when longer than 10 digits
  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  }
  while (digits.length > 10 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  }

  if (!INDIAN_MOBILE_10_REGEX.test(digits)) {
    return {
      valid: false,
      e164: null,
      waDigits: null,
      local10: null,
      reason: "Enter a valid 10-digit Indian mobile number (starting with 6-9)",
    };
  }

  return {
    valid: true,
    e164: `+91${digits}`,
    waDigits: `91${digits}`,
    local10: digits,
    reason: null,
  };
}

/** Build a `https://wa.me/...` deep link for an already normalized phone number. */
export function buildWaMeUrl(waDigits: string, message: string): string {
  const cleanDigits = waDigits.replace(/\D/g, "");
  return `https://wa.me/${cleanDigits}?text=${encodeURIComponent(message)}`;
}
