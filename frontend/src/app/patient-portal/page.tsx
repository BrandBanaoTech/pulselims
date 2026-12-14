import { notFound, redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default function PatientPortalRedirect() {
  const portalUrl =
    process.env.PATIENT_PORTAL_URL ||
    (process.env.NODE_ENV === "development" ? "http://localhost:3001" : null);

  if (!portalUrl) {
    notFound();
  }

  redirect(portalUrl);
}
