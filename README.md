# brainbru.me

The Brain Bru website: the same home screen and stats as the Brain Bru Chrome extension, as a web page.

## Put it online (GitHub Pages)

1. Push the contents of this folder (not the folder itself) to the root of a GitHub repository.
2. In the repository: Settings → Pages → Source: "Deploy from a branch", branch `main`, folder `/ (root)`.
3. Custom domain: `brainbru.me` (the `CNAME` file already says this). Tick "Enforce HTTPS" once it's offered.
4. At your domain registrar, point `brainbru.me` at GitHub Pages: four `A` records to
   185.199.108.153, 185.199.109.153, 185.199.110.153, 185.199.111.153,
   and a `CNAME` record for `www` to `<your-github-username>.github.io`.

## Stats

Stats come from the Brain Bru extension (1.26.0 or later). The extension answers only
`https://brainbru.me` and `https://www.brainbru.me`, with a read-only copy; nothing is sent to a server.

Once the extension is on the Chrome Web Store, open `site.js` and:

- add its Web Store ID to `EXTENSION_IDS` (the load-unpacked ID is already there);
- put its Web Store page in `STORE_URL`, which turns on the "Add to Chrome" button.

## What's here

- `index.html`, `popup.js`, `popup.css`, `stats.js`, `stats.css`, `games.json`, `profiles.json`, `fonts/`, `icons/`: copied from the extension build.
- `site.js`: stands in for the extension's Chrome APIs; your home screen is kept in this browser.
- `site.css`: sizes the pages for a full window and phones.
