// Zero-Dependency Structured Output & Tool-Calling JSON Schema Studio Engine (MIT)
// Infers Draft 2020-12 JSON Schema, OpenAI strict response_format, Anthropic tool_use,
// Gemini responseSchema, TypeScript interfaces, and Zod schemas 100% locally in browser RAM.

export const SAMPLE_PAYLOADS = [
  {
    id: 'support-ticket',
    label: 'AI Support Ticket Triage',
    schemaName: 'support_ticket_triage',
    description: 'Classify an incoming customer support message with priority, sentiment, and next action.',
    json: {
      ticket_id: 'SUP-4821',
      category: 'billing',
      priority: 'high',
      needs_human_escalation: true,
      confidence_score: 0.94,
      customer_email: 'alex@example.com',
      suggested_reply: 'Hi Alex, I have located your duplicate charge and queued a refund.',
      tags: ['refund', 'stripe', 'urgent'],
      metadata: {
        order_amount_usd: 49.0,
        retry_count: 2,
        coupon_code: null,
      },
    },
  },
  {
    id: 'invoice-extract',
    label: 'Invoice OCR Extraction',
    schemaName: 'extracted_invoice',
    description: 'Extract structured vendor details, currency, and line items from an uploaded invoice.',
    json: {
      invoice_number: 'INV-2027-019',
      issue_date: '2027-01-15',
      currency: 'USD',
      vendor_name: 'CloudScale Hosting LLC',
      subtotal: 420.5,
      tax_amount: 0,
      total_due: 420.5,
      line_items: [
        { description: 'Managed Postgres (Pro)', quantity: 1, unit_price: 299.0 },
        { description: 'Egress Bandwidth (GB)', quantity: 243, unit_price: 0.5 },
      ],
    },
  },
  {
    id: 'pr-review',
    label: 'Code / PR Security Review',
    schemaName: 'pr_security_review',
    description: 'Structured security & regression findings for an automated GitHub PR review agent.',
    json: {
      approved: false,
      risk_level: 'high',
      summary: 'Detected unvalidated redirect URL and missing auth check on billing webhook.',
      findings: [
        {
          file: 'src/api/webhook.ts',
          line: 42,
          severity: 'critical',
          issue: 'Missing Stripe webhook signature verification before updating subscription state.',
          suggested_fix: 'Verify stripe-signature header with constructEvent() before parsing payload.',
        },
      ],
    },
  },
];

function detectStringFormat(val) {
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(val)) return 'date-time';
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return 'date';
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) return 'email';
  if (/^https?:\/\/[^\s]+$/.test(val)) return 'uri';
  return null;
}

export function sanitizeIdentifier(name, fallback = 'GeneratedSchema') {
  const cleaned = String(name || '')
    .trim()
    .replace(/[^a-zA-Z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleaned) return fallback;
  return /^[0-9]/.test(cleaned) ? `_${cleaned}` : cleaned;
}

export function toPascalCase(name) {
  const parts = sanitizeIdentifier(name, 'GeneratedOutput').split('_').filter(Boolean);
  return parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join('') || 'GeneratedOutput';
}

export function inferJsonSchema(value, { strictOpenAi = false, includeFormat = true } = {}) {
  if (value === null) {
    return strictOpenAi ? { type: ['string', 'null'] } : { type: 'null' };
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return { type: 'array', items: { type: 'string' } };
    }
    const itemSchemas = value.map((item) => inferJsonSchema(item, { strictOpenAi, includeFormat }));
    // Merge object keys if array of objects
    if (value.every((v) => v && typeof v === 'object' && !Array.isArray(v))) {
      const mergedObj = {};
      const keyPresence = new Map();
      for (const item of value) {
        for (const [k, v] of Object.entries(item)) {
          keyPresence.set(k, (keyPresence.get(k) || 0) + 1);
          if (!(k in mergedObj) || mergedObj[k] === null) mergedObj[k] = v;
        }
      }
      const objSchema = inferJsonSchema(mergedObj, { strictOpenAi, includeFormat });
      if (!strictOpenAi) {
        objSchema.required = Object.keys(mergedObj).filter((k) => keyPresence.get(k) === value.length);
      }
      return { type: 'array', items: objSchema };
    }
    return { type: 'array', items: itemSchemas[0] };
  }
  const t = typeof value;
  if (t === 'boolean') return { type: 'boolean' };
  if (t === 'number') return { type: Number.isInteger(value) ? 'integer' : 'number' };
  if (t === 'string') {
    const out = { type: 'string' };
    if (includeFormat && !strictOpenAi) {
      const fmt = detectStringFormat(value);
      if (fmt) out.format = fmt;
    }
    return out;
  }
  if (t === 'object') {
    const properties = {};
    const keys = Object.keys(value);
    for (const k of keys) {
      properties[k] = inferJsonSchema(value[k], { strictOpenAi, includeFormat });
    }
    const obj = {
      type: 'object',
      properties,
      required: keys,
      additionalProperties: false,
    };
    return obj;
  }
  return { type: 'string' };
}

