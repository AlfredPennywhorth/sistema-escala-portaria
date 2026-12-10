import { Pool, neon } from '@neondatabase/serverless';
import type { DbAdapter, QueryResultRow, SqlClient } from './types';

/**
 * Cria o adaptador de banco para uma requisição do Worker usando @neondatabase/serverless.
 * Nunca reutiliza conexões Pool entre requisições distintas no Cloudflare Workers.
 */
export function createNeonDb(databaseUrl: string): DbAdapter {
  const httpSql = neon(databaseUrl);

  const query = async <T extends QueryResultRow = QueryResultRow>(
    text: string,
    params: unknown[] = [],
  ): Promise<T[]> => {
    const rows = await httpSql.query(text, params);
    return rows as T[];
  };

  const transaction = async <T>(fn: (tx: SqlClient) => Promise<T>): Promise<T> => {
    const pool = new Pool({ connectionString: databaseUrl });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const txClient: SqlClient = {
        async query<R extends QueryResultRow = QueryResultRow>(
          text: string,
          params: unknown[] = [],
        ): Promise<R[]> {
          const result = await client.query(text, params);
          return result.rows as R[];
        },
      };
      const value = await fn(txClient);
      await client.query('COMMIT');
      return value;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // Ignora erro secundário de rollback para preservar a exceção original.
      }
      throw error;
    } finally {
      client.release();
      await pool.end();
    }
  };

  return { query, transaction };
}
