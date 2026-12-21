import { pathToFileURL } from "node:url";

import { runPixels } from "./star-catch-round-pixels.check";

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) runPixels(2);