export function buildOpenAiResponseFormat(sampleObj, schemaName, description) {
  const safeName = sanitizeIdentifier(schemaName, 'structured_output').toLowerCase();
  return {
    type: 'json_schema',
    json_schema: {
      name: safeName,
      description: String(description || '').trim() || 'Structured response payload',
      strict: true,
      schema: inferJsonSchema(sampleObj, { strictOpenAi: true, includeFormat: false }),
    },
  };
}

export function buildAnthropicTool(sampleObj, schemaName, description) {
  const safeName = sanitizeIdentifier(schemaName, 'emit_structured_result').toLowerCase();
  return {
    name: safeName,
    description: String(description || '').trim() || 'Emit structured result matching the schema',
    input_schema: inferJsonSchema(sampleObj, { strictOpenAi: false, includeFormat: true }),
  };
}

function toGeminiNode(schema) {
  if (!schema || typeof schema !== 'object') return { type: 'STRING' };
  let rawType = Array.isArray(schema.type) ? schema.type.find((x) => x !== 'null') || 'string' : schema.type;
  const nullable = Array.isArray(schema.type) && schema.type.includes('null');
  const map = {
    object: 'OBJECT',
    array: 'ARRAY',
    string: 'STRING',
    integer: 'INTEGER',
    number: 'NUMBER',
    boolean: 'BOOLEAN',
    null: 'STRING',
  };
  const out = { type: map[rawType] || 'STRING' };
  if (nullable || rawType === 'null') out.nullable = true;
  if (rawType === 'object' && schema.properties) {
    out.properties = {};
    for (const [k, v] of Object.entries(schema.properties)) {
      out.properties[k] = toGeminiNode(v);
    }
    if (Array.isArray(schema.required) && schema.required.length > 0) {
      out.required = [...schema.required];
    }
  } else if (rawType === 'array' && schema.items) {
    out.items = toGeminiNode(schema.items);
  }
  return out;
}

export function buildGeminiResponseSchema(sampleObj) {
  const base = inferJsonSchema(sampleObj, { strictOpenAi: true, includeFormat: false });
  return toGeminiNode(base);
}

function schemaToTsType(schema, indent = 0) {
  const pad = '  '.repeat(indent);
  if (!schema) return 'unknown';
  if (Array.isArray(schema.type)) {
    return schema.type.map((t) => (t === 'integer' ? 'number' : t)).join(' | ');
  }
  if (schema.type === 'string') return 'string';
  if (schema.type === 'integer' || schema.type === 'number') return 'number';
  if (schema.type === 'boolean') return 'boolean';
  if (schema.type === 'null') return 'null';
  if (schema.type === 'array') {
    const inner = schemaToTsType(schema.items, indent);
    return inner.includes('\n') ? `Array<${inner}>` : `${inner}[]`;
  }
  if (schema.type === 'object' && schema.properties) {
    const reqSet = new Set(schema.required || []);
    const lines = ['{'];
    for (const [k, v] of Object.entries(schema.properties)) {
      const opt = reqSet.has(k) ? '' : '?';
      const safeKey = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(k) ? k : JSON.stringify(k);
      lines.push(`${pad}  ${safeKey}${opt}: ${schemaToTsType(v, indent + 1)};`);
    }
    lines.push(`${pad}}`);
    return lines.join('\n');
  }
  return 'unknown';
}

