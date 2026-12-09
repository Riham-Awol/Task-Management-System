// Lets plain Node scripts (seed, jobs) import the app's server modules:
// maps "@/..." to src/, stubs "server-only", and treats src/*.js as ES modules.
import { register } from "node:module";
register(new URL("./alias-hooks.mjs", import.meta.url));
