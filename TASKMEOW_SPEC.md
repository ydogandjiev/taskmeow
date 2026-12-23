# TaskMeow: Product and Technical Specification

> **Baseline:** repository implementation reviewed on December 21, 2026.
> Sections 1-8 describe the current app, including incomplete integrations.
> Section 9 proposes future work; those capabilities are not implemented.
> This is a source-based specification, not certification of a deployed app or
> of support across every Teams client.

## 1. Product overview

TaskMeow is a lightweight to-do app and a showcase of Microsoft Teams platform
capabilities. Users manage personal tasks or a shared task list from a browser,
a Teams tab, a conversational bot, or an embedded task widget. Teams messaging
extensions make existing tasks discoverable and shareable within conversations.

The product favors a short path from capturing a task to acting on it: type a
title, favorite important work, reorder the list, open task details, and mark work
done. Its cat-themed identity appears in the branding and friendly setup copy.

**Primary users**

- Individuals keeping a small personal task list.
- Teams and group chats maintaining a shared list of work.
- Users who prefer capturing and managing tasks conversationally.
- Developers exploring Teams authentication, tabs, bots, cards, and MCP Apps.

TaskMeow is not currently a project-management suite. It has no durable completion
history, assignees, due dates, reminders, subtasks, named projects, or reporting.
Its `date` field records task creation, not a deadline.

## 2. Current functionality

### 2.1 Capability map

| Surface                       | Available experience                                                                                            | Important boundary                                                                                                                  |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Browser app                   | Microsoft sign-in, personal list, task details, favorites, reordering, completion, copyable task links, profile | Shared lists can also be opened with a conversation identifier, but depend on an existing Teams group record and membership lookup. |
| Teams personal app            | My Tasks and My Profile tabs; personal bot conversations                                                        | Uses the same underlying personal tasks as the web app.                                                                             |
| Teams configurable tab        | Our Tasks in a team or group chat, authenticated setup/removal, task-associated conversations                   | Team contexts currently resolve to a team identifier, not an individual channel identifier.                                         |
| Teams AI bot                  | List, add, remove, rename, and star tasks in personal or shared context                                         | Requires an existing TaskMeow user and Azure OpenAI configuration.                                                                  |
| Messaging extension           | Search tasks, insert task cards, unfurl task links, open tasks in a popout with chat                            | Results depend on personal/shared context and access checks.                                                                        |
| MCP App / Teams HTML widget   | List/count, add, favorite, delete, drag to reorder, host-controlled full screen                                 | No title-editing control in the widget itself; transport support depends on the host.                                               |
| GraphQL                       | Alternative personal-task CRUD and current-user query                                                           | Not Microsoft Graph task synchronization; no shared-list API or share-link operation.                                               |
| Older React embed             | Token-based task-list component remains in the source                                                           | Separate from the MCP widget; build, routing, authentication, and task-shape inconsistencies make it an unfinished path.            |
| Slack                         | Optional App Home demo with Complete buttons                                                                    | Uses a separate in-memory sample list, not TaskMeow's MongoDB tasks.                                                                |
| Copilot OpenAPI/plugin assets | Published integration metadata and tool descriptions                                                            | Configuration artifacts exist, but do not establish a working end-to-end connector.                                                 |

### 2.2 Sign-in and navigation

The main app first initializes the selected authentication strategy and attempts
to recover the signed-in user. Otherwise, it presents a branded Microsoft sign-in
screen. A user menu provides Tasks, Profile, and Logout. Profile information is
read-only, and a profile photo is fetched through Microsoft Graph.

The main routes are:

| Route / parameter       | Purpose                                                                                             |
| ----------------------- | --------------------------------------------------------------------------------------------------- |
| `/`                     | Personal task list.                                                                                 |
| `/group?threadId=...`   | Shared task list, with context also available from Teams.                                           |
| `?task=...`             | Select a task and open its details.                                                                 |
| `?shareTag=...`         | Access a personal task through its generated sharing link after authentication.                     |
| `/profile`              | Identity information and a nested-app-auth token diagnostic.                                        |
| `/config` and `/remove` | Teams tab configuration and removal experiences.                                                    |
| `/embed...`             | Legacy React embed entry selection; actual serving also depends on Express routes and built assets. |

