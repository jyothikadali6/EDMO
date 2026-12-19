# EDMO 360 Campaign Planner

A campaign-planning prototype for fictional Connected University. Marketing teams can turn an event brief into a reviewed channel plan, approve campaign assets, and simulate a launch. The planner uses fictional data only; it does not connect to real student records or advertising platforms.

## Features

- Create an event brief with event type, program, title, date, time, audience, registration goal, and paid budget.
- Compare six channel recommendations. Each includes its intended audience, rationale, editable budget, estimated registrations, and cost-per-registration assumption.
- Generate channel ad copy, one event landing page, and one registration form. Edit, regenerate, and approve assets individually.
- Enforce Google Search character limits, outcome-promise checks, email consent, budget limits, and approval gates on the server.
- Confirm the plan, every asset approval, and the simulated launch. See what went live and review the audit trail.
- Use the chat planner to turn a plain-language event description into a brief, then continue through the same approval workflow.
- Filter campaign activity and export a JSON handoff bundle with the brief, selected channels, assets, launch state, and audit history.

## Assignment Coverage

| Requirement | Status | Notes |
| --- | --- | --- |
| Brief, 4-6 recommendations, editable channel budgets, and registration estimates | Complete | Includes six channel options and a goal projection. |
| Channel drafts, landing page, registration form, and asset editing/regeneration | Complete | One ad per selected channel, plus one landing page and one registration form. |
| Server-side content checks and approval/launch gates | Complete | Includes Google Search limits, outcome-claim checks, consent, budget, approvals, and launch confirmation. |
| Marketing/Admissions access and audit trail | Prototype | Admissions is denied by the UI and API when using the demo role. Role and username are supplied in request headers, so this is not production authentication and can be spoofed. |
| Persistent data | Complete locally | SQLite persists locally; Render's free web service uses ephemeral storage, so deployed data can reset after spin-down, restart, or redeploy. |
| Offline template generator and optional environment-keyed LLM | Complete | Both use the `TextGenerator` interface. |
| At least eight meaningful tests | Complete | The suite contains 19 tests. |
| Chat flow with confirmation gates | Complete | Brief, plan, each asset approval, and launch require confirmation. |
| README setup, architecture, data model, decisions, next steps, and AI-tool disclosure | Complete | Local setup takes five steps or fewer. |
| Fictional institution/data | Complete | Uses Connected University and an `example.edu` placeholder; no real student records are included. |
| GitHub repository | Complete | [github.com/jyothikadali6/EDMO](https://github.com/jyothikadali6/EDMO) |
| Deployed prototype URL | Outstanding | `render.yaml` is ready, but a Render service has not been created, so there is no live URL yet. |

## Quick Start

Requires Node.js 20 or later and npm.

1. Install dependencies: `npm install`
2. Optional: copy `.env.example` to `.env` to configure the optional text provider. The default template generator works offline.
3. Start the app: `npm run dev`
4. Open the Vite URL shown in the terminal, usually `http://localhost:5173`.
5. Run tests in another terminal with `npm test`.

The development command starts the React/Vite frontend and Express API together. SQLite data is stored at `data/edmo.sqlite` and survives page reloads and server restarts.

## Chat Examples

Open **Plan with chat** and enter a prompt, or select **Try an example**. These prompts are supported:

```text
Plan a webinar for the Online MBA on Jan 14 with $4,000
Create an open house for the Data Science MS on Mar 9, 2027 at 6:00 PM ET with $2,500
Plan a campus tour for the Computer Science BS on Apr 12 with $3,000, 120 registrations
Plan an open house for the Data Science MS on Mar 9, 2027 at 6:00 PM ET with $2,500, 80 registrations audience: career changers title: Data Science Open House
```

The chat uses a structured parser, not an open-ended LLM conversation. It understands event type, program, date, budget, and optional time, registration goal, audience, and title. When details are omitted, it supplies prototype defaults. Review and confirm the parsed brief before it is saved; the chat then asks for confirmation before plan approval, each asset approval, and launch.

## Workflow and Safety

1. **Brief:** enter the event and campaign goal.
2. **Channel plan:** choose from Meta, LinkedIn, Google Search, retargeting, organic social, and email. Estimates use `floor(channel budget / channel cost per registration)`.
3. **Creative review:** review the generated ad, landing page, and registration form. Editing an approved asset resets it to draft.
4. **Checks:** server-side validation blocks Google Search headlines over 30 characters, descriptions over 90 characters, admission or outcome promises, and forms without email consent. The API also enforces budget and approval prerequisites.
5. **Launch:** launch is simulated. It is unavailable until every asset is valid and approved, and requires final confirmation.

The Marketing demo user can use the planner. The Admissions demo user is denied in both the interface and API. Switch roles from the header. Demo identity is represented by request headers for this prototype; this is not production authentication. A real deployment should use institutional SSO and server-verified roles.

## Architecture

```text
React + TypeScript (Vite)
        | /api requests with demo role
        v
Express API -> role checks -> workflow gates and content checks
        |                              |
        +-> CampaignStore (SQLite)     +-> TextGenerator interface
        |                                  +-> TemplateGenerator (offline)
        +-> Audit log                      +-> LlmGenerator (optional)
```

The UI provides immediate feedback, but the API is authoritative for authorization, validation, and workflow transitions. `server/checks.ts` is shared with the UI and called again by the server before approval and launch.

## Data Model

- `campaign_state` stores one active campaign as a `CampaignState` JSON payload: brief, recommendations, approval state, assets, and launch state.
- `audit_log` stores actor, role, action, target, and UTC timestamp for brief/plan edits, approvals, asset edits and regeneration, and launches.
- `CampaignAsset` records an asset ID, kind (`ad`, `landing`, or `form`), channel, content, and status.

This prototype intentionally supports one active campaign. A multi-institution product should scope campaigns and audit records by institution and campaign IDs.

## Text Generation

Both implementations satisfy the `TextGenerator` interface in `server/generator.ts`:

- `TemplateGenerator` is the default. It runs offline and needs no API key.
- `LlmGenerator` is optional and uses the OpenAI Chat Completions API. Enable it by setting `TEXT_GENERATOR=llm`, `OPENAI_API_KEY`, and optionally `OPENAI_MODEL` in the server environment.

Never commit `.env` files or API keys. `.gitignore` excludes environment files and the local SQLite database. Generated text is still subject to the same server-side validation and human approval gates.

## Tests

Run `npm test`. The 19 tests cover natural-language parsing, valid dates, Google Search limits, prohibited outcome claims, email consent, API role denial, CORS, budget and plan gates, unsafe asset approval, launch prerequisites, and audit actor/timestamp records.

## Deployment

This free-tier setup uses Vercel for the frontend and Render's free web service for the API. The Render service uses SQLite on its ephemeral filesystem because free web services do not support persistent disks. **This is suitable for a demo, not reliable data storage:** campaign state and audit history can be lost whenever the free service spins down after inactivity, restarts, or redeploys. The free Render service can also take about a minute to wake after inactivity. For persistent deployed data, use a paid Render disk or change the app to use a managed database.

### Deploy the API to Render

1. Sign in to [Render](https://dashboard.render.com/) and connect GitHub, making sure Render can access [this repository](https://github.com/jyothikadali6/EDMO).
2. Choose **New + → Blueprint**, select the `master` branch of this repository, and let Render detect `render.yaml`.
3. Confirm the Blueprint selects the **Free** plan and does not create a persistent disk, then create it.
4. Wait for the deploy to finish. Open the service URL and check `<your-render-service-url>/api/health`; it should return `{"ok":true}`. Save the service URL for the Vercel setup.

### Deploy the frontend to Vercel

1. Sign in to [Vercel](https://vercel.com/) and choose **Add New → Project**. Import this same GitHub repository.
2. Use the repository root as the project root. Vercel should detect Vite; use `npm run build` as the build command and `dist` as the output directory.
3. Add the environment variable `VITE_API_BASE_URL` with the Render service URL, for example `https://edmo-360-campaign-planner.onrender.com` (no trailing slash). Set it for the Production environment; set it for Preview too if you will test preview deployments.
4. Deploy and open the Vercel URL. Save the exact production origin, such as `https://edmo-planner.vercel.app`.
5. In Render, open the service's **Environment** settings and add `FRONTEND_ORIGINS` with the Vercel origin. For example: `https://edmo-planner.vercel.app`. You can list additional exact origins separated by commas if needed. Save the change and let Render redeploy.
6. Reload the Vercel site and try creating a test brief. Confirm the Render `/api/health` endpoint still responds. Remember that the deployed SQLite data is temporary on the free tier.

The frontend API URL is compiled into the Vercel build, so redeploy Vercel after changing `VITE_API_BASE_URL`. No LLM key is needed; the default template generator works offline. Keep optional provider keys in Render's environment settings, never in GitHub. Launch remains simulated even when deployed.

## Key Decisions

- Keep generation useful offline; make external text generation opt-in.
- Require human confirmation at each approval and launch boundary.
- Enforce authorization and content checks on the server, not just in React.
- Use SQLite for straightforward persistent prototype storage.
- Keep the chat parser deterministic and route its actions through the same campaign API as the form workflow.
- Use simulated demo identities rather than presenting the prototype as a production identity system.

## AI Tooling

I used GitHub Copilot to help scaffold and implement the application, troubleshoot and rectify code issues, and refine the documentation. I reviewed the resulting changes and validated the project with `npm run build` and `npm test` (19 tests). I can explain the implementation and its prototype limitations during review.

## Next Steps

1. Replace demo role headers with institutional SSO and server-verified authorization.
2. Support multiple campaigns, institution-scoped data, and concurrent editing.
3. Add richer channel-specific creative variants, accessibility and brand checks, and asset-level approval history.
4. Add provider retries, structured-output validation, cost and latency telemetry, and human-reviewed regeneration.
5. Integrate consent-aware CRM audiences and real ad-platform launch adapters behind a separate production approval gate.