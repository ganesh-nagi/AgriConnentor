# AgriConnentor — Hybrid Cloudflare Deployment

## Architecture

- **Public Frontend & Same-Origin API Proxy:** Cloudflare Workers Static Assets (`cloudflare/wrangler.jsonc`, `cloudflare/src/index.ts`)
  - Deployed URL: `https://agriconnentor.vantagewave-qa.workers.dev`
  - Serves `frontend/dist` with SPA route-refresh fallback (`not_found_handling: "single-page-application"`)
  - Proxies `/api/*` with `run_worker_first: ["/api/*"]`, rewrites `/api/health` -> `/actuator/health`, disables edge caching (`Cache-Control: no-store`), preserves `Cookie`, `Set-Cookie`, and `X-XSRF-TOKEN` headers, and injects `CF-Access-Client-Id` / `CF-Access-Client-Secret` from Worker secrets.
- **Persistent Backend Tunnel:** Cloudflare Tunnel `agriconnentor-origin` (`17590fff-1554-4399-b938-ac7b64dd078a`)
  - Origin hostname: `agriconnentor-origin.vantagewave.in` -> `http://127.0.0.1:8080`
  - Config template: `cloudflare/tunnel-config.example.yml` (local untracked config lives in `%USERPROFILE%\.cloudflared\agriconnentor-config.yml`).
- **Backend & Database:** Local Windows laptop running Java 25 + Spring Boot (`server.forward-headers-strategy: native`, `SESSION_COOKIE_SECURE=true`) + native PostgreSQL 18 on `localhost:5432`.

## Remaining One-Time Manual Steps

### 1. Cloudflare Access Origin Protection (Zero Trust Dashboard)
Wrangler's OAuth token lacks write permission to `/access/service_tokens` (`403 Forbidden`), so create the service token once in **Cloudflare Zero Trust**:
1. Go to **Zero Trust → Access → Service Auth → Service Tokens → Create Service Token** (`agriconnentor-worker-origin-token`).
2. Store the generated credentials as Worker secrets (never commit them):
   ```powershell
   cd cloudflare
   wrangler secret put CF_ACCESS_CLIENT_ID
   wrangler secret put CF_ACCESS_CLIENT_SECRET
   ```
3. Go to **Zero Trust → Access → Applications → Add an application → Self-hosted**:
   - Application domain: `agriconnentor-origin.vantagewave.in`
   - Policy action: **Service Auth**, Include: **Service Token** = `agriconnentor-worker-origin-token`.
4. Confirm direct unauthenticated access to `https://agriconnentor-origin.vantagewave.in/actuator/health` is blocked while `https://agriconnentor.vantagewave-qa.workers.dev/api/health` returns `200 UP`.

### 2. Run Backend & Tunnel on the Windows Laptop (with Native PostgreSQL 18)
1. Ensure native PostgreSQL 18 is running (`agriconnentor` database) and `backend/application-local.yml` is configured locally.
2. Copy `%USERPROFILE%\.cloudflared\17590fff-1554-4399-b938-ac7b64dd078a.json` and `%USERPROFILE%\.cloudflared\agriconnentor-config.yml` onto the laptop hosting PostgreSQL (if deploying from a different laptop).
3. Start the backend and tunnel:
   ```powershell
   .\scripts\start-backend-deployed.ps1
   .\scripts\start-tunnel.ps1
   ```
4. Register automatic restore after Windows restart:
   ```powershell
   .\scripts\install-windows-startup.ps1
   ```

## Redeploying Frontend Updates
```powershell
cd frontend
npm ci
npm run build
cd ..\cloudflare
wrangler deploy
```
