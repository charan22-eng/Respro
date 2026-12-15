
# respro

respro gives GitHub teams a workspace for repository activity, pull request review, merge forecasts, delivery metrics, AI-assisted investigation, and PR-linked tasks.

- **Overview and activity** show a dated GitHub snapshot, default-branch commit history, a project playbook, and an optional AI summary.
- **Collaboration** shows conflicts reproduced by a bounded Git merge test and file overlap among observed pull requests.
- **Team operations** brings together review triage, 30-day observed delivery metrics, CSV export, Slack digest previews, issue creation, GitHub Projects, integration settings, audit events, and background job history.
- **Tasks and chat** are available to authorized GitHub collaborators. Tasks use versioned writes and UTC deadlines. Chat draws from server-side repository context and can cite opt-in source excerpts at exact commits.

## Local development

Install Node.js 24 or newer, npm, and Git 2.38 or newer. Ollama is optional for GitHub data and tasks. Copy [.env.example](.env.example) to server/.env if you want to configure credentials, a persistent session secret, or model settings.

~~~bash
npm ci --prefix server
npm ci --prefix client
npm run dev --prefix server
~~~

In a second terminal run the frontend.

~~~bash
npm run dev --prefix client
~~~

Open [the local workspace](http://localhost:5173). A public owner/repository can be loaded without signing in. Set the GitHub App variables to connect private repositories and use team workflows. Local development uses a SQLite file and an in-process worker by default. Set DATABASE_URL to use PostgreSQL locally.

## Verification

~~~bash
npm test --prefix server
npm run build --prefix client
~~~

The server suite uses fixture GitHub, Ollama, and Slack responses. It exercises OAuth and access revocation, raw webhook signing and deduplication, concurrent board updates, job leases, live event replay, scoped AI citations, integration permissions, and real Git merge classification. Set RESPRO_TEST_DATABASE_URL to a fresh disposable PostgreSQL database to run the same suite on PostgreSQL. CI runs both databases and the frontend build.

## Deployment and roadmap

Use the [production runbook](docs/production.md) for GitHub App permissions, reverse proxy setup, deployment controls, legacy SQLite migration, release gates, and recovery steps. Production runs the built frontend and API on one HTTPS origin, uses PostgreSQL for shared state, and runs the worker separately.

## License

MIT
