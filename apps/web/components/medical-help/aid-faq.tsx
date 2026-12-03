import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@workspace/ui/components/accordion"
import { Card, CardContent } from "@workspace/ui/components/card"

import { SectionHeading } from "@/components/home/section-heading"
import { AID_FAQS } from "@/lib/medical-help-content"

export function AidFaq() {
  return (
    <section aria-labelledby="aid-faq-title" className="border-t bg-blush">
      <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6 lg:py-20">
        <SectionHeading
          id="aid-faq-title"
          eyebrow="FAQs"
          title="Medical Aid FAQs"
          align="center"
        />
        <Card className="mt-8">
          <CardContent>
            <Accordion type="single" collapsible defaultValue="faq-0">
              {AID_FAQS.map((faq, index) => (
                <AccordionItem key={faq.question} value={`faq-${index}`}>
                  <AccordionTrigger className="py-4 text-base font-semibold hover:no-underline">
                    {faq.question}
                  </AccordionTrigger>
                  <AccordionContent className="pb-4 text-muted-foreground">
                    {faq.answer}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </CardContent>
        </Card>
      </div>
    </section>
  )
}
