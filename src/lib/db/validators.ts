export const integerValidator = {
  validator: (value: number) =>
    typeof value === "number" && Number.isFinite(value) && Number.isInteger(value),
  message: "{PATH} must be an integer (paise or whole pieces)",
};

export const nonNegativeIntValidator = {
  validator: (value: number) =>
    typeof value === "number" &&
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value >= 0,
  message: "{PATH} must be a non-negative integer",
};

export const positiveIntValidator = {
  validator: (value: number) =>
    typeof value === "number" &&
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value > 0,
  message: "{PATH} must be a positive integer",
};

export const nonZeroNumberValidator = {
  validator: (value: number) =>
    typeof value === "number" && Number.isFinite(value) && value !== 0,
  message: "{PATH} must be a non-zero number",
};

export const GST_RATES = [0, 5, 12, 18, 28] as const;

export const gstRateValidator = {
  validator: (value: number) =>
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 40,
  message: "{PATH} must be a valid GST percentage between 0 and 40",
};

export const PAYMENT_MODES = [
  "CASH",
  "UPI",
  "BANK_TRANSFER",
  "CREDIT",
  "CHEQUE",
] as const;
