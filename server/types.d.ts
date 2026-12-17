declare module 'pg' {
  export interface QueryResult<R = Record<string, unknown>> {
    rows: R[];
    rowCount: number | null;
  }
  export class Pool {
    constructor(config?: {
      connectionString?: string;
      ssl?: { rejectUnauthorized: boolean };
    });
    query<R = Record<string, unknown>>(
      text: string,
      values?: unknown[]
    ): Promise<QueryResult<R>>;
  }
}
