# Local task bridge setup

This feature branch adds an authenticated HTTP ingress to BloxBot. It is disabled until
`BLOXBOT_BRIDGE_TOKEN` is set in the environment **before launching BloxBot**.

Generate a random secret in PowerShell:
```powershell
$bytes = New-Object byte[] 32
[Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
$env:BLOXBOT_BRIDGE_TOKEN = [Convert]::ToBase64String($bytes)
```

Set the exact same value as `BRIDGE_TOKEN` in the local agent's private `.env` file.
Do not paste the secret into GitHub, source files, task JSON or reports.

The listener binds only to `127.0.0.1:43127`. It never exposes the OpenCode port or its
Basic-auth credentials. Do not forward this port or expose it to your LAN/Internet.

## Endpoints

- `GET /health` with `Authorization: Bearer <token>`
- `POST /tasks` with the same header and JSON:
  `{"id":"task_1","instruction":"...","studioId":"...","placeId":"123"}`
- `GET /tasks/<id>` returns `accepted`, `completed` or `failed`. A terminal result is
  returned once, then cleared so the next task can be accepted.

The renderer accepts a task only when the active chat has the exact selected Studio ID and
Place ID. It sends the instruction through BloxBot's existing active-session message path.
The worker considers the task complete when that session returns to idle.

## Not ready for normal use yet

This code has not been typechecked, packaged or tested on Windows. Do not install it over
your current BloxBot installation. First wait for the pull request's Windows CI check and
then perform a local test with a harmless instruction.
