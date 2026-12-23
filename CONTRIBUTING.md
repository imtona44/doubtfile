# Contributing

Thanks for helping. Everything runs on Node 22 or newer, and the only thing to install is Playwright, for the browser tests.

```
npm install
npx playwright install chromium
npm test
npm run test:e2e
```

## Report a false alarm

Open an issue with the result, the reasons Doubtfile gave, and where the file came from. Don't attach private files. If you can, describe how to make a similar one.

## Change a rule

Rules live in `extension/engine/`, and their wording in `extension/ui/messages.js`.

- Add one test that triggers the rule, and one similar harmless file that doesn't.
- Build samples in memory, as `test/samples.js` does. Never add real malware.
- Run `npm run test:real -- <folder>` on at least 200 ordinary JPGs and PDFs. It must report none as Dangerous or Suspicious.
- Never call a file "safe".

## Make a release

1. Set the same version in `package.json` and `extension/manifest.json`, then run `npm install`
2. Add the changes to `CHANGELOG.md`
3. Publish a GitHub release with a matching tag, such as `v1.0.0`. The zip, the video and the package are added automatically
