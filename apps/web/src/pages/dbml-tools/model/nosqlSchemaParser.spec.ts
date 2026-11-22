import { describe, expect, it } from 'vitest';
import {
  DEFAULT_NOSQL_SAMPLE,
  formatNosqlDocument,
  generateNosqlSchemaCode,
  parseNosqlDocumentInput,
} from './nosqlSchemaParser';

describe('nosqlSchemaParser', () => {
  it('다중 NoSQL JSON 컬렉션에서 ObjectId·uuid·ISODate 타입, 단일 병합 서브도큐먼트, 내포/참조 관계를 추론해야 한다', () => {
    const parsed = parseNosqlDocumentInput(DEFAULT_NOSQL_SAMPLE);

    expect(parsed.isValid).toBe(true);
    expect(parsed.inputFormat).toBe('json');
    expect(parsed.collectionCount).toBe(3); // users, products, orders
    expect(parsed.subdocumentCount).toBe(2); // orders.shipping_address, orders.items
    expect(parsed.embeddedCount).toBe(2);
    expect(parsed.referenceCount).toBe(2); // orders.user_id -> users, orders.items.product_id -> products

    const users = parsed.tables.find((t) => t.name === 'users');
    expect(users?.entityKind).toBe('collection');
    expect(users?.fields.find((f) => f.name === '_id')?.type).toBe('ObjectId');
    expect(users?.fields.find((f) => f.name === '_id')?.pk).toBe(true);
    expect(users?.fields.find((f) => f.name === 'roles')?.type).toBe('array<string>');
    expect(users?.fields.find((f) => f.name === 'createdAt')?.type).toBe('ISODate');

    const products = parsed.tables.find((t) => t.name === 'products');
    expect(products?.fields.find((f) => f.name === 'sku')?.type).toBe('uuid');

    // 객체 배열 items는 공통 필드를 병합한 단일 서브도큐먼트로 생성되고, 일부 요소에만 있는 discount는 optional 처리
    const itemsSubdoc = parsed.tables.find((t) => t.name === 'orders.items');
    expect(itemsSubdoc?.entityKind).toBe('subdocument');
    expect(itemsSubdoc?.fields.find((f) => f.name === 'quantity')?.notNull).toBe(true);
    expect(itemsSubdoc?.fields.find((f) => f.name === 'discount')?.notNull).toBe(false);

    const embRel = parsed.relationships.find(
      (r) => r.sourceTable === 'orders' && r.targetTable === 'orders.items',
    );
    expect(embRel?.relationKind).toBe('embedded');

    const refRel = parsed.relationships.find(
      (r) => r.sourceTable === 'orders' && r.targetTable === 'users',
    );
    expect(refRel?.relationKind).toBe('reference');
  });

  it('YAML 문서 입력도 파싱하고 잘못된 구문은 isValid: false로 안전하게 처리해야 한다', () => {
    const yamlInput = `
accounts:
  - _id: 65f1a2b3c4d5e6f708091011
    ownerName: 민수
    verified: true
`;
    const parsedYaml = parseNosqlDocumentInput(yamlInput);
    expect(parsedYaml.isValid).toBe(true);
    expect(parsedYaml.inputFormat).toBe('yaml');
    expect(parsedYaml.tables[0]?.name).toBe('accounts');

    const invalid = parseNosqlDocumentInput('{ "broken": [1, 2');
    expect(invalid.isValid).toBe(false);
    expect(invalid.errorMessage).toBeTruthy();

    const formatted = formatNosqlDocument('{"a":1}');
    expect(formatted.formatted).toContain('\n');
  });

  it('추론된 NoSQL 스키마로부터 TypeScript, JSON Schema, DBML 코드를 생성해야 한다', () => {
    const parsed = parseNosqlDocumentInput(DEFAULT_NOSQL_SAMPLE);

    const ts = generateNosqlSchemaCode(parsed, 'typescript');
    expect(ts.code).toContain('export interface Users');
    expect(ts.code).toContain('export interface OrdersItems');
    expect(ts.code).toContain('discount?: number;');

    const jsonSchema = generateNosqlSchemaCode(parsed, 'json-schema');
    expect(jsonSchema.code).toContain('http://json-schema.org/draft-07/schema#');
    expect(jsonSchema.code).toContain('"OrdersItems"');

    const dbml = generateNosqlSchemaCode(parsed, 'dbml');
    expect(dbml.code).toContain('Table users');
    expect(dbml.code).toContain('Ref: orders.user_id > users._id');
  });
});
