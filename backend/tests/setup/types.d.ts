export interface PgTestConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  schema: string;
}

declare module "vitest" {
  export interface ProvidedContext {
    pgConfig: PgTestConfig;
  }
}
