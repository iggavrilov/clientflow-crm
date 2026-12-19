import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Live auth acceptance runs the React app against approved synthetic Auth users.
export default defineConfig({
  plugins: [react()],
  // The authenticated runner deliberately disables dotenv loading and supplies
  // only the approved local test values through its process environment.
  define: {
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(process.env.VITE_SUPABASE_URL ?? ""),
    "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? ""),
  },
});
