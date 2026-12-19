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

### Live Inspector

The "Run it yourself" panel streams a real inspection from web-kernel's API
(`drum-frontier serve`, see the web-kernel README). `pnpm dev` talks to
`http://localhost:8080`; any other API is set with `NEXT_PUBLIC_API_BASE`.
The published build reads it from the repository variable `INSPECT_API_BASE`.
When that is unset, the panel and its hero link are left out of the page
entirely; nothing is simulated.

## Credits

Design and code adapted from **Oddpress** in [ln-dev7/landing-pages](https://github.com/ln-dev7/landing-pages) by [LN](https://lndev.me), MIT license. Fonts: Dela Gothic One and Manrope, SIL Open Font License (see `app/fonts`).
