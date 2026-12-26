import type { Metadata } from "next";
import { StatesView } from "@/components/states/StatesView";

export const metadata: Metadata = {
  title: "System states",
};

export default function StatesPage() {
  return <StatesView />;
}
