// tools/bridge/threads.mjs — imported FIRST by server.mjs (2026-12-26, docs/current/sor/folder-reading.md). Node opens and
// reads files on 4 threads; opening is the slow step on Windows, and with 16 the helper reads a scan's texts twice as fast
// (3,479 pair files: 660 -> 300 ms). The number is taken when the first file is read, so it has to be set before.
process.env.UV_THREADPOOL_SIZE ??= "16";
