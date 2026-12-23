# Security

## Reporting a problem

Please use [private vulnerability reporting](https://github.com/CenkCey/lovye/security/advisories/new) instead of a public issue. If that page is not available, open an issue that only asks for a private contact.

## What a paired phone can do

Everything the signed-in Windows user can do: type, open a terminal, read and write files, shut down. Pair only your own devices, and remove a lost phone in the Windows panel. That ends its session at once.

## How access is protected

- **Keys.** The PC and each phone have an X25519 key pair. An iPhone keeps its key in the iOS keychain, readable only while that device is unlocked. An Android phone encrypts it with a key held in the Android Keystore. The PC encrypts its key with Windows DPAPI for the current user.
- **Pairing.** The QR code holds a random 144-bit token. It works once, expires after three minutes, and is cancelled after five wrong guesses.
- **Connecting.** Every offer and answer is sealed with `Noise_IK_25519_ChaChaPoly_SHA256`. The WebRTC certificate fingerprints travel inside, so nobody in between can swap them. An unknown phone is refused before a connection is opened.
- **Data.** Control data, files and video are encrypted by WebRTC with DTLS and SRTP.
- **Lock.** The phone app can ask for Face ID, or for a fingerprint or screen lock on Android.

The handshake is a small implementation on top of the `noble` primitives. It is tested byte for byte against an independent Noise library, but it has not had a professional audit.

## What others can see

- **Public MQTT brokers** see IP addresses, timing, message sizes and a hash of the PC's public key. They cannot read or forge messages.
- **STUN servers** (Cloudflare and Google) see the public IP address of each side.
- Turning off **Wi‑Fi dışından erişim** in the Windows panel stops the PC from contacting either.
- **Telegram** is contacted only if you enter a bot token. The token is encrypted with DPAPI. Only the chat that sent the pairing code can answer.

Clipboard history stays in memory, holds the last 20 texts, and skips entries that password managers mark as private.

## Limits

- Windows does not let a normal program control windows that run as administrator, the UAC prompt or the sign-in screen.
- The installer and the app are not code signed. Compare the download with `SHA256SUMS.txt` in the release.
