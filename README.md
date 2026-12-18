# Respro

respro gives GitHub teams a workspace for repository activity, pull request review, merge forecasts, delivery metrics, AI-assisted investigation, and PR-linked tasks.

- **Overview and activity** show a dated GitHub snapshot, default-branch commit history, a project playbook, and an optional AI summary.
- **Collaboration** shows conflicts reproduced by a bounded Git merge test and file overlap among observed pull requests.
- **Team operations** brings together review triage, 30-day observed delivery metrics, CSV export, Slack digest previews, issue creation, GitHub Projects, integration settings, audit events, and background job history.
- **Tasks** are available to authorized GitHub collaborators and use versioned writes and UTC deadlines.
- **Ask respro** answers questions about the website and open repository. Choose the built-in guide, an installed Ollama chat model, OpenAI, Google Gemini or Anthropic Claude.

[Historical merge benchmark](docs/merge-benchmark.md) · Respro agreed with Git on 100 Flask merge replays. A shared-file check raised 11 false alarms across those same pairs.

## Review a possible merge conflict

[Get Respro](https://respro-download.vercel.app/) · [Run the tests](#verification) · [Deployment guide](docs/production.md)

Two branches may edit the same file without touching the same lines. Open a repository with overlapping pull requests and compare the file overlap with the trial merge result under **Collaboration**.

- **Overlap** tells the reviewer where two changes meet.
- **A reproduced conflict** means Git could not combine the tested revisions cleanly.
- **A clean merge** still needs tests and a code review. Git cannot tell whether the combined behavior is correct.

The comparison applies to the revisions tested. Recheck after either branch changes.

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

## Chat and retrieval

Select **Ask respro** on the home page, or open **Respro help** in the repository assistant. The built-in guide searches curated instructions in `server/services/helpGuide.js` and returns a matching entry without a model, login or API key. Selecting a model sends matching guide entries with your question. Help mode never fetches repository data.

In **Repository** mode, public viewers can ask about the public GitHub snapshot and README. For relevant questions Respro reads the public README from GitHub, separate from the dated snapshot. Members can also use the workspace playbook and code excerpts when an administrator enables indexing in Team operations → Integrations. The index samples up to 80 supported files and 250 chunks. Set `OLLAMA_EMBEDDING_MODEL` for semantic ranking alongside keyword matching. Otherwise retrieval uses text and filename matches. Follow the source links to check the answer.

### Choosing a model

- **Ollama** runs on the machine hosting Respro. Start Ollama, run `ollama pull llama3.2:3b` if needed, choose Ollama and refresh the installed model list. The server uses `OLLAMA_BASE_URL` and prefers `OLLAMA_CHAT_MODEL`. Production requires sign-in for server-hosted Ollama. Configure a trusted local Ollama instance for local inference.
- **OpenAI, Gemini or Claude** use an API key you enter in the provider field. Specify a model ID available to your account and confirm sharing. Respro forwards the key to the chosen provider for each request. Only enter keys on a trusted Respro server over HTTPS or localhost. The app keeps the key in component memory and does not persist it to browser storage or the database. Charges and provider retention policies may apply.
- Switching topic or provider drops the current chat and key. Changing the key or model starts a new conversation. Clear chat removes the current key. The selector only affects chat. Background summaries, commit analysis and optional embeddings still use their separate Ollama settings.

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

## When a merge forecast goes stale

Suppose PR #12 and PR #18 both edit the same file. A new commit on #18 can remove that overlap without changing #12. Respro checks each recorded peer against the latest stored pull requests when rendering the team report. If #18 changes revision, closes, becomes a draft or switches target branch, its old overlap disappears. A Git conflict between #12 and its unchanged base remains visible.

A new peer or a changed peer that previously shared no files also makes coverage partial. Comparisons scan up to six peers and display up to twelve shared paths per peer. Partial results call for manual review. The file cache requires both commit IDs. Freshness depends on GitHub events and synchronization.

Run `node --test server/test/forecastCoverage.test.js` from the repo root to exercise these transitions without GitHub credentials.
