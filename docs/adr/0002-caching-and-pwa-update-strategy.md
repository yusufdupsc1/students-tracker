# ADR 0002: Service Worker Precache and Update Activation Strategy

**Date:** 2026-11-23  
**Status:** ACCEPTED  
**Owner:** M2 Frontend & PWA Specialist  

## Context
When a new production version of Students Tracker is deployed to Vercel/Nginx, active client sessions must receive the updated bundle without abrupt disruptions to ongoing mark entry or silent cache staleness.

## Decision
1. We use `vite-plugin-pwa` with `generateSW` strategy.
2. All static assets (HTML, JS, CSS, WOFF2 fonts) are precached into versioned Workbox caches.
3. When a new service worker installs and enters the `waiting` state, `virtual:pwa-register` fires `onNeedRefresh`.
4. A persistent Bengali toast notification is presented: "নতুন সংস্করণ প্রস্তুত — আপডেট করুন".
5. Clicking the toast or update button sends `{ type: 'SKIP_WAITING' }` to the service worker and executes `window.location.reload()`, ensuring seamless transitions with zero data loss.

## Consequences
- **Positive**: Predictable, non-disruptive update cycles; no stale shell locking; fully functional offline experience.
- **Negative**: Requires user acknowledgement or fresh tab open to activate new features.
