import { CustomerLocatorClient } from "@/components/public/CustomerLocatorClient";
import { getPublicActiveCarts } from "@/lib/public-carts";

export const dynamic = "force-dynamic";

export default async function CariJozoPage() {
  const initialCarts = await getPublicActiveCarts();

  return (
    <CustomerLocatorClient
      initialCarts={initialCarts}
      initialUpdatedAt={new Date().toISOString()}
    />
  );
}
