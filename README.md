# tally

Agree on every change to your home job by text, before the work starts. Your
contractor texts you the change and its price, and you tap Approve.

https://iguigova.github.io/tally/

## Use it

1. Open the page, tap **Text my contractor** and send the text. On a computer,
   copy it, or scan the code it shows with your phone's camera, which opens the
   text there.
2. Your contractor opens the link, enters a change and its price, and sends it.
3. Open their text, tap **Approve** or **No**, and send the reply.

There is no account and nothing to install. The job travels inside the link,
after the `#`, which browsers don't send to a server.

To run it locally, serve the folder above this one with
[brand.css and brand.js](https://github.com/iguigova/iguigova.github.io) in it.

`npm test` runs the unit tests, with no packages to install. The page tests
drive it in a phone-sized browser through Playwright, a package used only for
testing: `npm install`, `npx playwright install chromium`, then
`npm run test:page`. `npm run check` runs both.

The QR encoder is held to fingerprints of codes drawn by an independent
encoder; `test/fixtures/qr-reference.py` writes them and says how to run it.

## Edges

- This is an early trial.
- The text messages are the record. Nothing is signed, and a link can be
  edited, so keep signing whatever your contract requires.
- Anyone who has a link can read the job in it, including phone numbers.
- The texts go from a phone. A computer passes each one to a phone by its QR
  code, or by copying it. A text too long for a QR code, after many changes,
  can only be copied.
- The page loads no library: the QR code is drawn by its own encoder in
  `src/qr.js`.

## Licence

MIT. See [LICENSE](LICENSE).
