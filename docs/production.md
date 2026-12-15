
# respro production runbook

## Release phases

| Phase | Implemented | Release gate |
| --- | --- | --- |
| Quick wins | GitHub repository authorization on the API and event stream, encrypted credentials, OAuth state and PKCE, CSRF, authenticated webhook intake, Git argument validation, request limits, accessible data coverage | Verify public, private, unauthorized, revoked, signed, duplicate, and tampered request cases against a staging installation |
| Core production | PostgreSQL sessions and records, bounded GitHub sync, versioned tasks, renewable worker leases, retries, SSE replay, request IDs, readiness, metrics, CI, local-data migration | Pass the shared SQLite and PostgreSQL regression suite, build the image, rehearse a PostgreSQL restore, and observe load at the intended repository count |
| Differentiators | Advisory merge forecasts, review triage, delivery metrics, Slack digest, citation-backed assistant, GitHub issues and Projects, scoped admin settings and audit | Pilot on one installation and enable individual features after the team confirms data coverage, destinations, and provider permissions |

## Configure GitHub and deployment

1. Register a GitHub App. Set the homepage to the HTTPS public origin, the user authorization callback to PUBLIC_URL/api/auth/github/callback and the webhook URL to PUBLIC_URL/api/webhook. Use a high-entropy webhook secret. GitHub sends installation events automatically. Subscribe to push, pull request, pull request review, deployment status, and repository events. [GitHub App permissions](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/choosing-permissions-for-a-github-app)
2. Grant repository Contents, Pull requests, and Deployments read access. Metadata is implicit. Grant Issues read/write for issue creation and Checks read/write for advisory check publication. For project linking, grant Organization Projects read/write and choose a project owned by the repository’s GitHub account. Install only on the repositories the deployment should manage. [GitHub webhook event requirements](https://docs.github.com/en/webhooks/webhook-events-and-payloads)
3. Set PUBLIC_URL to the HTTPS origin and use the same origin for CLIENT_URL if set. Configure DATABASE_URL, independent random SESSION_SECRET and GITHUB_WEBHOOK_SECRET values of at least 32 characters, GITHUB_APP_ID, GITHUB_APP_SLUG, GITHUB_APP_PRIVATE_KEY, GITHUB_CLIENT_ID, and GITHUB_CLIENT_SECRET through your deployment secret store. Use the OAuth credentials from the GitHub App registration. Supply the same session, database, and provider configuration to API and worker.
4. Deploy the Docker image to an HTTPS reverse proxy with only the upstream exposed. The Compose example binds the API on loopback. Set POSTGRES_PASSWORD for Compose and use the matching password in DATABASE_URL with host db, database respro, and user respro. Run docker compose up -d --build. The worker uses the same image with node worker.js. With a managed database, run the API and worker independently against its PostgreSQL endpoint.
5. Configure the proxy to replace forwarded headers, stream SSE without response buffering, allow 2 MB GitHub JSON payloads, and tolerate at least 100 seconds for model responses. TRUST_PROXY=1 assumes exactly one trusted reverse proxy hop. Restrict access to the API upstream at the network boundary.
6. Point OLLAMA_BASE_URL at a trusted Ollama service reachable from the worker and API. Configure OLLAMA_CHAT_MODEL and OLLAMA_SUMMARY_MODEL. Set OLLAMA_EMBEDDING_MODEL for vector reranking on top of lexical retrieval. Source snippets, diffs, and metadata may be sent to that service for enabled AI workflows.
7. Set METRICS_TOKEN and configure your collector to scrape /api/metrics with the token. Use SLACK_WEBHOOKS_JSON to assign a channel separately to each immutable installationId:repositoryId key. An administrator can then enable the daily UTC digest from Team operations. Create a test issue to verify project addition before enabling issue routing for a pilot team.

## Verify the workspace

- Use an administrator, a read-only collaborator on a private repository, and a signed-out viewer. Confirm that a revoked member loses access and that a guest can still browse the public snapshot. Check that summaries and task data remain scoped.
- Submit a GitHub test delivery and replay it from GitHub’s delivery screen. Confirm receipt and exactly one processed job. Restart the worker during a staged job and confirm completion or retry after its lease expires. [GitHub delivery redelivery](https://docs.github.com/en/webhooks/testing-and-troubleshooting-webhooks/redelivering-webhooks)
- Open one conflicting pull request and one clean pull request. Verify each Check is advisory and anchored to the current head and base. Push a new base commit and verify the forecast is revised. Keep this Check optional in branch protection.
- Compare delivery metrics with observed repository events. Sample counts are part of the report. First-review and production deployment statistics begin with observed events. Recent closed pull requests are periodically sampled for merge duration.
- Enable indexing on a sandbox repository containing suitable test files. Verify citations by opening their immutable line permalinks. Disable indexing and confirm the indexed excerpts are removed. Check preview and delivery against the repository’s configured Slack channel.
- Validate release behaviour at the planned workload. Track HTTP p95, 5xx rates, job age, and GitHub rate limits. Load-test with fixture provider responses before a live pilot. Measure throughput with two workers and check that one repository lease is held at a time.

## Operations

- Use /api/health/live for process liveness and /api/health/ready for PostgreSQL plus a recent worker heartbeat. Page on sustained readiness failure, rising 5xx rate, and respro_oldest_runnable_job_age_seconds above the expected service delay. Start with five minutes of sustained queue age and adjust during the pilot. Keep request IDs and job IDs in structured log searches.
- The worker retries transient dependency failures and honors GitHub retry delays within its backoff limit. Recent jobs are visible in each workspace. After a worker loss, lease recovery is automatic. Use Refresh for a failed sync, Recheck forecast for a failed PR forecast, and Analyze commit for a failed commit analysis. When a provider cannot confirm an issue or Slack write, verify the target before requesting another write.
- Take encrypted PostgreSQL backups and run a restore rehearsal before the first production rollout. Back up the active deployment secrets in the secret manager. Changing SESSION_SECRET ends existing sessions. Rotate the GitHub signing key and webhook secret with their provider settings.
- Background jobs and delivery receipts retain 30 days. SSE replay retains two days. Restrict database and Git cache volumes to the service identity. The Git cache is rebuildable. For offboarding, revoke the GitHub installation immediately, then apply the deployment’s deletion and backup expiry policy to its tenant records and cached Git data.
- To roll back, roll back the API and worker image together. Preserve the current PostgreSQL state and follow your tested backup procedure if the release requires restoring data.

## Import an existing local board and playbook

Take a SQLite backup with its WAL checkpointed and pause the destination worker while importing. Open the installed destination repository once to register its immutable key. The importer reads the named source repository, verifies the destination with the App, imports without overwriting newer task rows, and records an audit entry. Imported tasks retain their GitHub display names and can be edited by a repository administrator.

~~~bash
cd server
npm run import-legacy -- /path/to/backup.db owner/repository installationId:repositoryId
~~~

Add a JSON playbook path as the last argument if the historical playbook lives only in a file. Verify task counts, deadlines, and playbook entries after import. Restart the worker after checking the destination data.

## Data boundaries

Public exploration uses a separate repository view from installation-backed team data. Repository access is evaluated through GitHub and refreshed whenever a live event stream reconnects. The base snapshot samples the default branch over 90 days. Each endpoint has explicit coverage limits. Merge analysis is advisory and may return unavailable when the merge base falls outside the bounded history. File-overlap analysis samples open PRs. Code indexing starts after a repository administrator opts in and covers a bounded sample of supported source files.
