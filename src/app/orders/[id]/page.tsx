import type { Metadata } from "next";
import { OrderTrackingView } from "@/components/orders/OrderTrackingView";

interface OrderPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ placed?: string | string[] }>;
}

export async function generateMetadata({ params }: OrderPageProps): Promise<Metadata> {
  const { id } = await params;
  return { title: `Order #${id}` };
}

export default async function OrderTrackingPage({ params, searchParams }: OrderPageProps) {
  const { id } = await params;
  const query = await searchParams;
  const placedValue = Array.isArray(query.placed) ? query.placed[0] : query.placed;
  const orderId = decodeURIComponent(id);

  return <OrderTrackingView key={orderId} orderId={orderId} justPlaced={placedValue === "1"} />;
}
