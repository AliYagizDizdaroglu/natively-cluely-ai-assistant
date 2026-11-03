// Unit tests must never reach the Anthropic API whatever the shell exports: the haiku shadow fires on
// NATIVELY_HAIKU_SHADOW=1 + a Claude key. Tests that need either set it themselves (LLMHelper.haikuShadow.test.ts).
delete process.env.NATIVELY_HAIKU_SHADOW;
delete process.env.CLAUDE_API_KEY;
