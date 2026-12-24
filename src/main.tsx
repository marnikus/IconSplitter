// main.tsx — first the saved state (settings, presets, histories: the library
// database, docs/current/sor/state-database.md), then the app. The `await` stands
// at the top on purpose, and the app is imported after it: in the one-file build
// everything below it waits, in the dev server the import does.
import "./index.css";
import { holdKeyStorage } from "./state/safestorage";
import { openStorage } from "./ui/storagegate";

const root = document.getElementById("root")!;
holdKeyStorage();
await openStorage(root);
void import("./start").then(({ startApp }) => startApp(root));
