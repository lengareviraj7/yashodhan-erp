import { z } from "zod";

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "Username must be at least 3 characters")
  .max(40, "Username must be at most 40 characters")
  .regex(
    /^[a-z0-9._-]+$/,
    "Username may contain only lowercase letters, numbers, ., _, -"
  );

export const strongPasswordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must be at most 128 characters")
  .regex(/[A-Za-z]/, "Password must contain at least one letter")
  .regex(/[0-9]/, "Password must contain at least one number");

export const loginSchema = z.object({
  username: usernameSchema,
  password: z
    .string()
    .min(1, "Password is required")
    .max(128, "Password is too long"),
  rememberMe: z
    .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
    .optional()
    .transform((v) => v === true || v === "true" || v === "1"),
});

export type LoginInput = z.infer<typeof loginSchema>;
