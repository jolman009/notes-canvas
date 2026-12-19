import { fileURLToPath, URL } from "node:url";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Tests use this file instead of vite.config.ts. The app's build plugins
// (TanStack Start, Nitro, devtools) are left out on purpose: tests do not need
// them, they load a second copy of React that breaks component tests, and they
// keep the test run from exiting when it is done.
export default defineConfig({
	envPrefix: ["VITE_", "SUPABASE_"],
	resolve: {
		alias: {
			"@": fileURLToPath(new URL("./src", import.meta.url)),
		},
	},
	plugins: [viteReact()],
});
