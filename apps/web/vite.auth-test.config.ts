import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Live auth acceptance runs the React app against approved synthetic Auth users.
export default defineConfig({ plugins: [react()] });