A consent banner can prompt the user to sign in again when profile-photo access
requires additional consent. A Teams debug panel exposes host context, tab
settings, and a test dialog launcher. These and the profile token diagnostic
reflect the app's sample/developer-oriented origins.

### 2.3 Task lifecycle

**Create:** In the main list, enter a title in New Task and press Enter. The MCP
widget supports both Enter and an Add button. The bot supports adding multiple
items in one request.

**Read and edit:** Main-list rows display a completion checkbox, title, and
favorite icon. Selecting a title replaces the list with task details, where users
can change the title, toggle completion or favorite status, and save. Back returns
to the list; Teams also gets a back-button handler.

**Favorite:** A boolean star marks importance. Starring does not automatically
move tasks or create a separate priority-sorted view.

**Reorder:** The main UI uses drag-and-drop and saves the moved item's numeric
`order`, calculated from its neighbors. The widget uses native HTML drag-and-drop
with a different ordering calculation. Both display tasks in ascending order.
Ordering parity and persistence are not yet consistent across all surfaces.

**Complete/delete:** Checking a task in the main list immediately deletes it.
Completing it in task details deletes it on Save. The widget exposes Delete
instead of a separate completed state. There is no archive, undo, or restore.
The main list and details use the task's personal/shared context, wait for
deletion confirmation, and show retryable errors without removing failed tasks.

**Synchronize:** REST-backed main lists receive server-sent events (SSE) for
created, updated, and deleted tasks. Reconnection triggers a full refresh. Local
mutations and active drags temporarily suppress remote updates. Strategies
without subscriptions use a 60-second polling fallback. This is not a guarantee
of offline support or conflict-free collaborative editing.

### 2.4 Sharing and collaboration

A personal-task owner can generate a link containing the task ID and a persistent
`shareTag`. Another authenticated user can use that link to view the task.
The detail view identifies it as shared. Although editing controls remain visible,
the personal update/delete service is owner-scoped; sharing is not a collaborative
editing grant. There is no share-link expiry or revocation UI.

Shared-task links use `/group` with task and conversation identifiers. The UI
states that group tasks cannot be shared outside their channel or chat; copying
a link does not grant membership. In Teams, Share in Teams invokes the host's
web-content-sharing experience.

Task details in shared Teams contexts expose a Chat action using the Teams
conversations API. A conversation ID can be stored on the task. This is a link to
Teams discussion, not an app-owned comments system.

### 2.5 Teams installation and conversational features

The repository contains four upload packages: `int`, `prod`, `sso-int`, and
`sso-prod`. Their manifests declare personal tabs, configurable team/group-chat
tabs, a bot, task search, and link handlers. They use manifest v1.25 and
`supportsChannelFeatures: "tier1"`. SSO variants additionally declare
`webApplicationInfo`, a meeting side-panel surface, and a Sign Out extension
command. A manifest declaration alone does not demonstrate a complete workflow:
there is no matching Sign Out extension action handler in the current bot.

Tab setup signs in the user before enabling Save, then configures the shared-list
URL and a removal URL. Removing the tab does not delete its tasks. Setup supports
host theme changes, a profile photo, loading/ready/error states, and retry.
Bot installation registers shared-conversation metadata and sends a welcome.

The AI bot resolves a personal or shared task context and uses Azure OpenAI
function calling to execute list, add, remove, rename, and star operations.
The model's `list` argument does not represent multiple actual lists. Requests
to list tasks produce an interactive HTML widget; other requests normally receive
text. `/reset` clears conversational history, while `/signout` invokes bot sign-out.
History is held in process memory, keyed by conversation, and trimmed to roughly
50 messages.

The search messaging extension performs case-insensitive title matching and
supports paged results. It searches personal tasks outside shared contexts and
shared tasks inside them. Results are Adaptive Cards with a thumbnail preview and
an Open task action. Link unfurling checks task-link context before returning a
card. Cards open a Teams Stageview URL configured for `popoutWithChat`.

