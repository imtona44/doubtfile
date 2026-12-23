<img src="docs/logo/svg/doubtfile-symbol-color.svg" alt="" width="96">

# Doubtfile

A browser extension that tells you whether a file is pretending to be something else, or hiding a program or script inside.
Drop in a file and get a result with reasons in plain words.

It isn't an antivirus, and it never says a file is safe.

## Results

- **Dangerous:** strong evidence of a disguise or a hidden program
- **Suspicious:** something unusual that also has innocent explanations
- **Not fully checked:** nothing bad was found, but part of the file couldn't be checked
- **Nothing found:** every check for this file type ran and found nothing

## What it checks

- **Any file:** tricks in the name (`invoice.pdf.exe`), and programs named like documents or pictures
- **JPG:** programs, scripts and archives hidden after the picture, and scripts in its metadata
- **PDF:** risky actions, scripts, attached programs, and anything hidden before or after the document

## Privacy

Files are checked on your computer. The extension asks for no permissions, and its security policy blocks network requests.
The VirusTotal link sends the file's fingerprint only if you click it. The file isn't uploaded.

## Install (developer mode)

1. Download or clone this repository
2. Open `chrome://extensions` (Brave: `brave://extensions`, Edge: `edge://extensions`)
3. Turn on **Developer mode** and click **Load unpacked**
4. Choose the `extension` folder

## Measured results

Checked on 2026-12-24 with 1,374 JPGs and PDFs: 150 ordinary files from one computer, 1,133 test PDFs from [PDF.js](https://github.com/mozilla/pdf.js), and 91 camera and phone photos from [exif-samples](https://github.com/ianare/exif-samples). At least 173 of the PDFs have form fields and 60 contain scripts.

| Result | Files |
|---|---|
| Dangerous | 0 |
| Suspicious | 0 |
| Not fully checked | 39 |
| Nothing found | 1,335 |

Most of the 39 are encrypted, and others are damaged on purpose to test PDF readers.

Earlier versions flagged two of these files by mistake: lecture slides with links that open code files, and a parts catalogue with a script that opens an attached order form. Both rules were made more precise using these same files, so new files could still turn up a false alarm.

Most of the sample photos are from older cameras, so photos from recent phones are still largely untested.

## Limits

- It doesn't recognize known viruses. Keep your antivirus on.
- It can miss encrypted or deliberately scrambled content.
- It doesn't detect files that attack a flaw in a PDF reader or image viewer.
- A new trick that no rule covers can still get "Nothing found".

## Test it

Needs Node 22 or newer.

```
npm install
npx playwright install chromium
npm test
npm run test:e2e
npm run test:real -- <folder with ordinary JPGs and PDFs>
```
