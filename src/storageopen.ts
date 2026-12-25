// storageopen.ts — the saved state (settings, presets, histories: the library database,
// docs/current/sor/state-database.md) is there when this file is done. A file of its own
// on purpose: the bundler puts whatever a file with an `await` loads later ABOVE that file,
// so the `await` must not stand where the app is loaded (main.tsx). The build checks the
// order (tools/startorder.mjs): a store that reads before this starts empty and its next
// save wipes the database's.
import { holdKeyStorage } from "./state/safestorage";
import { openStorage } from "./ui/storagegate";

holdKeyStorage();
await openStorage(document.getElementById("root")!);
