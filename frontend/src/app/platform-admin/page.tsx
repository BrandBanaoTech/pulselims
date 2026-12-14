import { headers } from "next/headers";
import { notFound } from "next/navigation";
import PlatformBillingAdmin from "@/components/admin/PlatformBillingAdmin";

export const dynamic = "force-dynamic";

export default async function PlatformAdminPage() {
  const host = (await headers()).get("host") ?? "";
  const hostname = host.startsWith("[") ? host.slice(1, host.indexOf("]")) : host.split(":")[0];
  if (
    process.env.NODE_ENV === "production"
    || process.env.ADMIN_PORTAL_LOCAL_ONLY !== "true"
    || !["localhost", "127.0.0.1", "::1"].includes(hostname)
  ) notFound();
  return <PlatformBillingAdmin />;
}
