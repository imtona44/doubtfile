# Changelog

## 1.0.1 (2026-12-24)

- The "!" on the toolbar icon now stays until you've actually seen the results page. Before, a Doubtfile tab open in the background could clear it. Desktop warnings weren't affected.

To install or update, download the `doubtfile` zip below and follow the steps in the [README](https://github.com/imtona44/doubtfile#install).

## 1.0.0 (2026-12-24)

The first release of Doubtfile, a browser extension that checks your downloads for disguised files and hidden programs.

### What it does

- Checks every download as soon as it finishes, on your computer
- Warns you when a file looks Dangerous or Suspicious, and stays quiet otherwise
- Looks inside JPG and PDF files, including files attached to a PDF
- Spots misleading names, such as `invoice.pdf.exe`
- Shows recent downloads with reasons in plain words, and can delete a flagged file

### Install

1. Download the `doubtfile` zip below and unzip it
2. Open `chrome://extensions`, turn on **Developer mode** and click **Load unpacked**
3. Choose the unzipped `doubtfile` folder
4. If the Doubtfile page says there's one step left, turn on **Allow access to file URLs** in its settings

### Good to know

- It isn't an antivirus, so keep yours on. "Nothing found" doesn't mean a file is safe.
- It checks a file after it's saved, and warns you but doesn't block it.
- All the limits are in the [README](https://github.com/imtona44/doubtfile#limits).
