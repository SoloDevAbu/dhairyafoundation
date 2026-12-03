import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@workspace/ui/components/accordion"
import { Card, CardContent } from "@workspace/ui/components/card"

import { SectionHeading } from "@/components/home/section-heading"
import { DONATE_FAQS } from "@/lib/donate-content"

export function DonateFaq() {
  return (
    <section
      aria-labelledby="donate-faq-title"
      className="border-t bg-background"
    >
      <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6 lg:py-20">
        <SectionHeading
          id="donate-faq-title"
          eyebrow="FAQs"
          title="Questions About Donating"
          align="center"
        />
        <Card className="mt-8">
          <CardContent>
            <Accordion type="single" collapsible defaultValue="faq-0">
              {DONATE_FAQS.map((faq, index) => (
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
