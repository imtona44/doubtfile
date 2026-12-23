<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo/svg/doubtfile-horizontal-color-on-dark.svg">
    <img src="docs/logo/svg/doubtfile-horizontal-color.svg" alt="Doubtfile" width="420">
  </picture>
</p>

<p align="center"><strong>Checks every file you download, and warns you if it's hiding something.</strong></p>

<p align="center">
  <a href="https://github.com/imtona44/doubtfile/actions/workflows/ci.yml"><img src="https://github.com/imtona44/doubtfile/actions/workflows/ci.yml/badge.svg" alt="Tests"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-8A66F0.svg" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/Chrome-116%2B-8A66F0.svg" alt="Chrome 116 or newer">
  <img src="https://img.shields.io/badge/works-offline-8A66F0.svg" alt="Works offline">
  <a href="https://www.buymeacoffee.com/imtona"><img src="https://img.shields.io/badge/Buy%20Me%20a%20Coffee-support-FFDD00?logo=buymeacoffee&logoColor=black" alt="Buy Me a Coffee"></a>
</p>

<p align="center">
  <a href="https://cdn.jsdelivr.net/gh/imtona44/doubtfile@v1.0.0/docs/promo/doubtfile-promo.mp4"><img src="docs/promo/preview.webp" alt="A silent preview of the video: a photo turns out to hide a program, and Doubtfile catches it when it's downloaded." width="720"></a>
</p>

<p align="center"><a href="https://cdn.jsdelivr.net/gh/imtona44/doubtfile@v1.0.0/docs/promo/doubtfile-promo.mp4">Watch the 31-second video with sound</a></p>

A file called `holiday.jpg` can be a program in disguise, or a real photo with a program tucked in behind it. Doubtfile is a browser extension that looks inside your downloads and tells you, in plain words, when something doesn't add up.

