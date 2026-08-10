/**
 * PM2 — Norton BSC (reports.arso-oran.org)
 *
 * Port map:
 *   norton-bsc-api  → 3021  (Express API — apps/api)
 *   norton-bsc-web  → 3020  (Next.js — IIS reverse-proxies here)
 *
 * Run: npm run pm2:start
 * Restart: npm run pm2:restart
 * Safe restart (all 5 server apps, frees ports): npm run pm2:restart:safe
 */
const path = require("node:path");

const root = __dirname;
const nextCli = path.join(root, "node_modules/next/dist/bin/next");
const API_PORT = "3021";
const WEB_PORT = "3020";

module.exports = {
  apps: [
    {
      name: "norton-bsc-api",
      cwd: path.join(root, "apps/api"),
      script: "dist/src/server.js",
      interpreter: "node",
      env: { NODE_ENV: "production", PORT: API_PORT },
      autorestart: true,
      max_restarts: 999,
      min_uptime: "10s",
      restart_delay: 3000,
      exp_backoff_restart_delay: 200,
      kill_timeout: 5000,
      listen_timeout: 10000
    },
    {
      name: "norton-bsc-web",
      cwd: path.join(root, "apps/web"),
      script: "node",
      args: [nextCli, "start", "-p", WEB_PORT, "-H", "0.0.0.0"],
      env: {
        NODE_ENV: "production",
        NEXT_TELEMETRY_DISABLED: "1",
        PORT: WEB_PORT,
        API_PROXY_PORT: API_PORT
      },
      autorestart: true,
      max_restarts: 999,
      min_uptime: "10s",
      restart_delay: 3000,
      exp_backoff_restart_delay: 200,
      kill_timeout: 5000,
      listen_timeout: 10000
    }
  ]
};
