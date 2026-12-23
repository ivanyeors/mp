"use client";

import type { ReactNode } from "react";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

export type PageFaqListItem = {
  id: string;
  slug: string;
  question: string;
  answer: ReactNode;
};

export function PageFaqList({ items }: { items: PageFaqListItem[] }) {
  return (
    <Accordion type="single" collapsible className="w-full">
      {items.map((item) => (
        <AccordionItem key={item.id} value={item.slug} id={item.slug}>
          <AccordionTrigger className="text-base font-medium hover:no-underline">
            {item.question}
          </AccordionTrigger>
          <AccordionContent forceMount>{item.answer}</AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}
