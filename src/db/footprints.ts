import type { DbQueryClient } from "./pool";

type Selection = { revision: string; products: string[]; savedAt: Date };

export class SavedFootprints {
  constructor(private db: DbQueryClient) {}
  async get(user: string) {
    return (
      (
        await this.db.query<Selection>(
          'SELECT revision,products,saved_at AS "savedAt" FROM saved_footprints WHERE user_id=$1',
          [user],
        )
      ).rows[0] ?? null
    );
  }
  async save(
    user: string,
    revision: string | null,
    products: readonly string[],
  ) {
    const result =
      revision === null
        ? await this.db.query<Selection>(
            `INSERT INTO saved_footprints(user_id,products) VALUES ($1,$2)
   ON CONFLICT(user_id) DO NOTHING RETURNING products,revision,saved_at AS "savedAt"`,
            [user, products],
          )
        : await this.db.query<Selection>(
            `UPDATE saved_footprints SET products=$2,revision=gen_random_uuid(),saved_at=now()
    WHERE user_id=$1 AND revision=$3 RETURNING products,revision,saved_at AS "savedAt"`,
            [user, products, revision],
          );
    return result.rows[0] ?? null;
  }
  async remove(user: string, revision: string) {
    return (
      (
        await this.db.query(
          "DELETE FROM saved_footprints WHERE user_id=$1 AND revision=$2",
          [user, revision],
        )
      ).rowCount === 1
    );
  }
}
