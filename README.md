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
| Persistent data | Complete locally | SQLite persists state; the Render configuration mounts a persistent disk. |
| Offline template generator and optional environment-keyed LLM | Complete | Both use the `TextGenerator` interface. |
| At least eight meaningful tests | Complete | The suite contains 18 tests. |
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

Run `npm test`. The 18 tests cover natural-language parsing, valid dates, Google Search limits, prohibited outcome claims, email consent, API role denial, budget and plan gates, unsafe asset approval, launch prerequisites, and audit actor/timestamp records.

## Deployment

The repository includes [`render.yaml`](render.yaml), which defines a Node web service, a `0.5c-512mb` paid compute plan, a 1 GB persistent disk mounted at `/var/data`, and the offline template generator. The disk is required because the app stores its SQLite database there; a free service without a persistent disk will not meet the data-persistence requirement.

### Deploy Using the Render Dashboard

1. Sign in to [Render](https://dashboard.render.com/) and make sure your Render account is connected to GitHub and can access [this repository](https://github.com/jyothikadali6/EDMO).
2. In the Render Dashboard, choose **New +** and then **Blueprint**.
3. Select the `jyothikadali6/EDMO` repository and the `master` branch. Render should detect the root-level `render.yaml`.
4. Review the Blueprint. It should show the `edmo-360-campaign-planner` web service, the `0.5c-512mb` plan, and a 1 GB disk mounted at `/var/data`. Confirm the plan and disk charges shown by Render, then choose **Apply** or **Create Blueprint**.
5. Open the service's **Events** or **Logs** page and wait for the first deploy to finish successfully. The build command is `npm ci --include=dev && npm run build`; this installs build tools even though `NODE_ENV=production`. The start command is `npm start` and uses the production `tsx` dependency.
6. Open the service's `onrender.com` URL. Check that the planner loads, then open `<your-service-url>/api/health`; it should return `{"ok":true}`. Create a test brief and refresh the page to confirm the SQLite-backed state persists.

No LLM key is needed for the default deployment. To enable the optional provider, add `TEXT_GENERATOR=llm` and `OPENAI_API_KEY` under the service's **Environment** settings (and optionally `OPENAI_MODEL`), then save and redeploy. Keep secrets in Render's environment settings, never in GitHub. Launch remains simulated even when the app is deployed.

## Key Decisions

- Keep generation useful offline; make external text generation opt-in.
- Require human confirmation at each approval and launch boundary.
- Enforce authorization and content checks on the server, not just in React.
- Use SQLite for straightforward persistent prototype storage.
- Keep the chat parser deterministic and route its actions through the same campaign API as the form workflow.
- Use simulated demo identities rather than presenting the prototype as a production identity system.

## AI Tooling

I used GitHub Copilot to help scaffold and implement the application, troubleshoot and rectify code issues, and refine the documentation. I reviewed the resulting changes and validated the project with `npm run build` and `npm test` (18 tests). I can explain the implementation and its prototype limitations during review.

## Next Steps

1. Replace demo role headers with institutional SSO and server-verified authorization.
2. Support multiple campaigns, institution-scoped data, and concurrent editing.
3. Add richer channel-specific creative variants, accessibility and brand checks, and asset-level approval history.
4. Add provider retries, structured-output validation, cost and latency telemetry, and human-reviewed regeneration.
5. Integrate consent-aware CRM audiences and real ad-platform launch adapters behind a separate production approval gate.