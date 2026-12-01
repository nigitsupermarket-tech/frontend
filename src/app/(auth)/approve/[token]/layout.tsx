// Server layout so the token page can set metadata (the page itself is a client component).
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Review request",
  robots: { index: false, follow: false },
  referrer: "no-referrer", // never leak the token in a Referer header
};

export default function ApproveLayout({ children }: { children: React.ReactNode }) {
  return children;
}
