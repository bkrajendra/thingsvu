# Feature: Web console (React)

Status: Draft, awaiting UI design spec (spec v2.2 §26 item 13) · Phase: 0 scaffold, then 1+ · Source: spec v2.2 §15 · Last reviewed: 2026-12-07

Stack and rules are fixed by [ADR-008](../../06-decisions/ADR-008-web-console-react.md). Visual design, tokens and the component inventory will live in a separate UI design spec; when it exists, link it here and write `design.md`.

## Application shell (proposal for review)

```text
+---------------------------------------------------------------------------+
| [Tenant logo] Tenant name v | Site switcher v | Search (Ctrl+K) | Alerts(3) | User v |
+-------------+-------------------------------------------------------------+
| Overview    |  Breadcrumb: Sites / Pune Plant / Boiler room               |
| Sites       |  Page title                         [Primary action]        |
| Devices     |  ---------------------------------------------------------  |
| Dashboards  |  Content                                                    |
| Alerts      |                                                             |
| Rules       |                                                             |
| Commands    |                                                             |
| Firmware    |                                                             |
| Integrations|                                                             |
| Settings    |                                                             |
| ----------- |                                                             |
| Platform*   |  * platform-admin only                                      |
+-------------+-------------------------------------------------------------+
```

- Left navigation collapses to icons on tablets and to a drawer on phones.
- Tenant switcher shows only with more than one active membership; switching changes host, not a client flag.
- Site switcher scopes lists, dashboards and alerts to assigned sites.
- Command palette (Ctrl+K) searches devices, sites, dashboards and recent commands.
- Connection banner shows real-time status: Live, Reconnecting, Paused.

## Screen inventory

| Area | Screen | Key content | Roles |
|---|---|---|---|
| Auth | Tenant login | Branding and login methods from bootstrap, SSO button | Public |
| Auth | Tenant picker | After login when user has several memberships | Any user |
| Overview | Home | Fleet health tiles, open alerts by severity, recent commands, firmware compliance, ingest rate sparkline | Viewer+ |
| Sites | Site list / map | Site, building, zone tree + map; counts and health | Viewer+ |
| Sites | Site detail | Zones, gateways, devices, site dashboard, site users | Viewer+, Site Admin edits |
| Devices | Device list | Server-paginated table: name, model, site, lifecycle, connectivity, firmware, last telemetry, credential tier; saved filters; bulk actions | Viewer+ |
| Devices | Detail: Overview | Health, last values with units, lifecycle, identity, location | Viewer+ |
| Devices | Detail: Telemetry | Metric picker, time range, aggregation (raw, 1 min, 1 h, 1 d), chart + table, CSV export | Viewer+ |
| Devices | Detail: State | Desired vs reported with versions and timestamps; edit desired | Operator+ |
| Devices | Detail: Commands | Issue from capability schema; lifecycle history | Operator+ |
| Devices | Detail: Events | Boot, sleep, alarms, connectivity transitions | Viewer+ |
| Devices | Detail: Credentials | Tier, validity, rotation history, rotate/revoke, quarantine | Tenant Admin |
| Devices | Detail: Firmware | Version, update history, campaign membership | Viewer+ |
| Devices | Claim device | QR or claim code, choose site, progress until first ACKed telemetry | Site Admin+ |
| Devices | Device models | Capabilities, metric catalogue, command schemas, reporting interval | Tenant Admin |
| Dashboards | List / viewer | Widget grid, live updates coalesced to 1 to 2 Hz | Viewer+ |
| Dashboards | Editor | Drag-and-drop grid, widget library, per-widget data source | Tenant Admin, Site Admin |
| Alerts | Inbox | Active, acknowledged, resolved; acknowledge with note | Operator+ |
| Rules | List / editor | Threshold, range, duration, hysteresis; scope; severity; test against history | Tenant Admin, Site Admin |
| Commands | Command log | Tenant-wide history with filters and correlation ids | Operator+ |
| Firmware | Releases | Artifacts, signature status, compatibility, approval | Tenant Admin |
| Firmware | Campaigns | Target, canary %, waves, failure threshold, progress, pause/abort | Tenant Admin |
| Integrations | Webhooks | Endpoints, secret rotation, delivery log with replay | Integrator, Tenant Admin |
| Integrations | API credentials | Create, scope, rotate, revoke | Tenant Admin |
| Settings | Users and roles | Invite, role, site scope, suspend, history | Tenant Admin |
| Settings | Tenant | Branding, domains, login/SSO, retention, notification channels | Tenant Owner |
| Settings | Usage and quotas | Devices, messages/day, storage, API calls vs plan | Tenant Owner |
| Settings | Audit log | Filterable, exportable, read-only | Tenant Admin |
| Platform | Tenants | Create, suspend, plan, domains, health | Platform admin |
| Platform | Support access | Time-bound, reason-coded access | Platform support |
| Platform | Operations | Grafana links, broker and pipeline health | Platform admin |

## UX states every data screen handles
Loading skeleton, empty state with next action, partial data, permission denied (names the role needed), real-time offline/reconnecting, stale-data timestamp ("as of 13:42 IST").

## Acceptance criteria (scaffold, Phase 0)
- [ ] AC1: `apps/web` builds with Vite; shadcn/ui generated with Base UI primitives into `packages/ui`.
- [ ] AC2: Login via BFF; no token in `localStorage`, `sessionStorage` or JS-readable cookies.
- [ ] AC3: Bootstrap branding applied from `/api/v1/public/tenant-bootstrap`.
- [ ] AC4: Tenant picker lists memberships and switches host.
- [ ] AC5: axe reports no serious or critical violations on shell, login and picker.

## Build order
1. Shell, login, bootstrap, tenant picker.
2. Device list, detail (Overview, Telemetry), claim flow.
3. Home overview, alerts inbox.
4. State and commands tabs.
5. Dashboards viewer, then editor.
6. Firmware and campaigns, rules, integrations, settings, platform admin.
