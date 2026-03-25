import type { PropsWithChildren } from "react";

export function StatusChip({
  tone,
  children,
}: PropsWithChildren<{ tone: "safe" | "warn" | "danger" | "neutral" }>) {
  const background =
    tone === "safe"
      ? "rgba(78, 194, 166, 0.14)"
      : tone === "warn"
        ? "rgba(245, 185, 66, 0.16)"
        : tone === "danger"
          ? "rgba(255, 110, 91, 0.16)"
          : "rgba(149, 166, 184, 0.16)";

  const color =
    tone === "safe"
      ? "#4ec2a6"
      : tone === "warn"
        ? "#f5b942"
        : tone === "danger"
          ? "#ff6e5b"
          : "#95a6b8";

  return (
    <span
      style={{
        display: "inline-flex",
        padding: "4px 10px",
        borderRadius: 999,
        background,
        color,
        fontSize: 12,
        fontWeight: 600,
      }}
    >
      {children}
    </span>
  );
}
