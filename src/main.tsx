// main.tsx — first the saved state (storageopen.ts waits for it), then the app, which is
// loaded after it: many stores read theirs the moment they are loaded.
import "./index.css";
import "./storageopen";

void import("./start").then(({ startApp }) => startApp(document.getElementById("root")!));
