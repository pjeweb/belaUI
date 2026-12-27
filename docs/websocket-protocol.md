# WebSocket protocol

This document describes the JSON protocol between the belaUI server and its
clients (the browser UI and, with restrictions, the remote relay connection).

The TypeScript types in the server modules are the source of truth. This
document mirrors the current implementation; runtime schema validation is not
implemented yet (see issue #28).

## Transport and framing

- The WebSocket server shares the HTTP server port and accepts a connection on
  any path. The UI connects to `ws://<host>` using the page's host by default;
  `VITE_WEBSOCKET_HOST` overrides the target in development builds.
- Every frame is a JSON text object. The top-level key names the message type:

  ```json
  { "netif": { "name": "eth0", "ip": "192.168.1.20", "enabled": true } }
  ```

- A frame can carry more than one top-level key, and the server processes each
  key in turn. Send one message type per frame.
- Server replies and broadcasts use the same envelope: `{"<type>": <payload>}`.
  A message can include an `"id"` field for the remote relay connection. Local
  browser messages have no `id`.
- Message handlers are synchronous dispatches; the server does not send a
  generic acknowledgement for every client message. Results arrive as specific
  messages (`auth`, `wifi`, `log`, `netif`), as `status` updates, or as
  `notification` messages.

## Connection and authentication

1. On connect, the server sends `{"status":{"set_password":true}}` if no
   password hash is configured. It also sends any persistent notifications that
   are allowed for unauthenticated clients.
2. A new client authenticates with `auth` (password or previously issued token).
   See [Authentication](#authentication) below.
3. After successful authentication the server sends:
   - `{"auth":{"success":true,"auth_token":"..."}}` (the token is present after
     password login)
   - the initial state snapshot: `config`, `pipelines`, `relays` (only if a
     relay cache exists), `status`, `netif`, `sensors`, `revisions`, `acodecs`
     and a `notification` frame with persistent notifications.

Only three things are accepted before authentication:

- `auth`
- `config.password` when it sets the initial password on a local connection
- nothing else. All other messages are ignored until the socket is
  authenticated.

After authentication, the `keepalive` message keeps the socket in the active
broadcast set. The server considers a socket inactive after 15 seconds without a
message (`ACTIVE_TO`) and stops sending periodic updates to it until it sends
activity again.

## Client-to-server messages

| Type | Payload | Requires auth | Purpose |
| --- | --- | --- | --- |
| `auth` | password or token object | no | Log in |
| `keepalive` | `null` | yes | Mark the socket active |
| `config` | password, autostart or remote key | see below | Change saved settings |
| `start` | stream configuration | yes | Start streaming |
| `stop` | any value (UI sends `0`) | yes | Stop streaming or cancel a pending start |
| `bitrate` | `{ "max_br": number }` | yes | Change bitrate while streaming |
| `command` | command string | yes | Logs, power, update, SSH |
| `netif` | `{ "name", "ip", "enabled" }` | yes | Enable or disable a network interface |
| `wifi` | connect, disconnect, scan, new, forget, hotspot | yes | Wi-Fi actions |
| `modems` | config or scan | yes | Modem settings and network scan |
| `logout` | any value | yes | Revoke the socket's token and log out |

### `auth`

```json
{ "auth": { "password": "secret", "persistent_token": true } }
{ "auth": { "token": "<token>" } }
```

- If `password` is a string, the server verifies it against the stored bcrypt
  hash. On success it issues a new token. `persistent_token: true` stores the
  token in `auth_tokens.json` across restarts; any other value creates a token
  that lives only in memory.
- If `token` is a string, the server checks it against the temporary and
  persistent token stores.
- Successful reply: `{"auth":{"success":true}}` for token logins, or
  `{"auth":{"success":true,"auth_token":"..."}}` for password logins.
- A wrong password produces a notification named `auth`, type `error`, message
  `Invalid password`, not an `auth` failure reply. An invalid token or malformed
  auth payload receives `{"auth":{"success":false}}`.

### `config`

```json
{ "config": { "password": "new password" } }
{ "config": { "autostart": true } }
{ "config": { "remote_key": "device key" } }
```

- `password`: sets a new password (minimum 8 characters) and clears the plain
  password from the config. This is allowed when the socket is already
  authenticated, or for the initial setup when no password exists yet and the
  connection is local. It does not require the current password. A short
  password produces the error notification `belaui_pass_length`.
- `autostart` and `remote_key`: require authentication. They update
  `config.json` and the server broadcasts the updated `config`. `remote_key`
  also reconnects the remote relay and clears cached relay accounts.

### `start`

`start` carries the same fields as the UI's saved streaming configuration:

```json
{
  "start": {
    "pipeline": "camera",
    "asrc": "USB audio",
    "acodec": "opus",
    "delay": 0,
    "max_br": 5000,
    "srt_latency": 2000,
    "bitrate_overlay": false,
    "relay_server": "relay-id",
    "relay_account": "account-id"
  }
}
```

Or for a manual SRTLA target:

```json
{
  "start": {
    "pipeline": "camera",
    "asrc": "USB audio",
    "acodec": "opus",
    "delay": 0,
    "max_br": 5000,
    "srt_latency": 2000,
    "bitrate_overlay": false,
    "srtla_addr": "relay.example.com",
    "srtla_port": 5000,
    "srt_streamid": "live/stream-key"
  }
}
```

Validation uses `validateStreamConfig()` in
`server/modules/streaming/config-validation.ts`:

- `delay`: integer -2000 to 2000 ms (numeric string accepted)
- `srt_latency`: integer 100 to 10000 ms
- `max_br`: integer 300 to 12000 Kbps
- `pipeline`: required, must be a known pipeline ID
- `asrc` / `acodec`: required only when the selected pipeline uses them, and
  must be known values (`asrc` may also repeat the saved audio source)
- `relay_server` / `relay_account`: optional IDs from the cached relays. With
  `relay_server`, the target address and port come from that server; otherwise
  `srtla_addr` and `srtla_port` (1 to 65535) are required. With both
  `relay_server` and `relay_account`, the stream ID comes from the account;
  otherwise `srt_streamid` is required
- `bitrate_overlay`: converted to boolean

If validation or startup fails, the server sends a notification named
`start_error` with type `error`. While streaming or updating, a `start` request
is ignored and the server replies with a fresh `status`.

### `stop`

Any value is accepted; the UI sends `{"stop":0}`. Stop cancels pending DNS or
audio preparation, stops supervised processes, and produces a `status` update
with `is_streaming: false`.

### `bitrate`

```json
{ "bitrate": { "max_br": 4000 } }
```

Only applied while streaming. `max_br` must be an integer from 300 to 12000.
The value is saved to the config, written to the encoder bitrate file, and
broadcast to other clients as `{"bitrate":{"max_br":4000}}`. Other clients
receive no acknowledgement, and the sender is excluded from the broadcast.

### `command`

```json
{ "command": "get_log" }
```

Supported commands:

- `get_log`: downloads the belaUI journal (`journalctl -b -u belaUI`) as a
  `log` message
- `get_syslog`: downloads the current boot journal (`journalctl -b`)
- `update`: starts a software update
- `poweroff`, `reboot`: run the system command
- `start_ssh`, `stop_ssh`: start or stop the SSH service; starting without a
  saved SSH password first generates one
- `reset_ssh_pass`: generates a new SSH password and broadcasts the config

`get_log` and `get_syslog` work while streaming. The remaining commands are
ignored while streaming or while a software update is running; the server sends
`status` in that case.

### `netif`

```json
{ "netif": { "name": "eth0", "ip": "192.168.1.20", "enabled": false } }
```

The server only applies the change if the name exists and its current IPv4
address matches `ip` (a stale UI value is ignored). The change triggers the
network interface listeners used for routing and streaming handover. Enabling
an interface that has an error flag, or disabling the last
enabled interface, fails with a notification (`netif_enable_error`,
`netif_disable_all`). The server always answers with the full current `netif`
snapshot.

### `wifi`

One of the following payloads:

```json
{ "wifi": { "connect": "<connection-uuid>" } }
{ "wifi": { "disconnect": "<connection-uuid>" } }
{ "wifi": { "scan": 0 } }
{ "wifi": { "new": { "device": 0, "ssid": "My WiFi", "password": "secret" } } }
{ "wifi": { "forget": "<connection-uuid>" } }
{ "wifi": { "hotspot": { "start": { "device": 0 } } } }
{ "wifi": { "hotspot": { "stop": { "device": 0 } } } }
{ "wifi": { "hotspot": { "config": { "device": 0, "name": "hotspot", "channel": "auto", "password": "secret123" } } } }
```

- `scan` triggers a rescan of all WiFi devices; the payload value is ignored.
- `new.password` is optional for open networks.
- Hotspot `config` requires `name` (1 to 32 characters), `password` (8 to 64
  characters) and a known `channel` (`auto`, `auto_24`, `auto_50`, or a channel
  reported in `available_channels`).
- Results are sent as `wifi` messages (see below) and as `status` updates with
  a fresh `wifi` snapshot.

### `modems`

```json
{
  "modems": {
    "config": {
      "device": 0,
      "roaming": false,
      "autoconfig": true,
      "apn": "internet",
      "username": "",
      "password": "",
      "network": "",
      "network_type": "4g"
    }
  }
}
{ "modems": { "scan": { "device": "0" } } }
```

`config` requires all fields with the listed types; `network_type` must be one
of the modem's supported types, and `network` must be empty, the saved network,
or a network from the latest scan. After applying the settings the server
broadcasts the `status` update for the modem. `scan` starts a network scan for
the given modem ID; results arrive through `status`.

### `logout`

Revokes the socket's token (temporary or persistent) and clears the socket's
authenticated state. No reply is sent.

## Server-to-client messages

| Type | Purpose |
| --- | --- |
| `auth` | Login result |
| `config` | Full saved configuration |
| `status` | Streaming, update, SSH, Wi-Fi, modem, audio-source and password state |
| `netif` | Full network interface snapshot |
| `sensors` | Temperature/voltage and ingest statistics |
| `revisions` | Software revision strings |
| `acodecs` | Audio codec choices |
| `pipelines` | Pipeline list |
| `relays` | Relay servers and accounts |
| `wifi` | Wi-Fi action results |
| `bitrate` | Bitrate change from another client |
| `notification` | Show or remove notifications |
| `log` | Log download response |

### `config`

The full saved configuration object (`server/modules/config.ts`). Fields can
include `autostart`, `max_br`, `delay`, `srt_latency`, `srtla_addr`,
`srtla_port`, `srt_streamid`, `remote_key`, `bitrate_overlay`, `ssh_pass`,
`asrc`, `acodec`, `relay_server`, `relay_account` and `pipeline`. The object is
sent to authenticated clients only and includes secrets such as `ssh_pass` and
`remote_key`.

### `status`

`status` can be a full initial snapshot or a partial update. Only the keys
present in the message have changed:

| Field | Shape |
| --- | --- |
| `is_streaming` | boolean |
| `available_updates` | `false` when apt updates are disabled, `null` while unknown, or `{ "package_count": number, "download_size"?: string }` |
| `updating` | `null` or `{ "total": number, "downloading": number, "unpacking": number, "setting_up": number, "result"?: string \| 0 }` |
| `ssh` | `{ "user": string, "active"?: boolean, "user_pass"?: boolean }` |
| `wifi` | map of WiFi interface IDs to interface state (see below) |
| `modems` | map of modem IDs to modem state (see below) |
| `asrcs` | array of audio source names |
| `set_password` | `true` when no password is set |
| `remote` | `true` when the remote relay is connected, or `{ "error": "key" \| "network" }` |

`wifi` interface entries contain `ifname`, `conn` (active connection UUID or
`null`), `hw` (adapter name), `saved` (SSID to connection UUID map), and:

- in client mode: `available` (array of `{ active, ssid, signal, security, freq }`)
  and `supports_hotspot` when the adapter supports hotspot mode
- in hotspot mode: `hotspot` with `name`, `password`, `channel`,
  `available_channels` (`{ id: { name } }`) and optional `warnings`

`modems` entries always contain `status` (`connection`, `network`?,
`network_type`, `signal`, `roaming`). Full updates also contain `ifname`,
`name`, `network_type: { supported, active }`, `config` (or `no_sim: true`) and
`available_networks`.

### `netif`

Map of interface name to:

```json
{ "ip": "192.168.1.20", "tp": 123456, "enabled": true, "error": "duplicate IPv4 addr" }
```

`ip` is the IPv4 address, `tp` is the transmit byte count delta since the
previous one-second poll (the UI converts it to Kbps), and `error` is present
only when the interface is disabled due to a conflict (`WiFi hotspot` or
`duplicate IPv4 addr`). Interfaces are broadcast once per second to active
clients.

### `sensors`, `revisions`, `acodecs`, `pipelines`

- `sensors`: map of display label to formatted value, e.g. `SoC` temperature
  and voltage entries plus `SRT ingest` and `RTMP ingest - <name>` statistics.
- `revisions`: map of component name (`belaUI`, `belacoder`, `srtla`, `bun`,
  optional `BELABOX image`) to version string.
- `acodecs`: map of audio codec ID to display name (`opus`, `aac`).
- `pipelines`: map of pipeline ID to `{ "name": string, "asrc"?: unknown, "acodec"?: unknown }`.

### `relays`

```json
{
  "relays": {
    "servers": { "relay-id": { "name": "🟢 My relay (42 ms)", "default": true } },
    "accounts": { "account-id": { "name": "Account", "disabled": true } }
  }
}
```

Server names include RTT indicators when known. Accounts marked `disabled` are
shown with a `[disabled]` suffix.

### `wifi`

Wi-Fi action results are action-specific:

```json
{ "wifi": { "connect": true, "device": 0 } }
{ "wifi": { "new": { "success": true, "device": 0 } } }
{ "wifi": { "new": { "error": "auth", "device": 0 } } }
{ "wifi": { "hotspot": { "config": { "device": 0, "success": true } } } }
{ "wifi": { "hotspot": { "config": { "device": 0, "error": "saving" } } } }
```

- `connect`: `true` or `false` for the connection attempt
- `new`: `error` is `auth` (wrong credentials) or `generic`
- `hotspot.config`: `error` is one of `name`, `password`, `channel`, `saving`
  or `activating`; `success: true` confirms the settings were saved and the
  hotspot reactivated

### `notification`

```json
{
  "notification": {
    "show": [
      {
        "name": "start_error",
        "type": "error",
        "msg": "Failed to start streaming",
        "duration": 10,
        "is_dismissable": true,
        "is_persistent": false
      }
    ],
    "remove": ["belabox_update"]
  }
}
```

- `type` is `success`, `warning` or `error`.
- `duration` is seconds until the notification hides, or `0` for no expiry.
- Persistent notifications are replayed to clients on connect and after
  authentication.

### `log`

```json
{ "log": { "name": "belabox_log.txt", "contents": "..." } }
```

`name` is `belabox_system_log.txt` for `get_syslog` and `belabox_log.txt` for
`get_log`.

### `bitrate`

```json
{ "bitrate": { "max_br": 4000 } }
```

Sent to other authenticated clients when one client changes the bitrate while
streaming.

## Remote relay connection

When `config.remote_key` is set, the server connects to the configured remote
endpoint (default `wss://remote.belabox.net/ws/remote`) and authenticates with:

```json
{
  "remote": {
    "auth/encoder": { "key": "<remote_key>", "version": 16 }
  }
}
```

The remote endpoint answers with `{"remote":{"auth/encoder":true}}` (or
`false`) and can push relay account updates with
`{"remote":{"relays":RelayCache}}`. After authentication the same message
types listed above are used on the remote connection. Inbound remote messages
carry an `id` string; belaUI stores it as the sender ID and echoes it in
replies sent back to that connection.

See `server/modules/remote/remote.ts` and
`server/modules/remote/relay-validation.ts` for the exact remote message
types.

## Related source files

- `server/modules/ui/websocket-server.ts` - dispatch, envelope and broadcasts
- `server/modules/ui/auth.ts` - authentication and tokens
- `server/modules/ui/status.ts` - initial snapshot
- `server/modules/ui/notifications.ts` - notification format
- `server/modules/streaming/config-validation.ts` - `start` validation
