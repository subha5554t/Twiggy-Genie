import type { Metadata } from "next";
import { GenieView } from "@/components/genie/GenieView";

export const metadata: Metadata = {
  title: "Genie",
};

export default function GeniePage() {
  return <GenieView />;
}
