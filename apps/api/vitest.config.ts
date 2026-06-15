import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    fileParallelism: false,
    env: {
      JWT_SECRET: "test-jwt-secret-16char-min"
    }
  }
});
