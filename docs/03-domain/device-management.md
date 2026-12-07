# Device management

Status: Accepted · Source: spec v2.2 §11.1, §11.2, §11.4, §6.4 · Last reviewed: 2026-12-07

## Device record

`tenant_id`, `id` (immutable), `site_id`, `zone_id`, `gateway_id` (if child), `device_model_id`, `hardware_revision`, `serial_number`, `firmware_version`, `capabilities`, `lifecycle_state`, `ownership_epoch`, `expected_report_interval_s`, `last_connected_at`, `last_seen_at`, `last_telemetry_at`, `last_healthy_at`, `claimed_at`, `retired_at`, actor references, `version`.

Never stored: private keys, plaintext secrets.

## Lifecycle

```mermaid
stateDiagram-v2
    [*] --> manufactured
    manufactured --> pending_claim
    pending_claim --> claimed
    claimed --> provisioning
    provisioning --> active
    active --> suspended
    suspended --> active
    active --> quarantined
    quarantined --> provisioning : recovery
    active --> transfer_pending
    transfer_pending --> quarantined
    quarantined --> pending_claim : after transfer release
    active --> retired
    quarantined --> retired
    retired --> [*]
```

| Transition | Who | Effects |
|---|---|---|
| `pending_claim → claimed` | User with claim permission + valid claim code | Binds tenant and site |
| `provisioning → active` | System after first successful authenticated connection with operational credential | Broker client enabled |
| `active → suspended` | Tenant/Site Admin | Broker client disabled, commands blocked, data kept |
| `active → quarantined` | Tenant Admin, platform operator, or automatic on credential compromise | Session disconnected, credentials revoked, commands cancelled |
| `active → transfer_pending` | Old tenant admin (or platform recovery with reason) | Blocks commands and OTA |
| `* → retired` | Tenant Admin | All credentials revoked; history retained per policy |

Every transition is idempotent, writes an audit event and publishes `iot.lifecycle.v1`.

## Connectivity states

`connected`, `recently_seen`, `telemetry_stale`, `healthy` are separate signals. For sleepy devices `telemetry_stale` = no telemetry for N × `expected_report_interval_s`; MQTT disconnect alone does not mark them offline. LWT is used only for always-connected devices.

## Gateways and children

A gateway and its children are distinct devices. `gateway_children (tenant_id, gateway_id, child_device_id, status)` authorises the gateway to publish for a child. The child's tenant comes from the registry. Removing the relation stops acceptance immediately.

## Transfer between tenants

1. Mark `transfer_pending`; block commands and OTA.
2. Old tenant releases (or platform recovery with documented reason and evidence).
3. Cancel/expire pending commands; revoke old integrations that can act on the device.
4. Move to `quarantined`; disconnect session.
5. Revoke operational credential; clear old tenant configuration on the device where firmware supports it.
6. New tenant claims with physical proof (claim code from label after factory reset, or approved process).
7. Issue new credential, bind new tenant/site, increment `ownership_epoch`.
8. Reinitialise desired state; never replay old commands or retained configuration.
9. Audit event links old and new binding.

Historical telemetry stays with the tenant that owned the device when it was produced. Transfer of history is an explicit export/import with approval.

## Other workflows

Lost-device quarantine, replacement hardware with lineage (`replaces_device_id`), tenant-internal site moves (no epoch change). All idempotent and audited.