[Features](#features) · [Install](#install) · [How it works](#how-it-works) · [What it checks](#what-it-checks) · [Privacy](#privacy-and-permissions) · [Results](#measured-results) · [Limits](#limits) · [Development](#development)

## Features

- **Automatic.** Every download is checked as soon as it finishes. There's nothing to click.
- **Quiet.** You only get a warning when a file looks Dangerous or Suspicious.
- **Plain reasons.** It says what it found, such as "There is a program hidden inside this file."
- **Private.** Files are checked on your computer. The extension can't contact any website.
- **Looks inside.** JPG and PDF files get a full check, including files attached inside a PDF.
- **Easy to clean up.** Delete a flagged file from the results page. It asks first.
- **Small.** Plain JavaScript with no runtime dependencies and no build step.

## Install

Doubtfile isn't in the Chrome Web Store yet, so it's installed by hand:

1. Download the `doubtfile` zip from the [latest release](https://github.com/imtona44/doubtfile/releases/latest) and unzip it somewhere it can stay
2. Open `chrome://extensions` (Brave: `brave://extensions`, Edge: `edge://extensions`)
3. Turn on **Developer mode** and click **Load unpacked**
4. Choose the unzipped `doubtfile` folder, the one with `manifest.json` in it
5. If the Doubtfile page says there's one step left, turn on **Allow access to file URLs** in its settings

To update, download the newer release and replace the folder. Working from a clone? Load the `extension` folder.

## How it works

1. A download finishes, and Doubtfile reads the file from your disk.
2. It compares the name with what the file really is, then looks for hidden content.
3. If something is wrong, you get a desktop warning and a "!" on the toolbar icon.

Click the toolbar icon to see your recent downloads:

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/results-dark.png">
    <img src="docs/screenshots/results-light.png" alt="The results page: holiday.jpg is Dangerous because a program is hidden inside it. Nothing was found in beach.jpg and report.pdf." width="640">
  </picture>
</p>

| Result | Meaning | Warning? |
|---|---|---|
| **Dangerous** | Strong evidence of a disguise or a hidden program | Yes |
| **Suspicious** | Something unusual that also has innocent explanations | Yes |
| **Not fully checked** | Nothing bad was found, but part of the file couldn't be checked | No |
| **Nothing found** | Every check for this file type ran and found nothing | No |

It never says a file is safe, because no tool can promise that.

## What it checks

| File | What it looks for |
|---|---|
| **Any file** | Tricks in the name, such as `invoice.pdf.exe` or hidden characters that reverse it, and programs named like documents or pictures |
| **JPG** | Programs, scripts and archives hidden after the picture, and scripts in its metadata |
| **PDF** | Instructions to open programs, risky scripts, attached programs, disguised feature names, other PDFs attached inside it, and anything hidden before or after the document |

Other types, such as ZIP and Office files, only get the name and type check. The full rules are in the [design document](docs/superpowers/specs/2026-12-24-file-checker-design.md).

## Privacy and permissions

Your files never leave your computer, and the extension's security policy blocks requests to websites. The list of recent downloads is kept in memory and clears when you close the browser.

| Permission | Why it's needed |
|---|---|
| Downloads | To know when a download finishes, and to delete a file when you ask |
| Access to file URLs | To read the downloaded file. Chrome's switch covers all your files, but Doubtfile only opens finished downloads |
| Notifications | To warn you |
| Storage and offscreen | To remember recent results, and to run checks in the background |

Each result has an optional VirusTotal link. It sends the file's fingerprint only if you click it. The file isn't uploaded.

## Measured results

**False alarms**, checked on 2026-12-24 with 1,374 JPGs and PDFs:

| Result | Files |
|---|---|
| Dangerous | 0 |
| Suspicious | 0 |
| Not fully checked | 39 |
| Nothing found | 1,335 |

The set was 150 ordinary files from one computer, 1,133 test PDFs from [PDF.js](https://github.com/mozilla/pdf.js), and 91 camera and phone photos from [exif-samples](https://github.com/ianare/exif-samples). At least 173 of the PDFs have form fields and 60 contain scripts. Most of the 39 are encrypted, and others are damaged on purpose to test PDF readers.

Earlier versions flagged two of these files by mistake. The rules were made more precise using the same files, so new files could still turn up a false alarm.

**Hiding tricks**, tested with harmless copies: real photos and PDFs with ordinary Windows programs hidden in them.

| Test | Caught |
|---|---|
| 19 tricks that Doubtfile has a rule for | 740 of 740 files |
| 6 tricks chosen to get past it | None flagged as Dangerous or Suspicious |

The same person wrote the rules and the tests, so this isn't a real-world catch rate. No real malware was used.

## Limits

- **It isn't an antivirus.** It doesn't recognize known viruses, so keep yours on.
- **It warns, but doesn't block.** A file is checked after it's saved, so wait a moment before opening it.
- **It only sees this browser's downloads.** Files from other browsers, apps or USB drives aren't checked. Private windows are skipped unless you allow them.
- **It can miss scrambled content.** An encrypted or deliberately scrambled program can get "Nothing found".
- **It doesn't check where links go.** A PDF that only links to a fake login page gets "Nothing found".
- **It doesn't detect attacks on the reader itself**, such as a file that uses a flaw in a PDF viewer.
- **Large files:** over 200 MB, only the name is checked.
- **Recent phone photos are largely untested.** Most of the sample photos came from older cameras.

## Development

Needs Node 22 or newer.

```
npm install
npm test                                  # unit tests
npx playwright install chromium           # first time only
npm run test:e2e                          # real downloads in a real browser
npm run test:real -- <folder> [folder...] # false alarms on your own JPGs and PDFs
```

There's nothing to build. Load the `extension` folder and click reload after a change.

### Use the checker in your own project

The checker doesn't need a browser, so it's also published as a [GitHub package](https://github.com/imtona44/doubtfile/pkgs/npm/doubtfile):

```js
import { check } from '@imtona44/doubtfile';
import { MESSAGES } from '@imtona44/doubtfile/messages';

const { result, findings } = await check({ name: 'holiday.jpg', bytes }); // bytes is a Uint8Array
console.log(result, findings.map(({ id }) => MESSAGES[id]));
```

GitHub asks you to [sign in to its npm registry](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-npm-registry) before installing.

## Contributing

False alarms are the most useful thing to report. See [CONTRIBUTING.md](CONTRIBUTING.md), and [SECURITY.md](SECURITY.md) for security problems. Changes are listed in [CHANGELOG.md](CHANGELOG.md).

## Credits

The name in the logo is drawn from [Montserrat](https://github.com/JulietaUla/Montserrat) (SIL Open Font License). The logo, video and music are original.

## Support

Doubtfile is free. If it caught something before you opened it, you can buy me a coffee.

<a href="https://www.buymeacoffee.com/imtona"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me a Coffee" height="50"></a>

## License

MIT. See [LICENSE](LICENSE).
