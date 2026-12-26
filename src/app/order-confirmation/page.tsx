import type { Metadata } from "next";
import { OrderConfirmationShowcase } from "@/components/confirmation/OrderConfirmationShowcase";

export const metadata: Metadata = {
  title: "Confirm your order",
};

export default function OrderConfirmationPage() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full max-w-[1440px] flex-1 px-md py-2xl md:px-2xl"
    >
      <OrderConfirmationShowcase />
    </main>
  );
}
