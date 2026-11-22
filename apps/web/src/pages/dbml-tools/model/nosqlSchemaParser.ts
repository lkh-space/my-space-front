/**
 * @fileoverview NoSQL 문서(JSON·YAML) 스키마 추론 및 TypeScript / JSON Schema / DBML 변환 엔진 (SCR-057, FN-015).
 * 원시 값 대신 데이터 타입(ObjectId, uuid, ISODate, string 등)을 추론하고,
 * 배열 내 객체들의 공통 필드를 단일 서브도큐먼트 스키마 카드로 통합하며
 * 내포 관계(Embedded, 점선)와 외부 참조 관계(Reference, 실선)를 분리 생성합니다.
 */

import yaml from 'yaml';
import {
  ColumnField,
  NosqlExportTarget,
  ParsedSchema,
  RelationshipEdge,
  TableEntity,
} from './types';

export const NOSQL_STORAGE_KEY = 'my-space:nosql-schema';

export interface NosqlParsedSchema extends ParsedSchema {
  inputFormat: 'json' | 'yaml' | 'invalid';
  collectionCount: number;
  subdocumentCount: number;
  embeddedCount: number;
  referenceCount: number;
}

export const DEFAULT_NOSQL_SAMPLE = `{
  "users": [
    {
      "_id": "65f1a2b3c4d5e6f708091011",
      "email": "bob@homelab.local",
      "displayName": "근혁",
      "isActive": true,
      "roles": ["owner", "admin"],
      "createdAt": "2026-11-22T09:00:00Z"
    }
  ],
  "products": [
    {
      "_id": "65f1a2b3c4d5e6f708092001",
      "sku": "a1b2c3d4-e5f6-4789-9012-3456789abcde",
      "name": "기계식 키보드",
      "price": 149000,
      "inStock": true
    }
  ],
  "orders": [
    {
      "_id": "65f1a2b3c4d5e6f708093001",
      "user_id": "65f1a2b3c4d5e6f708091011",
      "totalAmount": 149000,
      "shipping_address": {
        "city": "서울특별시",
        "postalCode": "06236"
      },
      "items": [
        {
          "product_id": "65f1a2b3c4d5e6f708092001",
          "quantity": 1,
          "unitPrice": 149000,
          "discount": 0
        },
        {
          "product_id": "65f1a2b3c4d5e6f708092001",
          "quantity": 2,
          "unitPrice": 74500
        }
      ],
      "orderedAt": "2026-11-22T10:15:30Z"
    }
  ]
}`;

const OBJECT_ID_REGEX = /^[a-f0-9]{24}$/i;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISO_DATE_REGEX =
  /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function inferPrimitiveType(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'number') {
    return Number.isInteger(value) ? 'number' : 'number';
  }
  if (typeof value === 'string') {
    if (OBJECT_ID_REGEX.test(value)) return 'ObjectId';
    if (UUID_REGEX.test(value)) return 'uuid';
    if (ISO_DATE_REGEX.test(value)) return 'ISODate';
    return 'string';
  }
  return 'unknown';
}

function mergeTypes(types: Set<string>): string {
  const cleaned = Array.from(types).filter(Boolean);
  if (cleaned.length === 0) return 'unknown';
  if (cleaned.length > 1 && cleaned.includes('null')) {
    const nonNull = cleaned.filter((t) => t !== 'null');
    if (nonNull.length === 1) return `${nonNull[0]}?`;
    return `${nonNull.join(' | ')}?`;
  }
  return cleaned.join(' | ');
}

function normalizeCollectionStem(raw: string): string {
  const lower = raw.toLowerCase().trim();
  if (lower.endsWith('ies') && lower.length > 3) {
    return `${lower.slice(0, -3)}y`;
  }
  if (lower.endsWith('es') && lower.length > 3 && !lower.endsWith('ses')) {
    return lower.slice(0, -2);
  }
  if (lower.endsWith('s') && lower.length > 2) {
    return lower.slice(0, -1);
  }
  return lower;
}

function extractRefStem(fieldName: string): { stem: string; isArrayRef: boolean } | null {
  if (fieldName === '_id' || fieldName === 'id') return null;

  const snakeArrMatch = /^(.+)_ids$/i.exec(fieldName);
  if (snakeArrMatch && snakeArrMatch[1]) {
    return { stem: snakeArrMatch[1], isArrayRef: true };
  }

  const camelArrMatch = /^(.+)Ids$/.exec(fieldName);
  if (camelArrMatch && camelArrMatch[1]) {
    return { stem: camelArrMatch[1], isArrayRef: true };
  }

  const snakeMatch = /^(.+)_id$/i.exec(fieldName);
  if (snakeMatch && snakeMatch[1]) {
    return { stem: snakeMatch[1], isArrayRef: false };
  }

  const camelMatch = /^(.+)Id$/.exec(fieldName);
  if (camelMatch && camelMatch[1]) {
    return { stem: camelMatch[1], isArrayRef: false };
  }

  return null;
}

