/** Runs once when the local server starts: gives the AI engine its Node-only pieces. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const [{ setUsageStore }, { fileUsageStore }] = await Promise.all([import("@/lib/ai/runtime"), import("@/lib/ai/usage-file")]);
  setUsageStore(fileUsageStore);
}
