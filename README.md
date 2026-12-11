# tally

Agree on every change to your home job, before the work starts. Your
contractor sends you the change and its price, and you tap Approve.

https://iguigova.github.io/tally/

## Use it

1. Open the page and tap **Send my contractor a link**. Pick how to send it: a
   text message, an email, your phone's share sheet, or a copy to paste
   anywhere. On a computer, scan the QR code with your phone's camera instead:
   the same message opens on your phone, ready to send from there.
2. Your contractor opens the link, enters a change and its price, and sends it
   back the same way.
3. Open their message, tap **Approve** or **No**, and send the reply.

There is no account and nothing to install. The job travels inside the link,
after the `#`, which browsers don't send to a server. Opened on the device that
started the job, the link shows your own job page; to try both sides yourself,
open it on a second device.

To run it locally, serve the folder above this one with
[brand.css and brand.js](https://github.com/iguigova/iguigova.github.io) in it.

`npm test` runs the unit tests, with no packages to install. The other tests
use Playwright, a package used only for testing, after `npm install`:

- `npm run test:page` drives the page as Chrome on a Pixel 7 and as Safari on
  an iPhone 17, after `npx playwright install chromium webkit` (WebKit on Linux
  also needs `sudo apt-get install libavif16`). `npm run check` runs these and
  the unit tests.
- `npm run test:android` drives real Chrome on an Android emulator and checks
  that each way of sending opens the app that sends: Messages with the text
  written, the mail app, and the share sheet with the message. It needs
  `npx playwright install android`, `ANDROID_HOME` set to an Android SDK with
  the `system-images;android-36;google_apis;x86_64` image, and `JAVA_HOME`
  the first time, when it creates the `tally-qa` emulator. It boots that
  emulator and stops it afterwards, or uses a phone or emulator already
  attached.

The QR encoder is held to fingerprints of codes drawn by an independent
encoder; `test/fixtures/qr-reference.js` writes them and says how to run it.

## Edges

- This is an early trial.
- The messages are the record. Nothing is signed, and a link can be edited, so
  keep signing whatever your contract requires.
- Anyone who has a link can read the job in it, including phone numbers.
- Messages go from your own phone or computer, in your own apps; Tally sends
  nothing itself.
- A message too long for a QR code, after many changes, has no code; send it
  from the device that shows it, or copy it.
- The page loads no library: the QR code is drawn by its own encoder in
  `src/qr.js`.

## Licence

MIT. See [LICENSE](LICENSE).
