import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SAMPLE_PAYLOADS,
  buildOpenAiResponseFormat,
  buildAnthropicTool,
  buildGeminiResponseSchema,
  buildTypeScriptInterface,
  buildZodSchema,
  validatePayloadAgainstSchema,
} from './studio.js';

test('OpenAI strict response_format enforces additionalProperties:false, all required keys & nullable null fields', () => {
  const sample = SAMPLE_PAYLOADS[0];
  const out = buildOpenAiResponseFormat(sample.json, sample.schemaName, sample.description);
  assert.equal(out.type, 'json_schema');
  assert.equal(out.json_schema.strict, true);
  assert.equal(out.json_schema.schema.additionalProperties, false);
  assert.equal(out.json_schema.schema.properties.metadata.additionalProperties, false);
  assert.deepEqual(out.json_schema.schema.properties.metadata.properties.coupon_code.type, ['string', 'null']);
  assert.deepEqual(
    out.json_schema.schema.required.sort(),
    Object.keys(sample.json).sort()
  );
});

test('Anthropic tool_use, Gemini responseSchema, TypeScript & Zod emit clean valid structures', () => {
  const sample = SAMPLE_PAYLOADS[1];
  const anth = buildAnthropicTool(sample.json, sample.schemaName, sample.description);
  assert.equal(anth.name, 'extracted_invoice');
  assert.equal(anth.input_schema.properties.issue_date.format, 'date');

  const gem = buildGeminiResponseSchema(sample.json);
  assert.equal(gem.type, 'OBJECT');
  assert.equal(gem.properties.line_items.type, 'ARRAY');
  assert.equal(gem.properties.line_items.items.type, 'OBJECT');

  const ts = buildTypeScriptInterface(sample.json, sample.schemaName);
  assert.ok(ts.includes('export interface ExtractedInvoice'));
  assert.ok(ts.includes('line_items:'));

  const zod = buildZodSchema(sample.json, sample.schemaName);
  assert.ok(zod.includes('export const ExtractedInvoiceSchema = z.object('));
  assert.ok(zod.includes('.strict()'));
});

test('validatePayloadAgainstSchema passes clean payloads and catches missing keys, extra keys & type mismatches', () => {
  const sample = SAMPLE_PAYLOADS[0];
  const strictSchema = buildOpenAiResponseFormat(sample.json, sample.schemaName, sample.description).json_schema.schema;

  assert.deepEqual(validatePayloadAgainstSchema(sample.json, strictSchema), []);

  const broken = { ...sample.json, priority: 123, extra_unlisted: true };
  delete broken.ticket_id;
  const errs = validatePayloadAgainstSchema(broken, strictSchema);
  assert.ok(errs.some((e) => e.includes('ticket_id: missing required property')));
  assert.ok(errs.some((e) => e.includes('extra_unlisted: unexpected additional property')));
  assert.ok(errs.some((e) => e.includes('$.priority: expected string, got integer')));
});
