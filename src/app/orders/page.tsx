import type { Metadata } from "next";
import { OrdersHistoryView } from "@/components/orders/OrdersHistoryView";

export const metadata: Metadata = {
  title: "Orders",
};

export default function OrdersPage() {
  return <OrdersHistoryView />;
}
