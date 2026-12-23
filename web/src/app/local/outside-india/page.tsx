import { redirect } from "next/navigation";

/** Outside-India discovery lives on npm run scan + ATS & careers tab. */
export default function LocalOutsideIndiaRedirect() {
  redirect("/local/careers");
}