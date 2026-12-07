/** Load .env for standalone Node entry points (worker, migrate). Next.js loads it on its own. */
export function loadEnv(): void {
  for (const file of [".env.local", ".env"]) {
    try {
      process.loadEnvFile(file);
    } catch {
      // file absent: rely on the real environment
    }
  }
}
