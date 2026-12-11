# tally

Agree on every change to your home job, before the work starts. Your
contractor sends you the change and its price, and you tap Approve.

https://iguigova.github.io/tally/

## Use it

1. Open the page and tap **Send my contractor a link**. Pick how to send it: a
   text message, an email, your phone's share sheet, or a copy to paste
   anywhere. On a computer, scan the QR code with your phone's camera instead:
   the same message opens on your phone, ready to send from there.
2. Your contractor opens the link to their page for the job. It lists every
   change, and they add one with its price and send it back the same way, as
   many as come up.
3. Open their message to your page for the job. Each change waiting for you
   has **Approve** and **No**; tap one and send the reply. **Back to the job**
   returns to the list.

Each page shows every change, with its state (waiting, approved or not
approved) and the approved total. A link opens either the homeowner's page or
the contractor's, and only the homeowner's page offers Approve.

There is no account and nothing to install. The job travels inside the link,
after the `#`, which browsers don't send to a server. Each message carries the
latest list, and each device keeps its own copy, so any link to the job, old or
new, opens that device's full list. A device stays on the side it first opened:
a link meant for the other side opens its own page. To try both sides yourself,
use two devices, or two browsers.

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
- The messages are the record. Nothing is signed, and a link can be edited,
  so someone who edits one can open the homeowner's page; keep signing
  whatever your contract requires.
- There is no shared page that both sides watch: each page is as current as
  the last message opened on that device.
- Once a device has a change, a later link cannot change its words, its
  price, or an answer already given.
- Anyone who has a link can read the job in it, including phone numbers.
- Messages go from your own phone or computer, in your own apps; Tally sends
  nothing itself.
- A message too long for a QR code, after many changes, has no code; send it
  from the device that shows it, or copy it.
- The page loads no library: the QR code is drawn by its own encoder in
  `src/qr.js`.

## Licence

MIT. See [LICENSE](LICENSE).
