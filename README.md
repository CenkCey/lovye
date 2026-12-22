<p align="center"><img src="desktop/assets/icon.png" width="104" alt=""></p>
<h1 align="center">Lövye</h1>
<p align="center">Turns an iPhone into a handheld control stick for a Windows PC.<br>On the same Wi‑Fi or over mobile data, with no account and no server of your own.</p>
<p align="center">
  <a href="https://github.com/CenkCey/lovye/actions/workflows/build.yml"><img src="https://github.com/CenkCey/lovye/actions/workflows/build.yml/badge.svg" alt="Build status"></a>
  <a href="https://github.com/CenkCey/lovye/releases/latest"><img src="https://img.shields.io/github/v/release/CenkCey/lovye?label=Windows%20installer&color=2f6a63" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-2f6a63" alt="MIT license"></a>
</p>

![The key deck with the dial](docs/images/hero.png)

*Lövye* is the Turkish word for an aircraft's control column. The app is locked to landscape and held with two hands. Your right thumb rests on **a dial**: the outer ring picks what you control, the wheel does the obvious thing for it, and the hub in the middle confirms.

| Mode | Wheel | Hub | What you get |
| --- | --- | --- | --- |
| **Tuşlar** (keys) | Pick a key | Press it | Pages of your own keys: apps, folders, links, shortcuts, commands and built-in actions |
| **Yüzey** (surface) | Scroll | Click and hold | Trackpad with tap, drag, pinch, scroll and desktop gestures |
| **Klavye** (keyboard) | Move the caret | Enter | The iOS keyboard, shortcuts, F keys, clipboard history and handwritten signatures |
| **Terminal** | Command history | Enter | Real PowerShell, Command Prompt and WSL sessions that survive a dropped connection |
| **Ekran** (screen) | Scroll | Click | Live view of a display or a single window, with sound, zoom and screenshots |
| **Pencere** (windows) | Pick a window | Bring to front | Open windows and a searchable app launcher |
| **Dosya** (files) | Pick a file | Open or download | Browse every drive and send files both ways |
| **Ses** (sound) | Level | Play or pause | System volume, a mixer per app, brightness and the current track |
| **Sistem** (system) | Pick a process | End process | Gauges, processes, and power switches under guarded covers |

![Terminal, sound, system and power](docs/images/modes.png)

There is also a League of Legends ready check on the phone, with an optional Telegram message when the app is closed, eight finishes for the panel, and support for several computers.

![Keyboard, windows, mixer and ready check](docs/images/more-modes.png)

The interface is in Turkish. The screenshots come from preview mode and show sample data.

## Getting started

**On the PC**, download `Lovye-Setup-x.y.z.exe` from [Releases](https://github.com/CenkCey/lovye/releases/latest) and run it. The installer is not code signed, so SmartScreen will ask you to confirm.

**On the iPhone** (iOS 17 or later), build the app on a Mac with Xcode 16 or later and Node.js 22 or later:

```sh
git clone https://github.com/CenkCey/lovye.git
cd lovye
npm install
npm run ios
```

Pick your team under *Signing & Capabilities*, choose your phone and press Run. Then tap **Kodu tara** and point the camera at the code in the Windows app.

The full guide, in Turkish, is [docs/KULLANIM.md](docs/KULLANIM.md).

## How it connects

```mermaid
flowchart LR
  subgraph Phone
    UI[Dial interface] --> L[Link]
  end
  subgraph PC
    E[Engine] --> D[Win32, ConPTY, files]
  end
  L -- "sealed offer, direct" --> E
  L -- "sealed offer" --> B((Public MQTT brokers)) --> E
  L <== "WebRTC, peer to peer" ==> E
```

1. The QR code carries the PC's public key and a one-time token that expires after three minutes.
2. The phone seals a connection offer with **Noise IK** and sends it straight to the PC and through three public MQTT brokers at once. The first answer wins. Brokers only relay sealed envelopes.
3. Both sides then talk over an encrypted **WebRTC** peer connection. Pointer moves use an unordered channel, so a lost packet never delays the next one.

Some pairs of networks refuse direct connections. For those, enter your own TURN server or use a private network such as Tailscale. The details are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Repository

| Folder | Contents |
| --- | --- |
| `shared` | Protocol types, Noise IK handshake, minimal MQTT client |
| `desktop` | Electron app for Windows: pairing panel, connection engine, Win32 control |
| `mobile` | The phone interface, plain TypeScript without a UI framework |
| `ios` | Native Swift shell: camera, keychain, haptics, Face ID, share sheet |
| `e2e` | Tests that drive both apps together |

## Development

```sh
npm install
npm test            # unit tests
npm run typecheck
npm run e2e         # pairs a browser phone with the real desktop app
npm run desktop     # start the desktop app
npm run mobile      # serve the phone interface in a browser
```

On macOS and Linux the desktop app starts with a simulated Windows desktop, so the interface can be developed anywhere. Every push installs the setup file on a Windows machine and runs the end-to-end tests against it, repeats them in WebKit, and pairs the native app in an iPhone simulator.

## Security

A paired phone has the same power over the PC as someone sitting at it. [SECURITY.md](SECURITY.md) explains how access is protected and how to report a problem.

## License

[MIT](LICENSE). The bundled Overpass typeface is licensed under the SIL Open Font License. Lövye is not endorsed by Riot Games.
