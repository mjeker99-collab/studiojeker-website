import type { Metadata } from "next";
import { SiteChrome } from "@/components/layout/SiteChrome";
import { SimpleContentPage } from "@/components/pages/SimpleContentPage";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  locale: "en",
  pathname: "/datenschutz",
  title: "Privacy | Studiojeker",
  description: "Privacy policy of Studiojeker.",
  noindex: true,
});

export default function EnglishDatenschutzPage() {
  return (
    <SiteChrome locale="en">
      <SimpleContentPage
        label="Legal"
        title="Privacy"
        body={[
          "The full privacy policy will follow with approved legal copy.",
          "Until then, this website only processes data you deliberately submit.",
          "Our contact forms use Cloudflare Turnstile to block spam. When you approach a form, technical data such as your IP address and browser details are sent to Cloudflare, Inc. (USA). Cloudflare does not receive the content of your message from us.",
        ]}
      />
    </SiteChrome>
  );
}