export function buildTypeScriptInterface(sampleObj, schemaName) {
  const ifaceName = toPascalCase(schemaName);
  const schema = inferJsonSchema(sampleObj, { strictOpenAi: true, includeFormat: false });
  return `export interface ${ifaceName} ${schemaToTsType(schema, 0)}\n`;
}

function schemaToZod(schema, indent = 0) {
  const pad = '  '.repeat(indent);
  if (!schema) return 'z.unknown()';
  if (Array.isArray(schema.type)) {
    const base = schema.type.find((t) => t !== 'null') || 'string';
    const hasNull = schema.type.includes('null');
    const expr = schemaToZod({ ...schema, type: base }, indent);
    return hasNull ? `${expr}.nullable()` : expr;
  }
  if (schema.type === 'string') {
    if (schema.format === 'email') return 'z.string().email()';
    if (schema.format === 'uri') return 'z.string().url()';
    return 'z.string()';
  }
  if (schema.type === 'integer') return 'z.number().int()';
  if (schema.type === 'number') return 'z.number()';
  if (schema.type === 'boolean') return 'z.boolean()';
  if (schema.type === 'null') return 'z.null()';
  if (schema.type === 'array') {
    return `z.array(${schemaToZod(schema.items, indent)})`;
  }
  if (schema.type === 'object' && schema.properties) {
    const lines = ['z.object({'];
    for (const [k, v] of Object.entries(schema.properties)) {
      const safeKey = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(k) ? k : JSON.stringify(k);
      lines.push(`${pad}  ${safeKey}: ${schemaToZod(v, indent + 1)},`);
    }
    lines.push(`${pad}}).strict()`);
    return lines.join('\n');
  }
  return 'z.unknown()';
}

export function buildZodSchema(sampleObj, schemaName) {
  const pascal = toPascalCase(schemaName);
  const schema = inferJsonSchema(sampleObj, { strictOpenAi: true, includeFormat: false });
  return [
    `import { z } from 'zod';`,
    ``,
    `export const ${pascal}Schema = ${schemaToZod(schema, 0)};`,
    ``,
    `export type ${pascal} = z.infer<typeof ${pascal}Schema>;`,
    ``,
  ].join('\n');
}

// Lightweight recursive validator for checking candidate JSON against inferred schema
export function validatePayloadAgainstSchema(payload, schema, path = '$') {
  const errors = [];
  if (!schema || typeof schema !== 'object') return errors;

  const allowedTypes = Array.isArray(schema.type) ? schema.type : [schema.type];
  const actualType =
    payload === null
      ? 'null'
      : Array.isArray(payload)
        ? 'array'
        : typeof payload === 'number'
          ? Number.isInteger(payload)
            ? 'integer'
            : 'number'
          : typeof payload;

  const typeMatches =
    allowedTypes.includes(actualType) || (actualType === 'integer' && allowedTypes.includes('number'));

  if (!typeMatches) {
    errors.push(`${path}: expected ${allowedTypes.join(' | ')}, got ${actualType}`);
    return errors;
  }

  if (actualType === 'object' && schema.properties) {
    for (const reqKey of schema.required || []) {
      if (!Object.prototype.hasOwnProperty.call(payload, reqKey)) {
        errors.push(`${path}.${reqKey}: missing required property`);
      }
    }
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(payload)) {
        if (!Object.prototype.hasOwnProperty.call(schema.properties, key)) {
          errors.push(`${path}.${key}: unexpected additional property (strict mode)`);
        }
      }
    }
    for (const [k, propSchema] of Object.entries(schema.properties)) {
      if (Object.prototype.hasOwnProperty.call(payload, k)) {
        errors.push(...validatePayloadAgainstSchema(payload[k], propSchema, `${path}.${k}`));
      }
    }
  } else if (actualType === 'array' && schema.items) {
    for (let i = 0; i < payload.length; i += 1) {
      errors.push(...validatePayloadAgainstSchema(payload[i], schema.items, `${path}[${i}]`));
    }
  }
  return errors;
}
