# Architecture

## Processes

The Windows app has three parts:

- **Main process** (`desktop/src/main`) owns the key, the paired devices and every privileged action. It calls Win32 and COM through `koffi`, runs terminals with ConPTY through `node-pty`, and reads and writes files. Track information and laptop brightness come from a small PowerShell helper that starts on demand and stops after a minute of silence.
- **Engine** (`desktop/src/engine`) is a hidden, sandboxed Chromium window. It holds the WebRTC sessions, because Chromium brings screen capture, video encoding and congestion control with it. It reaches the main process only through the functions in its preload script.
- **Panel** (`desktop/src/panel`) is the visible window for pairing, design and settings. Closing it leaves the app in the system tray.

The phone app is a web interface inside a thin native shell, Swift on iOS and Kotlin on Android. The shell serves the bundled files from inside the app, tells the interface which side the camera cutout is on, and offers a short list of native functions: camera, keychain, haptics, device unlock, clipboard and saving files.

## Finding each other

The phone builds one WebRTC offer and sends it along several paths at the same time:

| Path | Works when |
| --- | --- |
| `ws://<address>:47800/signal` for each known address and `<name>.local` | Same Wi‑Fi, phone hotspot, or a private network such as Tailscale |
| Three public MQTT brokers over TLS | Both sides have internet |

Each copy is sealed separately, but all carry the same session ID. The PC answers every copy with the same answer, so the first path to respond wins and the others are harmless. The PC sends its current addresses with each answer, and the phone stores them for next time.

After that, WebRTC picks the best direct route by itself. Two networks that both use symmetric NAT cannot reach each other directly. For those, add a TURN server in the panel or put both devices on a private network.

## Handshake

`Noise_IK_25519_ChaChaPoly_SHA256` with the prologue `lovye/1`. The phone knows the PC's public key from the QR code, so it can authenticate itself in the first message:

```
phone -> PC   e, es, s, ss   { sid, sdp, device, pair? }
PC -> phone   e, ee, se      { sdp, name, hosts, port, ice } or { reason }
```

A repeated offer returns the stored answer for a minute. After that it opens a connection that nobody can complete, which closes after 30 seconds.

## Channels

| Channel | Delivery | Carries |
| --- | --- | --- |
| `control` | Ordered, reliable | Clicks, keys, requests, terminal output, events |
| `pointer` | Unordered, no retries | Cursor positions, 5 bytes each |
| one per transfer | Ordered, reliable | File contents in 64 KB pieces with back-pressure |
| video, audio | SRTP | The live screen |

Cursor movement is combined once per display frame on the phone. Terminal output is combined for 6 ms on the PC. Uploads are written to a temporary name, renamed when complete, and never replace an existing file.

If the connection drops, the PC releases every held key and button. Terminals keep running, and the phone gets the recent output again when it returns.

## The board

`ui` holds the themes, the widgets and the board. The phone and the designer in the Windows app both import it, so the preview is the real thing.

A design is one JSON object: the look and a list of pages. Each page is a grid of 8 by 4 cells, and each widget stores its place and size. `shared/src/design.ts` checks every design before it is saved: sizes, overlaps, key types and link addresses. The PC keeps the design and sends it to every connected phone as an event. The phone keeps a copy, so it opens in the right colors before it is connected.

Widgets ask for data through a small feed. Each kind of data has one timer that runs only while a visible widget needs it. The PC samples load once a second and keeps the last minute, so a chart has history as soon as it opens. Sampling stops when nobody asks for 20 seconds.

## Glass without the cost

The wallpaper is already a soft gradient, so the glass panels need no live blur. They are translucent layers with bright edges, which keeps animation cheap on the phone.

## League of Legends

The PC finds the League client's local port and token, then polls it on `127.0.0.1` while a phone is watching or Telegram is paired. Accept and decline are always a person's choice; there is no automatic accept.
