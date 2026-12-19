# Local task bridge (first integration stage)

This branch adds a loopback-only HTTP ingress to BloxBot. It is not enabled until
`BLOXBOT_BRIDGE_TOKEN` is set in the environment before launching BloxBot.

Generate a secret locally (PowerShell):
```powershell
$bytes = New-Object byte[] 32
[Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
$env:BLOXBOT_BRIDGE_TOKEN = [Convert]::ToBase64String($bytes)
```

The listener binds only to `127.0.0.1:43127`. It never exposes the OpenCode
port or its Basic-auth credentials. The token must be at least 32 characters.
Do not forward this port or expose it to your LAN/Internet.

Endpoints:
- `GET /health` with `Authorization: Bearer <token>`
- `POST /tasks` with the same header and JSON:
  `{"id":"task_1","instruction":"...","studioId":"...","placeId":"123"}`

The ingress validates size and fields and accepts only one task at a time.
HTTP 202 means queued for renderer delivery, not that the task completed.
The renderer-side handoff and completion/report protocol must be added and tested
before this bridge can be used end-to-end.
