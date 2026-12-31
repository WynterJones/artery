---
title: Make a desktop app
summary: Wrap your finished site as a Mac app and a Windows and Linux download.
---
```sh
artery-standalone pack --site site --name "My Game" --slug my-game --icon icon-512.png --version 1.0.0
```

You'll find a Mac app that runs on both Apple and Intel chips, plus a zip for Windows and Linux, in `dist/standalone`.

| Option | Default | What it does |
| --- | --- | --- |
| `--width`, `--height` | 1440 by 900 | Window size |
| `--bundle-id` | Made from the slug | The Mac app's identity. Set it once and never change it |
| `--sign` | `auto` | The signing identity to use |
| `--out` | `dist/standalone` | Where the files go |

Pick the slug carefully. The Mac app keeps its saves in `~/Library/Application Support/Artery/<slug>/`, so a new slug looks like lost progress.

## What's different in the app

- It works offline.
- Sound starts without a click.
- `Command W` can't close it by accident.
