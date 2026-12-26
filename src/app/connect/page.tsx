import type { Metadata } from "next";
import { ConnectView } from "@/components/connect/ConnectView";

export const metadata: Metadata = {
  title: "Connect your assistant",
};

export default function ConnectPage() {
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  return <ConnectView serverUrl={`${base}/mcp`} />;
}
