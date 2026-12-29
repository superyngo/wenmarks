// The public address of the web client: static files on Cloudflare Workers (ADR 0005, ADR 0006).
// scripts/deploy uploads the release it tested; nothing is built or deployed at a push.
export default {
  worker: {
    name: "wenmarks",
    compatibilityDate: "2026-12-01",
    domains: ["wenmarks.turkeyang.net"],
    workersDev: false,
    previewUrls: false,
  },
};
