import { PrismaClient } from "@prisma/client";

/**
 * L'istanza Prisma è un singleton: un solo pool di connessioni per processo.
 * Il riferimento su `globalThis` sopravvive ai reload in sviluppo, dove il
 * modulo viene reimportato creando altrimenti un nuovo client.
 */

/**
 * Supabase espone il pooler in modalità *transaction* sulla porta 6543.
 * In quella modalità i prepared statement con nome fisso (`s0`, `s1`, …)
 * vengono riusati su connessioni diverse e Postgres risponde
 * `26000 invalid_sql_statement_name` ("prepared statement already exists"):
 * l'API va in 500 in modo intermittente. `pgbouncer=true` disattiva la
 * cache dei prepared statement, come da documentazione Prisma/Supabase.
 *
 * Lo aggiungiamo qui, oltre che nella URL del servizio, così un ambiente
 * con la stringa di connessione incompleta non resta rotto.
 */
function datasourceUrl(): string | undefined {
  const raw = process.env.DATABASE_URL;
  if (!raw) return undefined;
  try {
    const url = new URL(raw);
    const isTransactionPooler =
      url.port === "6543" || url.hostname.includes("pooler.supabase");
    if (isTransactionPooler && !url.searchParams.has("pgbouncer")) {
      url.searchParams.set("pgbouncer", "true");
    }
    return url.toString();
  } catch {
    // Stringa non standard: la passiamo invariata a Prisma.
    return raw;
  }
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ?? new PrismaClient({ datasourceUrl: datasourceUrl() });

globalForPrisma.prisma = prisma;
