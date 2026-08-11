import type { DetailsHTMLAttributes, HTMLAttributes, ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "../../lib/utils";

export function AccordionItem({ className, ...props }: DetailsHTMLAttributes<HTMLDetailsElement>) {
  return <details className={cn("accordion-item", className)} {...props} />;
}

export function AccordionTrigger({ children, className, ...props }: HTMLAttributes<HTMLElement> & { children: ReactNode }) {
  return <summary className={cn("accordion-trigger", className)} {...props}>{children}<ChevronDown className="accordion-chevron" size={18} /></summary>;
}

export function AccordionContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("accordion-content", className)} {...props} />;
}