### 2.6 Embedded MCP experience

The lightweight widget is plain JavaScript and HTML, independent of React. It
connects to an MCP Apps host through a post-message transport, receives initial
tasks through tool output, and calls server tools for mutations. Creation,
favoriting, and deletion update the UI optimistically, with error messages and
rollback for those operations.

The host can supply theme variables, fonts, safe-area insets, and display-mode
changes. Full screen is a request to the host, not the browser Fullscreen API.
The control appears only when the target mode is advertised and changes to
Exit full screen after entry. When supplied by the Teams integration, a separate
footer opens the full app with chat.

Teams bot replies package the widget as `widget/mcp-ui` content and handle
`htmlwidget/calltool` invokes against the current personal/shared task context.
The external MCP endpoint exposes the same tool names for personal tasks.
The widget is not subscribed to the REST live-update stream.

Opened standalone, the widget displays local sample tasks. A host connection or
initial-data failure also falls back to demo data; this must not be interpreted
as confirmation that real tasks loaded successfully.

## 3. User-interface design

The main app uses Office UI Fabric controls and icons inside a compact white
panel on a branded background. The list is deliberately sparse: title, completion,
favorite, and drag interaction. Details are a simple labeled form rather than a
multi-pane project workspace. The current content panel is approximately
20rem wide and 80vh tall, so it does not yet make effective use of large screens.

The setup/removal experience has a more polished card layout: rounded surfaces,
warm accent colors, user initials/photo, animated sign-in feedback, cat-themed
copy, and dark-theme variables. The MCP widget has its own token-based styling,
a roughly 480px inline maximum width, task-count badge, hover states, loading and
empty states, and a transient error banner. Its full-screen layout removes the
inline width limit.

These are related but separate visual systems. Host-theme support is stronger
in setup and widget views than in the main fixed-color app. Keyboard/touch
reordering, high-contrast behavior, consistent focus management, and responsive
layouts should be treated as future design requirements, not existing guarantees.

## 4. Architecture and data flow

```text
Browser / Teams tabs
  React UI -> auth strategy -> REST task strategy ------+
                            -> GraphQL strategy --------+
                                                       |
Teams messages -> Teams SDK bot -> Azure OpenAI tools ---+-> task-service
Teams search / link invokes -> search and card handlers  |      |
Teams HTML widget -> bot tool invokes ------------------+      +-> MongoDB
External MCP host -> /mcp -> MCP tools -----------------+      |
                                                              +-> event bus
                                                                   |
                                              REST SSE -> main UI -+
```

The application is a single-repository client/server app, not a set of independent
microservices. Most task operations converge on `server/task-service.js`.
Search/link handlers additionally resolve identity, membership, and display cards.

| Location                                        | Responsibility                                                                         |
| ----------------------------------------------- | -------------------------------------------------------------------------------------- |
| `src/App.js`, `src/components/`                 | Routes, list/details, profile, Teams setup, shared consent state, and legacy embed UI. |
| `src/services/`                                 | Authentication and task-backend strategies; profile-photo access.                      |
| `server/app.js`, `server/server.js`             | Express composition, middleware, routes, static assets, HTTP startup, telemetry.       |
| `server/*-model.js`, `server/*-service.js`      | Mongoose entities and application operations.                                          |
| `server/bot-service.js`                         | Teams SDK handlers, AI tool loop, and Bot Framework member lookup.                     |
| `server/task-search.js`, `server/task-links.js` | Messaging-extension search and link unfurling.                                         |
| `server/mcp-server.js`, `server/task-widget.js` | MCP protocol, resource registration, tool results, Teams widget payloads.              |
| `mcp-widget/`                                   | Widget source and separate standalone/Teams builds.                                    |
| `manifest/`                                     | Environment-specific Teams manifests, icons, and upload ZIPs.                          |
| `server/views/`                                 | Pug authentication helper pages and legal pages.                                       |
| `scripts/`                                      | Installation helper, API-key generation, and older embed build helper.                 |

