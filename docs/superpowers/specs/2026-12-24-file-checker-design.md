# Doubtfile: design

Status: approved on 2026-12-24. It was called "File Checker" until it was renamed the same day.

Changed on 2026-12-24 at the user's request: files are checked automatically when a download finishes, instead of being dropped onto a page.

## Goal

A Chrome extension that tells you whether a file is pretending to be something else, or is hiding a program or script inside. It checks each file you download and explains the result in plain words.

It looks for disguises and hidden content. It is not an antivirus and never says a file is safe.

## Decisions

| Question | Decision | Why |
|---|---|---|
| How are files checked? | Automatically, when a download finishes | Nobody has to remember to check |
| How is the file read? | From disk, with "Allow access to file URLs" turned on | Downloading each file again would need access to every website, and could fail or fetch a different file |
| When does it interrupt? | Only for Dangerous and Suspicious | Warnings about ordinary files would teach people to ignore them |
| Where does it open? | A full tab, from the toolbar button or a warning | Room for the reasons and the setup step |
| Does it use the internet? | No. The extension's security policy only allows reading local files | Files stay private, and the claim can be verified |
| How is VirusTotal used? | An optional link containing the file's SHA-256 fingerprint | No API key, request limits or upload. Nothing is sent until you click |
| How is it built? | Plain JavaScript modules, no build step or runtime dependencies | Same as `phish-detector` |

### Approaches considered

1. **Automatic download scanning (chosen).** Works without any effort, but needs the downloads permission and "Allow access to file URLs".
2. **Drop-in extension page (the first version).** Needs no permissions, but only helps people who remember to use it.
3. **Adding this to `safe-to-share`.** Shares some code, but that tool answers a different question: what a file leaks, not whether it is dangerous.

## Scope of version 1

- **Any file:** name tricks, and whether the content matches the extension
- **JPG and PDF:** a full check for hidden content
- Every finished download, one at a time

Not included: blocking or removing files automatically, opening archives, checking inside Office files, full checks of other formats, cleaning files, saved history, and VirusTotal's API.

## Results

| Result | Meaning |
|---|---|
| **Dangerous** | Strong evidence of a disguise or a hidden program |
| **Suspicious** | Something unusual that also has innocent explanations |
| **Not fully checked** | Nothing bad was found, but part of the file couldn't be checked |
| **Nothing found** | Every check for this file type ran and found nothing |

The most serious finding decides the result, in the order above. Notes explain something without changing the result.

Every result other than Dangerous shows: "This checks for disguises and hidden content. It can't prove a file is safe."

## Rules

"Runnable extension" means: `exe scr com pif cpl msi bat cmd ps1 vbs vbe js jse wsf hta lnk jar`.

"Document extension" means a common image, video, audio, PDF, Office or text extension.

### Name

| Finding | Result |
|---|---|
| Document extension followed by a runnable one (`invoice.pdf.exe`) | Dangerous |
| Three or more spaces before a runnable extension | Dangerous |
| Hidden characters that reverse text direction, with a runnable extension | Dangerous |
| The same hidden characters with any other extension | Note: this type of file can't run |

### Content compared with the extension

| Finding | Result |
|---|---|
| Document extension, but the content is a Windows, Linux or Mac program, or a Windows shortcut | Dangerous |
| JPG or PDF extension, but the content is an archive, an old Office/MSI container, or a web page | Suspicious |
| JPG extension but PDF content, or the reverse | Suspicious |
| JPG extension, but the content is another image type (often WebP) | Note, and Not fully checked |
| JPG or PDF extension, but the content isn't recognized | Not fully checked |
| An openly named program, such as `setup.exe` | Not fully checked: "This is a program, and it isn't disguised. Use your antivirus to check it." |
| Any other file type | Not fully checked: only the name and type were checked |

The content, not the extension, decides whether the JPG or PDF checks run. A PDF named `photo.jpg` gets the PDF checks.

### Programs hidden anywhere in a JPG or PDF

Search the whole file for `MZ`. Each match only counts if the header's pointer leads to `PE\0\0` inside the file and the machine type is a known one. A valid match is **Dangerous**. `MZ` alone is never reported, because two bytes often match by chance.

### JPG

Follow the file's structure from marker to marker to find the real end of the picture. Don't search for `FF D9`, because embedded thumbnails contain it too.

| Finding | Result |
|---|---|
| Linux or Mac program at the start of the data after the picture | Dangerous |
| Windows script application (`<hta:application`) after the picture or in metadata | Dangerous |
| Other script (`<?php`, `<script`) after the picture or in metadata | Suspicious |
| ZIP with valid headers, RAR or 7z after the picture | Suspicious |
| Another JPG, an MP4 clip or only zeros after the picture | Note: normal for some phones |
| Any other data after the picture | Not fully checked |
| Damaged structure | Not fully checked |

Script text is only searched for in metadata and after the picture, never in the compressed pixels.

### PDF

Risky names are read from two places: outside streams, and inside decompressed object streams (`/ObjStm`). They aren't searched for in other compressed data, where short names such as `/JS` can appear by chance. Disguised spellings are decoded first (`/J#61vaScript` becomes `/JavaScript`).

"Runs automatically" means that `/OpenAction` or `/AA` is present.

Updated on 2026-12-24 to avoid false alarms: the rules for `/Launch` and scripts now look at what is opened and what the script does.

