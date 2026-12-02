import { LegalPage } from "../components/LegalPage";
import { TERMS } from "../lib/legal";

export default function Terms() {
  return <LegalPage title="Terms of use" sections={TERMS} other={{ label: "privacy policy", href: "/privacy" }} />;
}
