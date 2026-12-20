import { redirect } from "next/navigation";

export default function TestDictionaryRedirect() {
  redirect("/settings?tab=tests");
}
