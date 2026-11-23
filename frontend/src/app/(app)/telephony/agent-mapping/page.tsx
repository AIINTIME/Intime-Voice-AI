import { redirect } from "next/navigation";

// Agent mapping now lives inside each phone number's detail view.
export default function AgentMappingPage() {
  redirect("/telephony/phone-numbers");
}
