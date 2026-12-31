# kainchi
Kainchi: no more waiting, no more registers. Booking, queue, billing and commission tracking for Indian salons.

## Development

Requires Node 20 or newer.

```
npm install
npm run dev        # start the app at http://localhost:5173
npm test           # run the tests
npm run build      # type-check and build for production
```

The plan and scope are in [docs/mvp.md](docs/mvp.md).

Data is stored in the browser (IndexedDB) for now. To start again from the
setup screen, clear the site data for localhost in the browser.
