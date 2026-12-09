import "dotenv/config";

/**
 * Central, validated environment config. The process refuses to start when a
 * security-critical variable is missing instead of silently using a default.
 */
function required(name: string): string {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const JWT_SECRET = required("JWT_SECRET");
if (JWT_SECRET.length < 16) {
  throw new Error("JWT_SECRET must be at least 16 characters long");
}

export const env = {
  NODE_ENV: process.env.NODE_ENV || "development",
  isProduction: process.env.NODE_ENV === "production",
  PORT: Number(process.env.PORT) || 1994,
  JWT_SECRET,
  FRONTEND_URL: process.env.FRONTEND_URL || "http://localhost:1993",
  // Online payments are optional: without these keys only cash on delivery is offered.
  RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID || "",
  RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET || "",
  razorpayEnabled: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
  // Vercel Blob storage for uploaded images. Without it images are saved to the local uploads folder.
  BLOB_READ_WRITE_TOKEN: process.env.BLOB_READ_WRITE_TOKEN || "",
  // Shiprocket courier booking. Optional: without the API user only manual courier details are used.
  SHIPROCKET_EMAIL: process.env.SHIPROCKET_EMAIL || "",
  SHIPROCKET_PASSWORD: process.env.SHIPROCKET_PASSWORD || "",
  SHIPROCKET_API_BASE: (process.env.SHIPROCKET_API_BASE || "https://apiv2.shiprocket.in/v1/external").replace(/\/+$/, ""),
  // Sent by Shiprocket in the x-api-key header of every tracking webhook.
  SHIPROCKET_WEBHOOK_TOKEN: process.env.SHIPROCKET_WEBHOOK_TOKEN || "",
  shiprocketConfigured: Boolean(process.env.SHIPROCKET_EMAIL && process.env.SHIPROCKET_PASSWORD),
  // Vercel Cron sends "Authorization: Bearer <CRON_SECRET>" to scheduled routes.
  CRON_SECRET: process.env.CRON_SECRET || "",
} as const;