function parseJsonOrYaml(rawText: string): {
  parsed: unknown;
  inputFormat: 'json' | 'yaml' | 'invalid';
  errorMessage?: string;
} {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { parsed: null, inputFormat: 'json' };
  }

  try {
    const parsed = JSON.parse(trimmed) as unknown;
    return { parsed, inputFormat: 'json' };
  } catch (jsonErr) {
    // JSON이 아니면 YAML 파싱 시도
    try {
      const yamlParsed = yaml.parse(trimmed) as unknown;
      if (isPlainRecord(yamlParsed) || Array.isArray(yamlParsed)) {
        return { parsed: yamlParsed, inputFormat: 'yaml' };
      }
      return {
        parsed: null,
        inputFormat: 'invalid',
        errorMessage:
          jsonErr instanceof Error
            ? `JSON/YAML 문서 객체 형식이 아닙니다: ${jsonErr.message}`
            : '유효한 JSON 또는 YAML 문서 객체가 아닙니다.',
      };
    } catch (yamlErr) {
      return {
        parsed: null,
        inputFormat: 'invalid',
        errorMessage:
          yamlErr instanceof Error
            ? `JSON/YAML 구문 오류: ${yamlErr.message}`
            : 'JSON/YAML 문법을 해석할 수 없습니다.',
      };
    }
  }
}

interface CollectionExtractionContext {
  tables: TableEntity[];
  tableNameSet: Set<string>;
  relationships: RelationshipEdge[];
}

function inferEntityFromDocs(
  entityName: string,
  entityKind: 'collection' | 'subdocument',
  docs: readonly Record<string, unknown>[],
  ctx: CollectionExtractionContext,
): TableEntity {
  const allKeys: string[] = [];
  const keySet = new Set<string>();
  for (const doc of docs) {
    for (const key of Object.keys(doc)) {
      if (!keySet.has(key)) {
        keySet.add(key);
        allKeys.push(key);
      }
    }
  }

  const fields: ColumnField[] = [];
  const pendingSubdocs: Array<{
    fieldName: string;
    subdocName: string;
    subDocs: Record<string, unknown>[];
  }> = [];

  for (const key of allKeys) {
    const sampleCount = docs.length;
    let presentNonNullCount = 0;

    const scalarTypes = new Set<string>();
    const arrayElemTypes = new Set<string>();
    const nestedObjSamples: Record<string, unknown>[] = [];
    const arrayObjSamples: Record<string, unknown>[] = [];
    let hasNestedObj = false;
    let hasArray = false;
    let hasArrayOfObj = false;

    for (const doc of docs) {
      if (!(key in doc)) continue;
      const val = doc[key];
      if (val === null || val === undefined) {
        scalarTypes.add('null');
        continue;
      }
      presentNonNullCount += 1;

      if (Array.isArray(val)) {
        hasArray = true;
        if (val.length === 0) {
          arrayElemTypes.add('unknown');
        } else {
          for (const elem of val) {
            if (isPlainRecord(elem)) {
              hasArrayOfObj = true;
              arrayObjSamples.push(elem);
            } else {
              arrayElemTypes.add(inferPrimitiveType(elem));
            }
          }
        }
      } else if (isPlainRecord(val)) {
        hasNestedObj = true;
        nestedObjSamples.push(val);
      } else {
        scalarTypes.add(inferPrimitiveType(val));
      }
    }

    const notNull = presentNonNullCount === sampleCount;
    const isPk = key === '_id' || key === 'id';

    if (hasArrayOfObj && arrayObjSamples.length > 0) {
      const subdocName = `${entityName}.${key}`;
      const subdocFirstCol = Object.keys(arrayObjSamples[0])[0] ?? '_id';
      fields.push({
        name: key,
        type: 'embedded[]',
        notNull,
        ref: {
          type: '-',
          targetTable: subdocName,
          targetColumn: subdocFirstCol,
          relationKind: 'embedded',
        },
      });
      pendingSubdocs.push({
        fieldName: key,
        subdocName,
        subDocs: arrayObjSamples,
      });
      continue;
    }

    if (hasNestedObj && nestedObjSamples.length > 0) {
      const subdocName = `${entityName}.${key}`;
      const subdocFirstCol = Object.keys(nestedObjSamples[0])[0] ?? 'value';
      fields.push({
        name: key,
        type: 'embedded',
        notNull,
        ref: {
          type: '-',
          targetTable: subdocName,
          targetColumn: subdocFirstCol,
          relationKind: 'embedded',
        },
      });
      pendingSubdocs.push({
        fieldName: key,
        subdocName,
        subDocs: nestedObjSamples,
      });
      continue;
    }

    let finalType: string;
    if (hasArray) {
      const inner = mergeTypes(arrayElemTypes);
      finalType = `array<${inner}>`;
    } else {
      finalType = mergeTypes(scalarTypes);
    }

    fields.push({
      name: key,
      type: finalType,
      pk: isPk || undefined,
      notNull,
    });
  }

  const table: TableEntity = {
    name: entityName,
    entityKind,
    fields,
  };

  if (!ctx.tableNameSet.has(entityName)) {
    ctx.tableNameSet.add(entityName);
    ctx.tables.push(table);
  }

  // 내포 서브도큐먼트 추출 및 Embedded(점선) 관계선 추가
  for (const sub of pendingSubdocs) {
    const subTable = inferEntityFromDocs(
      sub.subdocName,
      'subdocument',
      sub.subDocs,
      ctx,
    );
    const targetCol = subTable.fields[0]?.name ?? 'value';
    ctx.relationships.push({
      id: `emb:${entityName}.${sub.fieldName}->${sub.subdocName}.${targetCol}`,
      sourceTable: entityName,
      sourceColumn: sub.fieldName,
      targetTable: sub.subdocName,
      targetColumn: targetCol,
      relationType: '-',
      relationKind: 'embedded',
    });
  }

  return table;
}