The frontend uses React 17, React Router 6, Office UI Fabric, and React DnD.
It mixes class components with function components/hooks. The server uses
Express 5 and ES modules, Mongoose/MongoDB, Passport's Entra bearer strategy,
Teams SDK, Bot Framework membership APIs, and Azure OpenAI.

### Strategy selection

Authentication is selected at startup from query parameters, in this order:

| Selector                      | Implementation                                                 |
| ----------------------------- | -------------------------------------------------------------- |
| `useTest` or Jest environment | Mock identity.                                                 |
| `inTeams`                     | MSAL with Teams-hosted authentication dialog.                  |
| `inTeamsSSO`                  | Teams `getAuthToken`, with interactive-login fallback support. |
| `inTeamsMSAL`                 | Nested app authentication through MSAL and the Teams host.     |
| No selector                   | Browser MSAL sign-in and token acquisition.                    |

Task access independently selects local-storage mock data with `useTest`,
GraphQL with `useGraph`, or REST by default. Despite its name,
`GraphTasksService` calls this app's `/graphql` endpoint; it does not read
Microsoft To Do or Planner.

## 5. Data and ownership model

| Entity | Stored fields and meaning                                                                                                                                                                      |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Task   | MongoDB `_id`; required `title`; numeric `order` defaulting to 0; `starred` defaulting to false; optional Teams `conversationId`; creation `date`; optional `shareTag`; user/group references. |
| User   | Unique required email; optional display/first/last names; account entries containing provider and external user ID.                                                                            |
| Group  | Unique Teams `threadId` and Bot Framework `serviceUrl`. Represents a shared list's conversation context, not a Microsoft 365 group object.                                                     |

The intended task ownership is either a user or a group, although the schema does
not enforce that exactly one reference exists. There are no separate list,
membership, assignment, comment, or completion-history entities.

**Important current scoping behavior:** both the Teams tab and bot prefer a team
identifier in team contexts and use a chat identifier for group chats. Tasks
are therefore not independently partitioned by channel. The `tier1` manifest
flag must not be treated as proof of channel isolation or external-user readiness.
A future channel-scoped model needs an explicit migration policy for existing
team-shared tasks.

User task updates/deletes constrain queries by user ID; group operations constrain
them by group ID. REST shared-list operations and messaging-extension paths use
Teams membership lookup. Microsoft Graph is currently used for profile data,
including an on-behalf-of exchange for profile photos, not task storage.

## 6. API and integration contracts

### REST and GraphQL

All `/api` routes sit behind Entra bearer authentication.

| Endpoint                                         | Contract                                                                                       |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `GET/POST /api/tasks`                            | List or create personal tasks.                                                                 |
| `GET/PUT/DELETE /api/tasks/:taskId`              | Read a personal/shared-link task; update or permanently delete an owned task.                  |
| `GET /api/tasks/:taskId/share`                   | Generate/retrieve an owner's personal-task share URL.                                          |
| `GET /api/tasks/stream`                          | Personal task events as SSE.                                                                   |
| `GET/POST /api/groups/:threadId/tasks`           | List or create shared tasks after membership lookup.                                           |
| `PUT/DELETE /api/groups/:threadId/tasks/:taskId` | Update or remove a shared task after membership lookup.                                        |
| `GET /api/groups/:threadId/tasks/stream`         | Membership-checked shared-task SSE.                                                            |
| `GET /api/user/image`                            | User profile photo through Microsoft Graph.                                                    |
| `POST /graphql`                                  | Queries `tasks`/`me`; mutations `createTask`, `updateTask`, `deleteTask`; personal scope only. |

SSE emits `{ type, task }`, where type is `created`, `updated`, or `deleted`.
The server sends keep-alive comments every 20 seconds. The client reconnects
with backoff and refreshes the list on connection. The event bus is process-local:
there is no cross-instance broker, durable event log, or replay cursor.

### MCP and Teams widget tools

