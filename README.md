# ktsomani.github.io

Personal site of Kartik Somani: systems and web-crawling engineer.
Live at **https://ktsomani.github.io**.

Featured work:

- [web-kernel](https://github.com/ktsomani/web-kernel): a polite single-node web crawler in Rust with a TypeScript/Playwright rendering stage.
- [dst-kv](https://github.com/ktsomani/dst-kv): a sans-I/O Raft key-value store tested by deterministic simulation.

## Run locally

```sh
pnpm install
pnpm dev      # http://localhost:3000
pnpm build    # static export to ./out
```

Pushes to `main` are built and published by `.github/workflows/deploy.yml`.

## Credits

Design and code adapted from **Oddpress** in [ln-dev7/landing-pages](https://github.com/ln-dev7/landing-pages) by [LN](https://lndev.me), MIT license. Fonts: Dela Gothic One and Manrope, SIL Open Font License (see `app/fonts`).
