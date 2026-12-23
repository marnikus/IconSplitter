# Upload — Shutterstock: files over FTPS (2026-12-23)

[Upload owner](stock-upload.md) · [submit](stock-upload-shutterstock-web.md) · [factory](stock-upload-factory.md) · [router](../README.md)

User: "create and test now the uploading to the Shutterstock as well, let try the factory
upload first, then will create a submission part and then automation."

## What Shutterstock asks

Read on its contributor help pages on 2026-12-23 (submit.shutterstock.com/help):

| Topic | Rule | Here |
|---|---|---|
| AI | "will not allow AI-generated content to be submitted by contributors for licensing" (July 2025); no exception is named | warning in the factory card and the upload window; the user decides |
| Connection | `ftps.shutterstock.com`, port 21, explicit TLS; the contributor e-mail or user name and the account password | preset `shutterstock` |
| Vector | EPS 8 or 10, up to 100 MB; artwork 4–25 megapixels, its own box, not the artboard | exports of today: icons 9.3, sheets 16 (measured on 549 files; the white background taken as artwork, not confirmed by Shutterstock) |
| Preview | made by Shutterstock from the EPS | warning when a JPEG goes beside the EPS |
| Before review | title (description), 7–50 keywords, 1 category; metadata is read from the EPS | written into the EPS on export, but Shutterstock read nothing of it (two files, 2026-12-23; ours is XMP only): [submit](stock-upload-shutterstock-web.md) types it in |
| Time | uploaded files are deleted after 21 days without a submit | — |

## Contract

- The factory, its badge rule and its history are the same as for every stock.
- **A file whose connection broke goes once more** (`filetransfers.ts`, `sendOnceMore`), after a
  second, on a new connection, under the same name. Only for a broken line (`network`,
  `timeout`, FTP reply 4xx); a refused sign-in, name or certificate is never repeated. FTPS
  only: Adobe's SFTP is as before.
- Only icons made without AI: give them a badge of your own and choose it in the line's
  Badge filter. The app cannot tell by itself: `_AI` in a name marks the file the app works
  on, also when it was drawn by hand.

## Known limits

- Files wait in the contributor account until [Shutterstock submit](stock-upload-shutterstock-web.md) or the user sends them.
- Live: 560 files of 6 runs in November 2026 arrived, 216 did not; why was not kept. The
  second try is proven on a local server only.
- Icons exported long ago with a small artboard are under 4 megapixels (17 of 400 measured).

## Tests

`stockupload_shutterstock` (second try, warnings, badge line), `bridge_ftps` (the real helper
and a TLS server that breaks the line), `stockupload_factory_panel` (the whole tab).
