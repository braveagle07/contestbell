<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Standing Rules

1. Never say a task is done until `npm run verify` passes. Paste its summary in your final report.
2. Never weaken, skip or delete a test to make it pass. If a test is wrong, say why and fix the test openly. List any skipped checks explicitly.
3. Zero console errors AND zero console warnings in the browser, no hydration mismatches, no failed requests.
4. Never push, add a remote, or publish anything. No secrets in the repo.
5. If something can't be verified automatically, say so; never claim it works.
6. Never show the data provider's name ("Clist") in the public UI or API responses, except on `/about`.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
