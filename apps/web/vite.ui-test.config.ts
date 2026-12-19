import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Browser tests exercise the React routes/auth gate without starting Wrangler.
export default defineConfig({ plugins: [react()] });