| Finding | Result |
|---|---|
| `/Launch` that opens a program, and something runs automatically | Dangerous |
| `/Launch` that opens a program, or whose target is unclear | Suspicious |
| `/Launch` that only opens documents, media or source code | Note |
| Embedded file that is a program, or has a runnable extension | Dangerous |
| Any other embedded file | Note. An embedded PDF also gets all the checks in this table |
| Script that uses features common in attacks, or builds hidden code and runs it | Suspicious |
| Script that uses `exportDataObject` to open an embedded file | Note if every embedded file is a PDF or picture, or there is none. Otherwise Suspicious |
| Any other script | Note: many forms use them |
| Script that can't be read | Note, and Not fully checked |
| `/RichMedia` | Note |
| Disguised spelling of any risky name in this table | Suspicious |
| Script or archive before the PDF header or after the last `%%EOF` | Same results as after a JPG |
| Encrypted, damaged, or uses compression we can't read in an object stream or embedded file | Not fully checked |

Forms (`/AcroForm`), links, object streams and `/OpenAction` alone aren't reported. They are common in ordinary PDFs.

These rules check whether names appear in the same file, not whether they are connected to each other. The wording must reflect that: "contains", not "will run". To decide what `/Launch` opens, every string in the PDF is considered, so a harmless decoy can't hide the real target.

## Structure

```
file-checker/
  extension/
    manifest.json
    background.js        notices finished downloads, stores results and shows warnings
    file-url.js          turns a file path into a file: address
    engine/
      check.js           runs the checks and picks the result
      name.js            name tricks
      type.js            identifies the content
      programs.js        finds and validates hidden programs
      extras.js          identifies scripts and archives in leftover data
      jpeg.js            JPG structure
      pdf.js             PDF names, streams and embedded files
    ui/
      page.html, page.css, page.js   recent downloads and the setup step
      offscreen.html, offscreen.js   hidden page that runs one check at a time
      worker.js          runs the engine away from the page
  test/
```

The engine doesn't use the page or any Chrome API, so Node can test it directly:

```js
await check({ name, bytes }, onFinding)
// { result, type, sha256, findings: [{ id, level, offset?, details? }] }
```

`onFinding` reports each finding as soon as it is found, so the page keeps them if the worker has to be stopped.

The engine returns finding IDs. The page turns them into sentences, so the wording stays in one place.

`type.js` is a short list of signatures. The `file-type` package would add a dependency and a build step for formats we don't need.

`jpeg.js` starts from the marker-walking logic in `safe-to-share/src/image.ts`, which already finds data left after the picture.

### Steps

1. A download finishes. `background.js` finds its path and passes it to the hidden page, which starts a worker. Chrome doesn't let a background script start one itself.
2. The worker reads the file and calculates its SHA-256.
3. The engine checks the name and type, then runs the JPG or PDF checks if the content is one of those.
4. `background.js` warns about a Dangerous or Suspicious file, then stores the result in memory for this browser session.
5. The page shows the result, the reasons, the VirusTotal link, and a delete button for flagged files. Deleting asks first.

## Security

The extension reads hostile files, so:

- **Permissions:** `downloads`, `notifications`, `offscreen`, `storage`, and `file:///*`. No website access.
- **No network:** the policy for extension pages includes `connect-src file:`, which blocks every website.
- **No HTML injection:** file names and contents are only inserted with `textContent`.
- **Nothing from a file is run, displayed or saved.** PDFs and pictures aren't previewed.
- **Limits:** 200 MB per file, 20 MB per decompressed stream, 100 MB decompressed per file, and 30 seconds per file. After 30 seconds the worker is stopped.

The VirusTotal link says what it does: "Look up this file's fingerprint on VirusTotal. The file isn't uploaded." It opens with `noreferrer`.

## Errors

A failed check never becomes "Nothing found".

| Problem | What you see |
|---|---|
| File is over 200 MB, or can't be read | Not fully checked, with the reason |
| A limit is reached or a check fails | Not fully checked, keeping anything already found |
| Empty file | Not fully checked: "This file is empty" |
| File access is off, or the file was moved | The name is still checked, then Not fully checked. The page explains the setting |

If a dangerous finding came before the problem, the result stays Dangerous.

## Testing

**Unit tests** use Node's built-in test runner. Samples are built in memory with harmless fake headers. No real malware is used, which also keeps antivirus tools from removing the test files.

Every rule gets one test that triggers it and one similar harmless file that doesn't. The important harmless cases are:

- a JPG containing `MZ` by chance
- a JPG with an embedded thumbnail
- a phone photo with a second image or a video attached
- a PDF form, and a PDF that has been edited and saved several times
- a PDF with `/JS` inside compressed picture data

**Browser test** with Playwright: load the extension, download files from a local website, check the results and warnings (also with the background worker asleep), confirm that a file name containing HTML appears as text, and confirm that a network request is blocked.

**False alarms:** before release, check at least 200 ordinary JPGs and PDFs from varied sources. The target is no Dangerous or Suspicious results. Publish the measured numbers in the README.

## Known limits

- The check runs after the file is saved, so someone could open it first.
- Downloads from other browsers and programs aren't seen.
- It doesn't recognize known viruses. The VirusTotal link and your antivirus cover that.
- It can miss encrypted or deliberately scrambled content.
- It doesn't detect files that attack a flaw in a PDF reader or image viewer.
- A new trick that no rule covers can still get "Nothing found".

## Later, if wanted

1. Automatic download scanning
2. Full checks for PNG, Office files and archives
3. A final name and logo
