import type { Metadata } from "next";
import { AcceptTeamInvitationForm } from "@/features/auth/components/AcceptTeamInvitationForm";

export const metadata: Metadata = {
  title: "Accept invitation | PulseLIMS",
  description: "Securely accept an invitation to join a laboratory LabSpace.",
};

interface AcceptInvitationPageProps {
  searchParams: Promise<{
    lab_id?: string | string[];
    email?: string | string[];
  }>;
}

export default async function AcceptInvitationPage({
  searchParams,
}: AcceptInvitationPageProps) {
  const params = await searchParams;
  const labId = Array.isArray(params.lab_id) ? params.lab_id[0] : params.lab_id;
  const email = Array.isArray(params.email) ? params.email[0] : params.email;

  return <AcceptTeamInvitationForm labId={labId ?? ""} email={email ?? ""} />;
}
