import type { CompanyIcon } from "@/data/popular-sources";

// The adjacent company name or domain already labels the image.
export function CompanyLogo({
  icon,
  name,
  size = 24,
}: {
  icon: CompanyIcon | undefined;
  name?: string;
  size?: number;
}) {
  if (!icon || icon.logoUrl === "/logo.png") {
    return name ? (
      <span
        aria-hidden="true"
        className="badge badge-blue"
        style={{ flexShrink: 0, whiteSpace: "nowrap" }}
      >
        {name.slice(0, 2).toUpperCase()}
      </span>
    ) : null;
  }

  return (
    <img
      src={icon.logoUrl}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      className={icon.invertInDark ? "logo-invert-dark" : undefined}
      style={{ objectFit: "contain", flexShrink: 0, verticalAlign: "middle" }}
    />
  );
}
