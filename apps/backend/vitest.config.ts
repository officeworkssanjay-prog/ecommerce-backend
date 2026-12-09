import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
    testTimeout: 20000,
    hookTimeout: 30000,
    // Tests share one database, so run files one after another.
    fileParallelism: false,
    env: {
      NODE_ENV: "test",
      // Fake gateway keys: the Razorpay HTTP call is mocked, signature checks use the real code.
      RAZORPAY_KEY_ID: "rzp_test_unit_key",
      RAZORPAY_KEY_SECRET: "rzp_test_unit_secret_value",
      // Fake Shiprocket: every HTTP call is answered by a stub in the tests; the stored provider stays MANUAL elsewhere.
      SHIPROCKET_EMAIL: "api-user@unit.test",
      SHIPROCKET_PASSWORD: "unit-test-password",
      SHIPROCKET_API_BASE: "https://shiprocket.unit.test/v1/external",
      SHIPROCKET_WEBHOOK_TOKEN: "whk_unit_test_token_123",
      CRON_SECRET: "cron_unit_test_secret_123",
    },
  },
});