`/mcp` uses stateless Streamable HTTP. It accepts an API key through `X-API-Key`
or bearer authorization, or an Entra bearer token. Bearer requests resolve the
authenticated user's email; API-key requests currently use a fixed fallback
identity rather than per-user account linking.

| Tool                | Inputs                                                |
| ------------------- | ----------------------------------------------------- |
| `get_tasks`         | None; returns task data and widget resource metadata. |
| `show_tasks_widget` | None; returns the task-list widget data.              |
| `create_task`       | `title`, optional `starred`.                          |
| `update_task`       | `taskId`, optional `title`, `starred`, `order`.       |
| `delete_task`       | `taskId`; permanent deletion.                         |

The resource URI is `ui://taskmeow/tasks-widget.html`. List results carry
`structuredContent` with user, tasks, and count. Mutation results place task
information in JSON text content. Widget task objects expose `id`, while the REST
and GraphQL models use `_id`. `/mcp/health` is an unauthenticated liveness response;
it does not verify database or downstream-service readiness.

The server also publishes `/ai-plugin.json` and `/openapi.json`. The OpenAPI
document describes a `/mcp/tools/call` path, whereas the router handles protocol
requests at `/mcp`. These artifacts need reconciliation before being advertised
as a supported Copilot connector.

## 7. Implementation boundaries and gaps

These observations explain current behavior and inform the backlog; they are
not a comprehensive code or security audit.

| Area                     | Source-observed limitation                                                                                                                                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Completion               | Completion deletes records; past work cannot be reopened or reported on.                                                                                                                                           |
| Conversation association | Saving a conversation association expects a returned task that the UI helper does not return. This flow needs correction before relying on it.                                                                     |
| Creation and ordering    | Core create helpers save title/owner only, despite REST/GraphQL callers passing order/star/conversation fields. Widget reordering renumbers all local items but persists only the moved item.                      |
| External MCP mutations   | External MCP mutation handlers pass a user object to helpers expecting `{ user, group }`, unlike the Teams widget path. End-to-end external mutation support needs repair.                                         |
| Widget refresh           | Initial tool output initializes the list; later host tool-result notifications do not replace the displayed task state. There is no external-change subscription.                                                  |
| Shared-task UX           | A shared-link viewer sees owner-style editing controls even though mutation operations remain owner-scoped.                                                                                                        |
| Client failures          | Error handling varies: some flows show banners, others log, show empty lists, or silently retry. The widget's demo fallback can obscure a failed real connection.                                                  |
| Alternate integrations   | Legacy embed authentication is mounted after the enclosing REST bearer guard; its header-only client does not bypass that guard. Slack is sample-only, and the OpenAPI contract differs from the actual MCP route. |
| Scale and identity       | SSE and bot history are process-local. External-user/channel behavior and the multiple authentication strategies need explicit compatibility testing.                                                              |

## 8. Development, delivery, and verification

The root and `server/` have separate dependency manifests and lockfiles. Install
both for a complete environment (`yarn install` and `yarn --cwd server install`).
On Microsoft-managed devices, `yarn install-msit` installs both through the
package proxy without permanently changing the lockfiles or registry settings.

| Command                                          | Purpose                                                                                                         |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `yarn start`                                     | CRA frontend on port 3000 plus Express on port 3001.                                                            |
| `yarn client` / `yarn server`                    | Run either part separately.                                                                                     |
| `yarn build`                                     | Build React into `server/build/`, then build both widget variants.                                              |
| `yarn build:widget`                              | Standalone single-file `embed.html` plus Teams HTML and external JavaScript under `server/build/teams-widget/`. |
| `yarn test`                                      | CRA/Jest frontend and service tests.                                                                            |
| `node --test server/*.test.js scripts/*.test.js` | Separate Node test suites for server helpers and installation tooling.                                          |
| `yarn lint`                                      | Repository ESLint checks.                                                                                       |

Express serves the production React assets and API from the same application.
Teams packages contain a root manifest and icons. HTTPS and matching Entra
redirect/resource registrations are required for hosted authentication.
The Dockerfile currently starts the development-style command; it is not a
separate production build/deployment pipeline.

