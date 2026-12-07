# device/AGENTS.md

Bring-up sketches only. Production firmware for ThingsVU Node lives in `bkrajendra/thingsvu-node`.

- Never commit `include/secrets.h`. Copy `include/secrets.example.h` and fill it locally.
- Device behaviour must follow `docs/04-contracts/device-protocols/`. Do not invent topics, fields or endpoints here.
- This folder will be replaced by a device simulator for CI (telemetry-ingestion feature).
