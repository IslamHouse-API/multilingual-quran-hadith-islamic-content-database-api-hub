# TypeScript with the official SDK

A verse, a hadith and the newest books in one program, through [`islamic-content-sdk`](https://www.npmjs.com/package/islamic-content-sdk). Node.js 22.18 or newer runs it without a build step.

```bash
npm install
npm start
npm start fr
```

`npm run check` checks the types.

## Good to know

- One object gives all the services: `sdk.quranenc`, `sdk.hadeethenc`, `sdk.islamhouse`.
- The package types describe what you send. The answers are `any`, so `index.ts` declares the few fields it uses. To have complete types, create them from the descriptions in this repository:

  ```bash
  npx openapi-typescript ../../openapi/quranenc.json -o quranenc.d.ts
  ```

- The same package exists for Python: `pip install islamic-content-sdk`.
- In a browser you do not need a package: the APIs accept requests from any page. See the [Quran reader](../web-quran-reader).
