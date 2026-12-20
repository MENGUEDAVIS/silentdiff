import type { ReactNode } from "react";
import styles from "./AccountSettings.module.css";
const icons = {
  account:
    "M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2",
  alerts: "M18 9a6 6 0 0 0-12 0c0 6-3 6-3 8h18c0-2-3-2-3-8 M10 21q2 1.5 4 0",
  security: "M12 2 4 5v6q0 7 8 11 8-4 8-11V5Z M9 12l2 2 4-5",
  tips: "M8 18h8m-6 3h4M8 15c0-2-3-3-3-7a7 7 0 0 1 14 0c0 4-3 5-3 7Z",
  privacy: "M4 11h16v10H4Z M7 11V7a5 5 0 0 1 10 0v4 M12 15v2",
  install: "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  reading:
    "M3 6h5m4 0h9M3 18h9m4 0h5M8 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0M12 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
};
export function SettingsGroup({
  kind,
  title,
  value,
  children,
}: {
  kind: keyof typeof icons;
  title: string;
  value?: string;
  children: ReactNode;
}) {
  return (
    <details className={styles.group} data-setting={kind}>
      <summary>
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d={icons[kind]} />
        </svg>
        <span>{title}</span>
        {value && <small>{value}</small>}
      </summary>
      <div className={styles.content}>{children}</div>
    </details>
  );
}
