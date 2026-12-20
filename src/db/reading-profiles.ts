import { WeeklyTipsStore } from "./weekly-tips";
import type { DbQueryClient } from "./pool";
import {
  emptyProfile,
  hasProfile,
  readingProfileSchema,
  type ReadingProfile,
} from "@/domain/reading-profile";

export class ReadingProfiles {
  readonly weeklyTips: WeeklyTipsStore;
  constructor(private readonly db: DbQueryClient) {
    this.weeklyTips = new WeeklyTipsStore(db);
  }
  async get(userId: string) {
    const result = await this.db.query<{ preferences: unknown }>(
      "SELECT preferences FROM reading_profiles p JOIN users u ON u.id=p.user_id WHERE u.id=$1 AND u.role='user' AND u.status='active'",
      [userId],
    );
    return readingProfileSchema.parse(
      result.rows[0]?.preferences ?? emptyProfile,
    );
  }
  async set(userId: string, value: ReadingProfile) {
    const profile = readingProfileSchema.parse(value);
    if (!hasProfile(profile)) {
      await this.db.query("DELETE FROM reading_profiles WHERE user_id=$1", [
        userId,
      ]);
      return;
    }
    const result = await this.db.query(
      `INSERT INTO reading_profiles(user_id,preferences)
       SELECT id,$2 FROM users WHERE id=$1 AND role='user' AND status='active'
       ON CONFLICT(user_id) DO UPDATE SET preferences=excluded.preferences`,
      [userId, JSON.stringify(profile)],
    );
    if (result.rowCount !== 1) throw new Error("Reading profile unavailable");
  }
}
