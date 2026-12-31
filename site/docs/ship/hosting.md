# Put your game online

Any static host works. It just needs the right security header.

An Artery game is a folder of files, so upload `site/`. There's no server to run unless you add [rooms](https://artery.wynter.ai/docs/gameplay/rooms/).

## The header you need

Browsers block WebAssembly under a strict security policy until you allow it with `'wasm-unsafe-eval'`. On Cloudflare Pages or Netlify, put this in a file named `_headers`:

```text
/*
  Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self' blob: data:; worker-src 'self' blob:

/assets/*
  Cache-Control: public, max-age=31536000, immutable
```

Using rooms? Add your relay's `wss://` address to `connect-src`.

Only keep the long cache if your file names change with their contents. The [art packer](https://artery.wynter.ai/docs/art/cut-and-pack/) names its files that way. If yours don't change, use a short cache, or players will keep getting the old version.

## Before you share the link

- Load it on a phone.
- Open the console and look for blocked files.
- Click once and check that sound starts.
