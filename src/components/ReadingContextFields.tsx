import { contextKey, type ReadingProfile } from "@/domain/reading-profile";
import { profileCopy, profileLabels } from "@/i18n/reading-profile";
import type { Locale } from "@/i18n/messages";

export function ReadingContextFields({
  profile,
  locale,
}: {
  profile?: ReadingProfile;
  locale: Locale;
}) {
  if (!profile?.country && !profile?.activity) return null;
  const labels = profileLabels(profile, locale);
  const copy = profileCopy[locale];
  return (
    <div className="profile-use">
      {labels.country && (
        <label className="bya-check" key={profile.country}>
          <input
            type="checkbox"
            name="readingCountry"
            value={profile.country}
            defaultChecked
          />
          <span>
            {copy.country} · <strong>{labels.country}</strong>
          </span>
        </label>
      )}
      {labels.activity && (
        <label className="bya-check" key={contextKey(profile)}>
          <input
            type="checkbox"
            name="readingProfile"
            value={contextKey(profile)}
          />
          <span>
            {copy.activity} · <strong>{labels.activity}</strong>
          </span>
        </label>
      )}
      <small>
        {labels.country &&
          (locale === "fr"
            ? "Le pays indiqué dans votre question a priorité. "
            : "A country named in your question takes priority. ")}
        {locale === "fr"
          ? "Amazon Bedrock peut recevoir les informations cochées pour cette lecture."
          : "Amazon Bedrock may receive the details you select for this reading."}
      </small>
    </div>
  );
}
