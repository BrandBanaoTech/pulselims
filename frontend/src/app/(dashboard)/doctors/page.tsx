import { redirect } from "next/navigation";

export default function ReferringDoctorsRedirect() {
  redirect("/settings?tab=doctors");
}
