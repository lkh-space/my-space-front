import { beforeEach, describe, expect, it, vi } from 'vitest';
import { exportDbmlToSql, formatDbmlCode, importSqlToDbml } from './dbmlApi';

describe('dbmlApi', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('exportDbmlToSql', () => {
    const sampleDbml = `
      Table users {
        id integer [pk, increment]
        email varchar [unique, not null]
      }
      Table posts {
        id integer [pk]
        user_id integer
      }
      Ref: posts.user_id > users.id
    `;

    it('fetch를 호출하지 않고 로컬 파서로 PostgreSQL DDL을 생성해야 한다', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');

      const result = await exportDbmlToSql(sampleDbml, 'postgres');

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(result.fromFallback).toBeUndefined();
      expect(result.dialect).toBe('postgres');
      expect(result.sql).toContain('CREATE TABLE "users" (');
      expect(result.sql).toContain('"id" INTEGER PRIMARY KEY');
      expect(result.sql).toContain('"email" VARCHAR UNIQUE NOT NULL');
      expect(result.sql).toContain('ALTER TABLE "posts" ADD CONSTRAINT "fk_posts_user_id" FOREIGN KEY ("user_id") REFERENCES "users" ("id");');
    });

    it('MySQL dialect 선택 시 백틱 식별자와 AUTO_INCREMENT가 적용되어야 한다', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');

      const result = await exportDbmlToSql(sampleDbml, 'mysql');

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(result.dialect).toBe('mysql');
      expect(result.sql).toContain('CREATE TABLE `users` (');
      expect(result.sql).toContain('`id` INTEGER PRIMARY KEY AUTO_INCREMENT');
      expect(result.sql).toContain('`email` VARCHAR UNIQUE NOT NULL');
      expect(result.sql).toContain('ALTER TABLE `posts` ADD CONSTRAINT `fk_posts_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`);');
    });

    it('SQLite dialect 선택 시 AUTOINCREMENT가 적용되어야 한다', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');

      const result = await exportDbmlToSql(sampleDbml, 'sqlite');

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(result.dialect).toBe('sqlite');
      expect(result.sql).toContain('CREATE TABLE "users" (');
      expect(result.sql).toContain('"id" INTEGER PRIMARY KEY AUTOINCREMENT');
    });

    it('파싱할 수 없는 잘못된 DBML인 경우 안내 주석을 반환해야 한다', async () => {
      const result = await exportDbmlToSql('Invalid syntax @@##!!', 'postgres');

      expect(result.sql).toContain('-- [Notice] 스키마를 올바르게 파싱할 수 없습니다.');
    });
  });

  describe('importSqlToDbml', () => {
    const sampleSql = `
      CREATE TABLE users (
        id INT PRIMARY KEY,
        email VARCHAR(255) UNIQUE NOT NULL
      );
    `;

    it('fetch를 호출하지 않고 CREATE TABLE SQL을 로컬에서 파싱하여 DBML을 생성해야 한다', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');

      const result = await importSqlToDbml(sampleSql, 'postgres');

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(result.fromFallback).toBeUndefined();
      expect(result.dbml).toContain('Table users {');
      expect(result.dbml).toContain('id int [pk]');
      expect(result.dbml).toContain('email varchar(255) [unique, not null]');
    });

    it('변환 가능한 CREATE TABLE 구문이 없는 경우 안내 주석을 반환해야 한다', async () => {
      const result = await importSqlToDbml('SELECT * FROM users;', 'postgres');

      expect(result.dbml).toContain('// 변환 가능한 CREATE TABLE 구문을 찾지 못했습니다.');
    });
  });

  describe('formatDbmlCode', () => {
    it('fetch를 호출하지 않고 클라이언트에서 각 라인의 후행 공백(trimEnd)을 정리해야 한다', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');

      const input = 'Table users {   \n  id int    \n}  ';
      const formatted = await formatDbmlCode(input);

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(formatted).toBe('Table users {\n  id int\n}');
    });
  });
});