Configuration comes from environment variables: Entra application credentials
and base URL, MongoDB connection credentials, a session secret, Azure OpenAI
endpoint/key, optional MCP API key, optional Slack settings, and Application
Insights. Consult `.env.example` alongside the source: the telemetry variable
read by `server/server.js` has an `APPSETTING_` prefix missing from that example.
The bot currently uses a fixed `gpt-4o` Azure deployment and initializes as part
of server startup, so AI configuration is not isolated to an optional feature.

Existing tests cover frontend components/services, widget display mode, Teams
search/link/context helpers, title matching, utilities, and installation tooling.
They are not a replacement for live Teams desktop/web/mobile, channel-type,
authentication, database, and MCP-host integration tests.

## 9. Proposed product backlog

**Live tracking:** [TaskMeow Backlog project](https://github.com/users/ydogandjiev/projects/1).
GitHub issues are the source of truth for status, acceptance criteria, and
dependencies; this specification remains the product and architecture reference.
The board uses Backlog, Ready, In progress, and Done. Issues carry priority,
effort, and area labels and belong to one of four release milestones.
First-release work is further decomposed into native sub-issues under F01-F03
and F08. Parent issues track feature-level acceptance; implementation changes
close individual sub-issues rather than the whole feature.

| Backlog item | GitHub issue                                               | Backlog item | GitHub issue                                               |
| ------------ | ---------------------------------------------------------- | ------------ | ---------------------------------------------------------- |
| F01          | [#217](https://github.com/ydogandjiev/taskmeow/issues/217) | F10          | [#226](https://github.com/ydogandjiev/taskmeow/issues/226) |
| F02          | [#218](https://github.com/ydogandjiev/taskmeow/issues/218) | F11          | [#227](https://github.com/ydogandjiev/taskmeow/issues/227) |
| F03          | [#219](https://github.com/ydogandjiev/taskmeow/issues/219) | F12          | [#228](https://github.com/ydogandjiev/taskmeow/issues/228) |
| F04          | [#220](https://github.com/ydogandjiev/taskmeow/issues/220) | F13          | [#229](https://github.com/ydogandjiev/taskmeow/issues/229) |
| F05          | [#221](https://github.com/ydogandjiev/taskmeow/issues/221) | F14          | [#230](https://github.com/ydogandjiev/taskmeow/issues/230) |
| F06          | [#222](https://github.com/ydogandjiev/taskmeow/issues/222) | F15          | [#231](https://github.com/ydogandjiev/taskmeow/issues/231) |
| F07          | [#223](https://github.com/ydogandjiev/taskmeow/issues/223) | F16          | [#232](https://github.com/ydogandjiev/taskmeow/issues/232) |
| F08          | [#224](https://github.com/ydogandjiev/taskmeow/issues/224) | F17          | [#233](https://github.com/ydogandjiev/taskmeow/issues/233) |
| F09          | [#225](https://github.com/ydogandjiev/taskmeow/issues/225) |              |                                                            |

### Direction and prioritization

Evolve TaskMeow into **a lightweight, Teams-native action tracker**: capture work
where discussion happens, make ownership and deadlines visible, and help people
follow through without turning every task into a project-management workflow.
Keep simple personal lists fast. Integrate with Microsoft 365 task systems rather
than immediately reproducing their full feature sets.

Priorities: **P0** establishes a trustworthy baseline, **P1** delivers the next
user-facing release, **P2** expands collaboration, and **P3** explores broader
integrations. Effort is relative: **S** is localized, **M** crosses UI/API/model
boundaries, and **L** requires a new workflow or platform integration. These are
planning estimates, not delivery commitments.

| ID  | Priority / effort | Capability and user benefit                                                                              | Definition of done / dependencies                                                                                                                                                                                                                               |
| --- | ----------------- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F01 | P0 / L            | **Reliable cross-surface task operations.** A task behaves the same in tabs, bot, widgets, and APIs.     | Fix the parity gaps in section 7; centralize validation and task mapping; persist ordering consistently; test personal/shared create, rename, star, reorder, and delete through each supported adapter.                                                         |
| F02 | P0 / L            | **Explicit channel/chat ownership.** People can trust where shared work belongs.                         | Model tenant/team/channel/chat context explicitly; migrate existing team lists without silently exposing them to a new audience; apply consistent membership resolution; verify standard, private, shared, and external-user scenarios before claiming support. |
| F03 | P0 / M            | **Production-ready identity and onboarding.** Install and sign in without understanding auth strategies. | Select a supported primary host-auth path with intentional fallback; remove fixed MCP user selection in favor of authenticated account binding; align connector metadata; gate diagnostics and label demo mode; verify tab/bot first-use flows.                 |
| F04 | P1 / M            | **Complete, reopen, and undo.** Finishing a task no longer destroys its history.                         | Add status, completion time/actor, completed view, reopen, and short-lived undo; distinguish completion from permanent deletion across all surfaces. Depends on F01.                                                                                            |
| F05 | P1 / M            | **Create task from a Teams message.** Capture commitments without copying text or leaving chat.          | Add a message-context action with an editable preview, destination, and source-message link; save only on confirmation; respect destination membership and prevent duplicate submits. Depends on F01-F03.                                                       |
| F06 | P1 / M            | **Assign owners and due dates.** Shared tasks answer who is doing what and by when.                      | Add assignee, due date/time-zone rules, and optional priority; restrict candidate selection to eligible participants; display these fields in tabs, cards, bot responses, and widgets. Depends on F02-F03.                                                      |
| F07 | P1 / M            | **My Day, search, and useful filters.** Find relevant work without scanning whole lists.                 | Provide a personal dashboard for owned/assigned work with starred, overdue, due-soon, and completed filters; preserve source-list context and membership checks; support paged retrieval. Depends on F04/F06 for status/date filters.                           |
| F08 | P1 / M            | **Accessible, responsive Teams design.** Use the app comfortably on mobile and with a keyboard.          | Share theme tokens; support dark/high-contrast modes, narrow panes, touch and keyboard reorder alternatives, focus restoration, and actionable error/retry states. Do not rely on hover-only controls.                                                          |
| F09 | P2 / L            | **Reminders and Teams activity notifications.** Important work does not disappear in chat.               | Add assignment/due notifications with deep links, opt-in reminders, quiet hours, digest preferences, deduplication, and a durable scheduler; configure required Graph permissions and manifest activities. Depends on F03/F06.                                  |
| F10 | P2 / M            | **Actionable task cards.** Update a task from the conversation where it was shared.                      | Add Complete/Reopen and appropriate assignment actions; authorize every action, handle stale cards, and refresh displayed state; provide a fallback for hosts without HTML-widget support. Depends on F02/F04/F06.                                              |
| F11 | P2 / L            | **Meeting action register.** Leave meetings with agreed follow-up rather than disconnected notes.        | Support a meeting side panel and shared stage, manual capture with owners/dates, and post-meeting recap links. Any AI extraction is preview-and-confirm and uses only explicitly permitted source content. Depends on F02/F04/F06.                              |
| F12 | P2 / M            | **Richer task details.** Keep enough context to execute the work.                                        | Add notes, checklists, labels, and source/file links; make scope and edit permissions clear. Personal share links can be revoked/expired; viewers do not see misleading edit controls. Depends on F02-F04.                                                      |
| F13 | P2 / M            | **Safer conversational task management.** Reduce incorrect changes and ambiguous results.                | Resolve ambiguous titles with a choice; report actual mutation outcomes; confirm destructive/bulk actions; expose completion, assignment, and dates as validated tools; retain explicit user confirmation for extracted suggestions. Depends on F01/F04/F06.    |
| F14 | P2 / L            | **Consistent live collaboration.** Tabs and widgets stay in sync as the app scales.                      | Use cross-instance events and reconnect resync; add revision/conflict handling; process subsequent widget tool results; test concurrent edit/reorder, disconnect, and reconnect scenarios. Depends on F01.                                                      |
| F15 | P3 / L            | **Microsoft To Do / Planner integration.** Avoid another isolated task silo.                             | Start with explicit export/linking to the appropriate destination. Before two-way sync, define source of truth, identity mapping, completion/deletion semantics, conflict rules, and available permissions/licensing. Depends on F03/F04/F06.                   |
| F16 | P3 / M            | **Templates and recurring work.** Make repeated team routines easy to maintain.                          | Support reusable checklists and recurrence rules with explicit time zones and completion behavior; ensure a recurrence cannot generate duplicates. Depends on F04/F06/F12.                                                                                      |
| F17 | P3 / M            | **Workflow automation and data portability.** Connect task changes to existing processes.                | Offer scoped webhooks or a Power Automate connector plus CSV/JSON export; document event delivery, retries, deduplication, and permission requirements. Depends on F02-F04/F14.                                                                                 |

### Suggested release sequence

1. **Trust the core:** F01-F03, plus the error and accessibility portions of F08.
   Exit when personal and shared workflows have cross-surface integration coverage
   and channel support has an explicit, verified boundary.
2. **Capture and follow through:** F04-F08. Users can turn a message into an
   assigned, dated task and find it later without losing completed work.
3. **Collaborate in place:** F09-F14. Add notifications, actionable cards, meeting
   workflows, richer context, and reliable synchronization.
4. **Connect and automate:** Evaluate F15-F17 against real usage before investing
   in broad synchronization or advanced workflows.

### Design guardrails and success signals

Use the common task service and ownership model for every new surface; avoid
separate Teams-only task records. Prefer host capability checks and graceful
fallbacks over assuming every Teams client supports the same experience.
Request only permissions needed by the chosen feature. Keep notifications
configurable, and keep AI-generated tasks as suggestions until accepted.

Measure sign-in/install success, message-to-task conversion, time to capture a
task, assigned-task completion, weekly active shared lists, notification
opt-outs, mutation failures, and synchronization latency. Establish baselines
before setting targets; none are currently documented as product SLAs.

## 10. Reference map

For implementation detail, start with these files rather than older integration
summaries, which may describe superseded approaches:

- **Navigation and task UX:** [`src/App.js`](src/App.js),
  [`Tasks.js`](src/components/Tasks.js), [`TaskPane.js`](src/components/TaskPane.js),
  [`Config.js`](src/components/Config.js).
- **Authentication and backend selection:** [`auth.service.js`](src/services/auth.service.js),
  [`tasks.service.js`](src/services/tasks.service.js).
- **Ownership and persistence:** [`task-model.js`](server/task-model.js),
  [`task-service.js`](server/task-service.js),
  [`conversation-context.js`](server/conversation-context.js).
- **API and live updates:** [`app.js`](server/app.js),
  [`rest.js`](server/routes/rest.js), [`schema.graphql`](server/routes/schema.graphql),
  [`task-events.js`](server/task-events.js).
- **Teams and AI:** [`bot-service.js`](server/bot-service.js),
  [`task-search.js`](server/task-search.js), [`task-links.js`](server/task-links.js),
  [`manifest/`](manifest/).
- **MCP and widgets:** [`mcp-server.js`](server/mcp-server.js),
  [`task-widget.js`](server/task-widget.js), [`mcp-widget/src/main.js`](mcp-widget/src/main.js).

Platform references for the proposed Teams work:
[message action commands](https://learn.microsoft.com/en-us/microsoftteams/platform/messaging-extensions/how-to/action-commands/define-action-command),
[activity-feed notifications](https://learn.microsoft.com/en-us/graph/teams-send-activityfeednotifications),
[meeting-stage apps](https://learn.microsoft.com/en-us/microsoftteams/platform/apps-in-teams-meetings/build-apps-for-teams-meeting-stage),
and [shared/private-channel readiness](https://learn.microsoft.com/en-us/microsoftteams/platform/build-apps-for-shared-private-channels).
