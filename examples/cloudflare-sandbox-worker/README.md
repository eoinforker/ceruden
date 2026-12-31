# Ceruden Cloudflare Sandbox Worker

Turnkey self-hosted Cloudflare Sandbox bridge for Ceruden's **Cloud Computers** feature (built on `@cloudflare/sandbox` + Cloudflare Containers).

## Deploy in 2 minutes

```bash
cd examples/cloudflare-sandbox-worker
npm install
npx wrangler secret put SANDBOX_AUTH_TOKEN   # generate a strong random token
npx wrangler deploy
```

Then in Ceruden, open **Settings → Remote hosts → Cloud computers**, choose **Cloudflare**, and paste:

```text
https://ceruden-sandbox-worker.<your-subdomain>.workers.dev|<your-SANDBOX_AUTH_TOKEN>
```
