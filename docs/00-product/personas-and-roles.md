# Personas and roles

Status: Accepted · Source: spec v2.2 §7.4 · Last reviewed: 2026-12-07

## Personas

| Persona | Who | Main jobs |
|---|---|---|
| Platform admin | ThingsVU staff | Create and suspend tenants, manage plans and domains, watch platform health |
| Platform support | ThingsVU staff | Investigate tenant issues through time-bound, approved, audited access |
| Tenant owner | Customer's account owner | Billing/plan, SSO, users, integrations, retention |
| Tenant admin | Customer IT or OT lead | Configure sites, devices, rules, users within delegated rights |
| Site admin | Plant or building manager | Manage devices, gateways and automation for assigned sites |
| Operator | Shift engineer, facility staff | Watch dashboards, acknowledge alarms, issue permitted commands |
| Viewer | Management, auditors | Read-only dashboards, history, reports |
| Integrator | Customer's system or partner | API and webhook access to explicitly granted resources |
| Field installer | Technician (often an Operator or Site admin) | Claim devices on site, verify first telemetry |
| Device | ThingsVU Node or third-party device | Authenticate, send telemetry, receive commands and firmware |

## Roles and permissions

Roles are tenant-scoped and can be narrowed to a site, zone, gateway or device. A role name alone never grants access; the server checks role + scope + resource ownership on every request.

| Role | Permissions |
|---|---|
| Tenant Owner | Everything in the tenant, including plan, SSO, integrations, deletion requests |
| Tenant Admin | Tenant configuration, sites, devices, rules, alerts, users within delegated rights |
| Site Admin | Sites, zones, gateways, devices and automation inside assigned sites |
| Operator | Read operational data, acknowledge alarms, issue commands allowed for their scope |
| Viewer | Read-only |
| Integrator | Only the API resources and operations granted to its credential |
| Platform Support | No standing access; time-bound, approved, reason-coded, audited |
| Platform Admin | Platform-level administration through a separate privileged path |

Permission matrix detail lives in [user-and-access-management](../03-domain/user-and-access-management.md).
