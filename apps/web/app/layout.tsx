import type { ReactNode } from "react";
import Link from "next/link";
import { getSessionToken } from "./lib/airlock";
import "./globals.css";

const navigation = [
  { href: "/", label: "Overview" },
  { href: "/plans", label: "Plans" },
  { href: "/approvals", label: "Approvals" },
  { href: "/audit", label: "Audit" },
  { href: "/connectors", label: "Connectors" },
  { href: "/policies", label: "Policies" },
  { href: "/settings/security", label: "Security" },
];

export default async function RootLayout({ children }: { children: ReactNode }) {
  const sessionToken = await getSessionToken();

  return (
    <html lang="en">
      <body>
        <div className="app-frame">
          <aside className="sidebar">
            <div className="brand">
              <div className="eyebrow">Airlock</div>
              <h1>Trust Layer</h1>
              <p className="muted">Safety console for agent actions in real systems.</p>
            </div>
            <nav className="nav">
              {navigation.map((item) => (
                <Link key={item.href} href={item.href} className="nav-link">
                  {item.label}
                </Link>
              ))}
            </nav>
            <div className="session-badge">{sessionToken ? "Passkey Session Active" : "Service Console Mode"}</div>
          </aside>
          <div className="content">{children}</div>
        </div>
      </body>
    </html>
  );
}