/**
 * JSON 또는 YAML NoSQL 샘플 문서를 분석해 컬렉션·서브도큐먼트 엔티티와 내포/참조 관계 그래프를 추론합니다.
 */
export function parseNosqlDocumentInput(rawText: string): NosqlParsedSchema {
  const startTime =
    typeof performance !== 'undefined' ? performance.now() : Date.now();

  if (!rawText.trim()) {
    return {
      tables: [],
      relationships: [],
      isValid: true,
      parseTimeMs: 0,
      inputFormat: 'json',
      collectionCount: 0,
      subdocumentCount: 0,
      embeddedCount: 0,
      referenceCount: 0,
    };
  }

  const parsedResult = parseJsonOrYaml(rawText);
  if (parsedResult.inputFormat === 'invalid' || parsedResult.parsed === null) {
    const elapsed =
      typeof performance !== 'undefined'
        ? performance.now() - startTime
        : Date.now() - startTime;
    return {
      tables: [],
      relationships: [],
      isValid: false,
      errorMessage: parsedResult.errorMessage ?? '유효하지 않은 문서 형식입니다.',
      parseTimeMs: Math.round(elapsed * 10) / 10,
      inputFormat: 'invalid',
      collectionCount: 0,
      subdocumentCount: 0,
      embeddedCount: 0,
      referenceCount: 0,
    };
  }

  const rootValue = parsedResult.parsed;
  const collections: Array<{ name: string; docs: Record<string, unknown>[] }> = [];

  if (Array.isArray(rootValue)) {
    const objDocs = rootValue.filter(isPlainRecord);
    if (objDocs.length === 0) {
      return {
        tables: [],
        relationships: [],
        isValid: false,
        errorMessage: '배열 내부에 객체 형태의 문서가 최소 1개 필요합니다.',
        parseTimeMs: 0,
        inputFormat: 'invalid',
        collectionCount: 0,
        subdocumentCount: 0,
        embeddedCount: 0,
        referenceCount: 0,
      };
    }
    collections.push({ name: 'documents', docs: objDocs });
  } else if (isPlainRecord(rootValue)) {
    const entries = Object.entries(rootValue);
    const hasCollectionMap = entries.some(
      ([, v]) => Array.isArray(v) && v.some(isPlainRecord),
    );

    if (hasCollectionMap) {
      for (const [key, val] of entries) {
        if (Array.isArray(val)) {
          const objDocs = val.filter(isPlainRecord);
          if (objDocs.length > 0) {
            collections.push({ name: key, docs: objDocs });
          }
        } else if (isPlainRecord(val)) {
          collections.push({ name: key, docs: [val] });
        }
      }
    } else {
      collections.push({ name: 'document', docs: [rootValue] });
    }
  } else {
    return {
      tables: [],
      relationships: [],
      isValid: false,
      errorMessage: '최상위 구조는 JSON/YAML 객체 또는 문서 배열이어야 합니다.',
      parseTimeMs: 0,
      inputFormat: 'invalid',
      collectionCount: 0,
      subdocumentCount: 0,
      embeddedCount: 0,
      referenceCount: 0,
    };
  }

  const ctx: CollectionExtractionContext = {
    tables: [],
    tableNameSet: new Set<string>(),
    relationships: [],
  };

  for (const col of collections) {
    inferEntityFromDocs(col.name, 'collection', col.docs, ctx);
  }

  // 루트 컬렉션 간 외부 참조(Reference, 실선) 감지
  const collectionStemMap = new Map<string, TableEntity>();
  for (const table of ctx.tables) {
    if (table.entityKind === 'collection') {
      collectionStemMap.set(normalizeCollectionStem(table.name), table);
    }
  }

  for (const table of ctx.tables) {
    for (const field of table.fields) {
      if (field.ref) continue; // 이미 내포 관계가 부여된 경우 제외
      const stemInfo = extractRefStem(field.name);
      if (!stemInfo) continue;

      const targetCollection = collectionStemMap.get(
        normalizeCollectionStem(stemInfo.stem),
      );
      if (!targetCollection || targetCollection.name === table.name) {
        continue;
      }

      const targetPk =
        targetCollection.fields.find((f) => f.pk)?.name ??
        targetCollection.fields[0]?.name ??
        '_id';

      field.ref = {
        type: '>',
        targetTable: targetCollection.name,
        targetColumn: targetPk,
        relationKind: 'reference',
      };

      ctx.relationships.push({
        id: `ref:${table.name}.${field.name}->${targetCollection.name}.${targetPk}`,
        sourceTable: table.name,
        sourceColumn: field.name,
        targetTable: targetCollection.name,
        targetColumn: targetPk,
        relationType: '>',
        relationKind: 'reference',
      });
    }
  }

  const endTime =
    typeof performance !== 'undefined' ? performance.now() : Date.now();
  const collectionCount = ctx.tables.filter(
    (t) => t.entityKind === 'collection',
  ).length;
  const subdocumentCount = ctx.tables.filter(
    (t) => t.entityKind === 'subdocument',
  ).length;
  const embeddedCount = ctx.relationships.filter(
    (r) => r.relationKind === 'embedded',
  ).length;
  const referenceCount = ctx.relationships.filter(
    (r) => r.relationKind === 'reference',
  ).length;

  return {
    tables: ctx.tables,
    relationships: ctx.relationships,
    isValid: true,
    parseTimeMs: Math.round((endTime - startTime) * 10) / 10,
    inputFormat: parsedResult.inputFormat,
    collectionCount,
    subdocumentCount,
    embeddedCount,
    referenceCount,
  };
}

