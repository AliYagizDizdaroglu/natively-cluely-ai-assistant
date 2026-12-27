// R: the harness renderer of the Qwen4 template's exact layout (PREREG section 4, method A; template lines 98-120, 205). The effort is a SEPARATE first system turn.
export const renderPrompt = (system, user, effort) =>
  `<|im_start|>system\nReasoning effort is set to ${effort}.<|im_end|>\n<|im_start|>system\n${system}<|im_end|>\n<|im_start|>user\n${user}<|im_end|>\n<|im_start|>assistant\n<think>`;
// the C5 mutant: the same layout without the effort line (must MISMATCH the chat endpoint's prompt_n)
export const renderNoEffort = (system, user) => `<|im_start|>system\n${system}<|im_end|>\n<|im_start|>user\n${user}<|im_end|>\n<|im_start|>assistant\n<think>`;
// phase 2 of method A: R + the thought as received + the closing line + the end-of-thinking tag; the template puts no newline after </think> (line 205)
export const phase2Prompt = (system, user, effort, thought, qclose) => `${renderPrompt(system, user, effort)}${thought}${qclose}</think>`;
