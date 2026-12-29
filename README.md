# Rowshift

Compare two CSV snapshots by a stable ID. See which rows arrived, which disappeared and exactly which fields changed. Files are parsed in a browser worker and stay on your device.

**[Open Rowshift](https://insolencedev.github.io/rowshift/)** · [Mobile preview](docs/mobile.png) · [Comparison engine](src/engine.js) · [Test runs](https://github.com/InsolenceDev/rowshift/actions/workflows/pages.yml)

[![Rowshift comparing March and April inventory by SKU, with changes to stock and pricing highlighted side by side](docs/preview.png)](https://insolencedev.github.io/rowshift/)

## Try it

The example opens with two months of inventory. Search for `TR-1041` and open the row to see the price change from $48 to $42. Swap the files to reverse the comparison.

1. Choose **New comparison** and drop two files in order, or select **Before** and **After** separately.
2. Check **Match rows by**. An ID or SKU works best. A name that changes between snapshots will look like a removal and an addition if used as the key.
3. Filter by change type or search for a key, product, column or reported value. A row with several edits shows the first one in the table. Open the row to inspect all edits.
4. **Filtered rows · CSV** exports every matching row across pages, one record per field. **Full report · JSON** includes all changes, column differences, the selected key and the unchanged count.

## How the comparison works

Rowshift adapts Simon Willison’s [csv-diff](https://github.com/simonw/csv-diff/tree/26903b74eefcd65be761810f51b0e55c033bde66) to JavaScript. The browser version adds automatic key suggestions, validation, an interactive review table and filtered exports.

- The [engine](src/engine.js) indexes record positions by key and maps shared headers once. Reordering rows or columns has no effect. Added and removed columns appear once above the results.
- The [worker](src/worker.js) keeps both tables and the review index off the main thread. It sends just 50 matches to the interface at a time. Replacing the files stops the previous worker.
- The [report module](src/report.js) prefixes potential spreadsheet formulas with an apostrophe in CSV. Use JSON for the exact strings, including leading zeros and negative numbers.

Use UTF-8 files with a header and comma, tab or semicolon separators. Each file needs unique, nonblank headers and key values. Values are compared as text, including case and whitespace. Rowshift holds both files in memory and does not support composite keys or streaming.

## Run locally

Use Node.js 24 and npm.

```sh
npm ci --ignore-scripts
npm test
npm run dev
```

`npm run build` writes a static site with relative asset paths to `dist/`. Run `npm run preview` to serve that build.

## Reproduce the checks

The [browser tests](scripts/browser.js) serve the production build, compare sample and generated files, check layouts from 320 to 1,360 pixels wide, run automated accessibility checks and read the downloaded CSV and JSON reports. GitHub Actions runs the unit and browser tests before publishing.

The browser tests use Edge on Windows and Chrome elsewhere. Set `BROWSER_CHANNEL=chrome` to use Chrome on Windows.

```sh
npm run build
npm run test:browser
```

Run `npm run test:browser -- --mobile-preview` to refresh the phone screenshot from the example inventory.

`npm run bench` generates two 100,000-row, six-column snapshots and verifies 5,000 additions, 5,000 removals, 10,000 edits and 85,000 unchanged rows. One Windows x64 run with Node 24.12.0 on a Ryzen 5 5600X measured a median **1.10 s** for parsing, key selection and comparison, with a range of 0.65–2.15 s over seven runs after two warmups. This excludes file I/O, fixture generation, worker messages, review indexing and rendering.

The optional [parity check](scripts/parity.py) compares 500 seeded examples with the upstream Python implementation. It normalizes column-list order and accounts for the two extra summary fields. To run it, install `dictdiffer==0.9.0` in a Python environment, check out the linked revision of csv-diff, then run the following command from Rowshift.

```sh
python scripts/parity.py /path/to/csv-diff
```

## Credits

[Apache License 2.0](LICENSE). The JavaScript port and its changes are described in [NOTICE](public/NOTICE.txt). See the bundled licenses for [Papa Parse](public/licenses/papaparse.txt), [Lucide](public/licenses/lucide.txt), [Plus Jakarta Sans](public/licenses/plus-jakarta-sans.txt) and [IBM Plex Mono](public/licenses/ibm-plex-mono.txt).
