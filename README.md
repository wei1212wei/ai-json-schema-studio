# AI Structured Outputs & Tool-Calling JSON Schema Studio (MIT)

100% browser-local JSON-to-Schema studio for AI engineers — paste any sample JSON payload once and export strict schemas for every major LLM provider with zero server uploads:

- **Use Free Online:** https://wei1212wei.github.io/ai-json-schema-studio/
- **All 30 Free Zero-Backend Dev Tools:** https://wei1212wei.github.io/

## Supported Export Formats
1. **OpenAI Structured Outputs (`response_format`, `strict: true`)**: Automatically applies `additionalProperties: false`, lists all keys in `required[]`, and converts `null` sample fields to `["string", "null"]`.
2. **Anthropic `tool_use` (`input_schema`)**: Ready-to-drop Claude tool definition with JSON Schema formats.
3. **Google Gemini `responseSchema`**: Uppercase OpenAPI-subset schema (`OBJECT`, `ARRAY`, `STRING`, `INTEGER`, `NUMBER`, `BOOLEAN`, `nullable: true`).
4. **TypeScript `interface`** & **Zod (`.strict()`)**: Copy-paste runtime & static types.
5. **Live Strict Payload Validator**: Test candidate LLM JSON outputs right in browser RAM.

## Local Tests (Node 18+)
```bash
node --test studio.test.mjs
```

## License
MIT
