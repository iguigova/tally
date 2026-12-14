# tally

Agree on every change to your home job, before the work starts. Your
contractor sends you the change and its price, and you tap Approve.

https://iguigova.github.io/tally/

## Use it

1. Open the page and tap **Start a job**. Your page shows your contractor's
   link. Copy it and send it to them, by text, email or any way you like.
2. Your contractor opens it to their page for the job. They add each change
   with its price, before starting on it, and their page then shows the
   homeowner's link to copy and send back to you.
3. Open that link to your page for the job. Each change waiting for you has
   **Approve** and **No**. After you answer, copy your contractor's link again
   and send it, so they see your answers.

Each page shows every change, with its state (waiting, approved or not
approved) and the approved total, and the one link to send the other person.
Only the homeowner's page offers Approve.

There is no account and nothing to install. The job travels inside the link,
after the `#`, which browsers don't send to a server. Each device keeps its own
copy, so any link to the job, old or new, opens that device's full list, and
the address bar holds your own page's link to reload or bookmark. A device
stays on the side it first opened: a link meant for the other side opens its
own page. To try both sides yourself, use two devices, or two browsers.

To run it locally, serve the folder above this one with
[brand.css and brand.js](https://github.com/iguigova/iguigova.github.io) in it.

`npm test` runs the unit tests, with no packages to install. `npm run
test:page` uses Playwright, a package used only for testing, after
`npm install` and `npx playwright install chromium webkit` (WebKit on Linux
also needs `sudo apt-get install libavif16`). It drives the page as Chrome on
a Pixel 7 and as Safari on an iPhone 17. `npm run check` runs both.

## Edges

- This is an early trial.
- The messages you send are the record. Nothing is signed, and a link can be
  edited, so someone who edits one can open the homeowner's page; keep
  signing whatever your contract requires.
- There is no shared page that both sides watch: each page is as current as
  the last link opened on that device, so after each change or answer the
  link has to be sent again.
- Once a device has a change, a later link cannot change its words, its
  price, or an answer already given.
- Anyone who has a link can read the job in it.
- Tally sends nothing itself: you send the link from your own phone or
  computer.
- The page loads no library.

## Licence

MIT. See [LICENSE](LICENSE).
