# Upload — 123RF: files over FTP (2026-12-25)

[Upload owner](stock-upload.md) · [handles](../selectors/stock-upload.md) · [factory](stock-upload-factory.md) · next: [✔ 123RF submit](stock-upload-123rf-web.md) · [router](../README.md)

User: "implement the … ftp upload", with 123RF's FTP help page and a picture of its upload page.

## What 123RF asks

| Topic | Rule | Source |
|---|---|---|
| Connection | `ftp.123rf.com`, the 123RF user name, the password of 123RF.com; port and encryption are not named (21 assumed) | upload page, 2026-12-25 |
| Seen live | explicit FTPS on port 21 works, the sign-in is accepted; the server does not know `NOOP` (500) | user's connection test, 2026-12-25 |
| Where | its FTP has the folders `ai_image`, `editorial`, `free`, `pluspremium`, `releases` and `vector`; vectors go into `vector` | user and a picture of the server, 2026-12-25 |
| Vector | EPS + JPG required, SVG may go too; both files under one name | upload page; blog "How To Upload Photos Or Illustrations" |
| JPG of a vector | at least 1600 × 1600 px (not checked by the app) | same blog page |
| Folder | 4 GB; when it is full nothing more is taken until the files are processed, up to 24 hours | blog "Creating an FTP account" |
| After the upload | Upload content → Vectors → Commercial → "Upload via FTP" → Proceed (agrees to its terms); the files come to Draft after 1–3 minutes and are submitted there | user and 123RF's pages, 2026-12-26 |
| AI | vectors: "only original, manually created vector artwork. AI-generated or auto-vectorized files are not permitted"; AI images have a card of their own, "AI Images" | upload page for vectors, 2026-12-26 |

## Contract (`src/lib/stockupload/rf123.ts`)

- Built-in stock `123rf` with its own badge; it appears in saved stock lists by itself, unchecked.
- Its formats are JPG + EPS from the start, whatever the other stocks get; the Stocks preset changes them.
- **Folder `/vector`** (user: "should upload the images in vector folder. it now in root"). A saved `/`, the start value before,
  becomes `/vector` when the settings are loaded (`healRf123Dir`, `presetstore.ts`) — not while it is typed, since every key is saved and read back. Any other
  folder stays. A folder the server does not open ends the run and is named.
- **Encryption first.** The preset is explicit FTPS. A server that answers `AUTH TLS` with 5xx gives the
  code `no-tls`: neither user name nor password was sent. Test connection then offers
  `stock-ftp-allow-plain`, which switches this stock to plain FTP and tests again. Never automatic; the same offer follows a broken TLS
  handshake, and only 123RF and custom stocks have it.
- An icon without both files [does not go at all](stock-upload-complete-files.md). Said before a run: one of the two formats switched off, more than 4 GB, ZIP, the folder `free`, `/` instead of `/vector`, the rule for vectors.
- **The run ends early** when no other file can arrive: no encryption, refused sign-in, full folder
  (FTP 452/552 or "quota"). The rest is recorded as failed, "not sent", with the reason.
- A broken line: the file goes once more, over FTPS and plain FTP.
- Test connection ends with `NOOP`. A 500 or 502 to it means "command not known", after an accepted sign-in: the test passes.
- "Trust & pin" (`stock-ftp-trust-cert`) is offered only when the certificate or host key itself was the problem (code `cert`), for every stock.
- After a run the message says to press [✔ 123RF submit](stock-upload-123rf-web.md), which takes the files in on the website and submits them.

## Known limits

- Live: JPG + EPS of two icons arrived in `/` (user, 2026-12-25); 14 icons went into `/vector`, and 123RF took all 14 in from there (user, 2026-12-26).
- Files already in `/` are not moved by the app. What 123RF wants in `ai_image` is not described on its public pages.
- What already waits in the 123RF folder is not counted against the 4 GB.

## Tests

`stockupload_123rf` (rules, stops, names), `bridge_ftps` (the real helper; a server without encryption, one without `NOOP` and `EPSV`),
`stockupload_ui` (the whole tab), `stockupload_presets`.