/**
 * NoSQL JSON 또는 YAML 입력을 보기 좋게 정렬 포맷팅합니다.
 */
export function formatNosqlDocument(rawText: string): {
  formatted: string;
  error?: string;
} {
  const trimmed = rawText.trim();
  if (!trimmed) return { formatted: rawText };

  const parsed = parseJsonOrYaml(trimmed);
  if (parsed.inputFormat === 'invalid') {
    return { formatted: rawText, error: parsed.errorMessage };
  }

  if (parsed.inputFormat === 'json') {
    return { formatted: JSON.stringify(parsed.parsed, null, 2) };
  }
  return { formatted: yaml.stringify(parsed.parsed) };
}

function toPascalCase(name: string): string {
  return name
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

function mapFieldTypeToTs(field: ColumnField): string {
  if (field.ref?.relationKind === 'embedded' && field.ref.targetTable) {
    const targetName = toPascalCase(field.ref.targetTable);
    return field.type.endsWith('[]') ? `${targetName}[]` : targetName;
  }

  const base = field.type.replace(/\?$/, '');
  if (base === 'ObjectId' || base === 'uuid' || base === 'ISODate') {
    return 'string';
  }
  if (base.startsWith('array<') && base.endsWith('>')) {
    const inner = base.slice(6, -1).replace(/\?$/, '');
    const mappedInner =
      inner === 'ObjectId' || inner === 'uuid' || inner === 'ISODate'
        ? 'string'
        : inner === 'unknown'
          ? 'unknown'
          : inner;
    return `Array<${mappedInner}>`;
  }
  if (base === 'number' || base === 'boolean' || base === 'string') {
    return base;
  }
  return 'unknown';
}

function mapFieldTypeToJsonSchema(
  field: ColumnField,
): Record<string, unknown> {
  if (field.ref?.relationKind === 'embedded' && field.ref.targetTable) {
    const refDef = { $ref: `#/definitions/${toPascalCase(field.ref.targetTable)}` };
    if (field.type.endsWith('[]')) {
      return { type: 'array', items: refDef };
    }
    return refDef;
  }

  const base = field.type.replace(/\?$/, '');
  if (base === 'ObjectId') return { type: 'string', pattern: '^[a-fA-F0-9]{24}$' };
  if (base === 'uuid') return { type: 'string', format: 'uuid' };
  if (base === 'ISODate') return { type: 'string', format: 'date-time' };
  if (base === 'number' || base === 'boolean' || base === 'string') {
    return { type: base };
  }
  if (base.startsWith('array<') && base.endsWith('>')) {
    const inner = base.slice(6, -1).replace(/\?$/, '');
    const itemType =
      inner === 'number' || inner === 'boolean' ? inner : 'string';
    return { type: 'array', items: { type: itemType } };
  }
  return {};
}

function mapFieldTypeToDbml(field: ColumnField): string {
  const base = field.type.replace(/\?$/, '');
  if (base === 'ObjectId') return 'varchar(24)';
  if (base === 'uuid') return 'uuid';
  if (base === 'ISODate') return 'timestamp';
  if (base === 'number') return 'numeric';
  if (base === 'boolean') return 'boolean';
  if (base.startsWith('array<') || base.startsWith('embedded')) return 'jsonb';
  return 'varchar';
}

/**
 * 추론된 NoSQL 스키마를 TypeScript 인터페이스 / JSON Schema / DBML 코드로 변환합니다.
 */
export function generateNosqlSchemaCode(
  schema: ParsedSchema,
  target: NosqlExportTarget,
): { code: string; filename: string; title: string } {
  if (target === 'typescript') {
    const blocks = schema.tables.map((table) => {
      const ifaceName = toPascalCase(table.name);
      const lines = table.fields.map((field) => {
        const optMark = field.notNull === false ? '?' : '';
        const tsType = mapFieldTypeToTs(field);
        const comment =
          field.ref?.relationKind === 'reference'
            ? ` // ref: ${field.ref.targetTable}.${field.ref.targetColumn}`
            : '';
        return `  ${field.name}${optMark}: ${tsType};${comment}`;
      });
      return `export interface ${ifaceName} {\n${lines.join('\n')}\n}`;
    });

    return {
      code: blocks.join('\n\n') || '// 추론된 스키마가 없습니다.',
      filename: 'nosql-schema-types.ts',
      title: 'Generated TypeScript Interfaces',
    };
  }

  if (target === 'json-schema') {
    const definitions: Record<string, unknown> = {};
    for (const table of schema.tables) {
      const key = toPascalCase(table.name);
      const properties: Record<string, unknown> = {};
      const required: string[] = [];
      for (const field of table.fields) {
        properties[field.name] = mapFieldTypeToJsonSchema(field);
        if (field.notNull !== false) {
          required.push(field.name);
        }
      }
      definitions[key] = {
        type: 'object',
        additionalProperties: false,
        required,
        properties,
      };
    }

    const rootSchema = {
      $schema: 'http://json-schema.org/draft-07/schema#',
      title: 'Inferred NoSQL Schema',
      definitions,
    };

    return {
      code: JSON.stringify(rootSchema, null, 2),
      filename: 'nosql-schema.json',
      title: 'Generated JSON Schema (Draft-07)',
    };
  }

  // DBML 변환
  const tableBlocks = schema.tables.map((table) => {
    const safeTable = table.name.replace(/\./g, '_');
    const fieldLines = table.fields.map((field) => {
      const attrs: string[] = [];
      if (field.pk) attrs.push('pk');
      if (field.notNull !== false) attrs.push('not null');
      const attrSuffix = attrs.length > 0 ? ` [${attrs.join(', ')}]` : '';
      return `  ${field.name} ${mapFieldTypeToDbml(field)}${attrSuffix}`;
    });
    return `Table ${safeTable} {\n${fieldLines.join('\n')}\n}`;
  });

  const refLines = schema.relationships.map((rel) => {
    const src = rel.sourceTable.replace(/\./g, '_');
    const tgt = rel.targetTable.replace(/\./g, '_');
    return `Ref: ${src}.${rel.sourceColumn} ${rel.relationType} ${tgt}.${rel.targetColumn}`;
  });

  const combined = [...tableBlocks, ...(refLines.length > 0 ? ['', ...refLines] : [])];

  return {
    code: combined.join('\n\n') || '// 변환할 스키마가 없습니다.',
    filename: 'inferred-schema.dbml',
    title: 'Converted DBML Schema',
  };
}
