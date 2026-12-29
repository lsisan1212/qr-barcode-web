# QR Code Scanner & Generator

Scan a QR code or barcode, then regenerate it with custom text and styling.
Standalone web version of the Muse app, for GitHub Pages:
<https://lsisan1212.github.io/qr-barcode-web/>

## Features

- Input: load from photo, paste image, camera scan, or manual text entry.
- Auto-detection: QR code vs barcode, including barcode type; if one image
  contains both, the user chooses which to use.
- Regenerate QR codes and barcodes: Code 128, EAN-13, EAN-8, UPC-A,
  Code 39, ITF-14, Codabar (check digits auto-completed). Scanned Code 93,
  UPC-E, non-14-digit ITF, Data Matrix, Aztec and PDF417 are converted to
  Code 128 or QR Code with a note.
- Editable text above the code, adjustable size (S/M/L).
- 8 visual themes (square / rounded / dots styles).
- Download a 1200px-wide PNG poster, or share it via the Web Share API.
- Saved designs, shared in realtime with a group: Firebase Email/Password
  login, create a group with an invite code or join by invite code.
  The generator works without login; saving requires login + group.

## Setup (one-time)

1. Create a Firebase project (Spark plan is fine). Enable
   **Authentication → Email/Password** and **Firestore Database**.
2. Register a web app and copy its `firebaseConfig` into
   [`firebase-config.js`](firebase-config.js) (replace the six PLACEHOLDER
   values). This config is not a secret; access is controlled by rules.
3. Publish [`firestore.rules`](firestore.rules) in Firestore → Rules.
   Saved designs are readable/writable by group members only, never public.
4. In Authentication → Settings → Authorized domains, add
   `lsisan1212.github.io`.
5. Enable GitHub Pages for this repo (deploy from `main`, root).

Until step 2 is done, the app runs in local mode: everything works, saved
designs stay in the browser's localStorage on that device.

## Privacy

No analytics, no tracking. Scanned images are decoded in the browser and
never uploaded. Only designs you explicitly save are stored in Firestore,
visible to your group members only. Never commit secrets or personal codes
to this public repo.

## Develop

No build step — plain HTML/CSS/JS with pinned CDN libraries
(jsQR, @zxing/library, qrcode-generator, JsBarcode, Firebase modular SDK).

```sh
npm test            # pure-logic tests (check digits, validation, conversion)
python3 -m http.server 8000   # then open http://localhost:8000
```
