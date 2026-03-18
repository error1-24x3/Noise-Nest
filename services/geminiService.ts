
/**
 * AI Service disabled. 
 * App now uses local Procedural Synthesis Engine for deterministic sound design.
 */
export async function generateSound(prompt: string): Promise<string> {
  throw new Error("AI Service is disabled. Use the Studio controls.");
}
