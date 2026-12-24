import { MarketingFaqPage, generateFaqMetadata } from "@/components/marketing/faq-page";

export const generateMetadata = generateFaqMetadata;

type Props = {
  params: Promise<{ lang: string }>;
};

export default function FaqPage({ params }: Props) {
  return <MarketingFaqPage params={params} />;
}
