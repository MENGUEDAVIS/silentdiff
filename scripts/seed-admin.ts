import { readFileSync } from "node:fs";
import { z } from "zod";
import { loadConfig } from "@/config";
import { hashPassword } from "@/application/passwords";
import { createDbPool } from "@/db/pool";
import { PostgresRepository } from "@/db/repository";

const SeedAdminOptionsSchema = z.object({
  email: z.string().trim().email("A valid admin email is required (--email)"),
  password: z.string().min(10, "Admin password must be at least 10 characters"),
  displayName: z.string().trim().min(1).max(120).default("Instance Operator"),
  databaseUrl: z.string().trim().min(1),
  updateExisting: z.boolean().default(false),
});

export type SeedAdminOptions = z.input<typeof SeedAdminOptionsSchema>;

export interface SeedAdminResult {
  readonly action: "created" | "updated" | "unchanged";
  readonly adminId: string;
  readonly email: string;
  readonly displayName: string;
}

export function parseSeedAdminArgs(
  argv: readonly string[],
  defaultDatabaseUrl: string,
): SeedAdminOptions {
  let email = "";
  let password = "";
  let displayName = "Instance Operator";
  let databaseUrl = defaultDatabaseUrl;
  let updateExisting = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg) continue;

    if (arg === "--update") {
      updateExisting = true;
      continue;
    }

    const eqIndex = arg.indexOf("=");
    const flag = eqIndex >= 0 ? arg.slice(0, eqIndex) : arg;
    const inlineValue = eqIndex >= 0 ? arg.slice(eqIndex + 1) : undefined;
    const nextValue = inlineValue ?? argv[i + 1];

    const consumeNext = inlineValue === undefined;

    switch (flag) {
      case "--password-stdin":
        password = readFileSync(0, "utf8").replace(/\r?\n$/, "");
        break;
      case "--email":
        if (nextValue !== undefined) {
          email = nextValue;
          if (consumeNext) i += 1;
        }
        break;
      case "--password":
        if (nextValue !== undefined) {
          password = nextValue;
          if (consumeNext) i += 1;
        }
        break;
      case "--display-name":
        if (nextValue !== undefined) {
          displayName = nextValue;
          if (consumeNext) i += 1;
        }
        break;
      case "--database-url":
        if (nextValue !== undefined) {
          databaseUrl = nextValue;
          if (consumeNext) i += 1;
        }
        break;
      default:
        break;
    }
  }

  return {
    email,
    password,
    displayName,
    databaseUrl,
    updateExisting,
  };
}

export async function seedAdmin(
  options: SeedAdminOptions,
): Promise<SeedAdminResult> {
  const parsed = SeedAdminOptionsSchema.safeParse(options);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "args"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid seed-admin arguments: ${details}`);
  }

  const { email, password, displayName, databaseUrl, updateExisting } =
    parsed.data;
  const pool = createDbPool(databaseUrl, { max: 2 });

  try {
    const repo = new PostgresRepository(pool);
    const existing = await repo.findAdminByEmail(email);

    if (existing) {
      if (!updateExisting) {
        return {
          action: "unchanged",
          adminId: existing.id,
          email: existing.email,
          displayName: existing.displayName,
        };
      }

      const updated = await repo.updateAdminProfile({
        adminId: existing.id,
        displayName,
        passwordHash: hashPassword(password),
      });
      if (!updated) {
        throw new Error(`Admin ${existing.id} vanished during update.`);
      }
      return {
        action: "updated",
        adminId: updated.id,
        email: updated.email,
        displayName: updated.displayName,
      };
    }

    const created = await repo.createAdmin({
      email,
      displayName,
      passwordHash: hashPassword(password),
    });

    return {
      action: "created",
      adminId: created.id,
      email: created.email,
      displayName: created.displayName,
    };
  } finally {
    await pool.end();
  }
}

function printUsage(): void {
  console.error(
    [
      "Usage: tsx scripts/seed-admin.ts --email <admin@example.com> --password-stdin [--display-name <name>] [--database-url <url>] [--update]",
      "Reads default DATABASE_URL via loadConfig() from src/config.",
    ].join("\n"),
  );
}

if (require.main === module) {
  const cfg = loadConfig();
  const options = parseSeedAdminArgs(process.argv.slice(2), cfg.databaseUrl);

  seedAdmin(options)
    .then((result) => {
      console.log(`Admin ${result.action}.`);
    })
    .catch((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`seed-admin failed: ${message}`);
      printUsage();
      process.exit(1);
    });
}
