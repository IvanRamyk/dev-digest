/** The estimated-token budget for a run's assembled project context. Attached
 *  documents whose total estimate exceeds this are marked over budget in the UI
 *  (AC-19) and dropped from the tail at run time (AC-29). Mirrors the server's
 *  20_000-token budget — keep the two in sync. */
export const CONTEXT_TOKEN_BUDGET = 20_000;
