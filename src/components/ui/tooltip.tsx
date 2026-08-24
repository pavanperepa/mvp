"use client";

import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import type { ComponentProps } from "react";

export function Tooltip(props: ComponentProps<typeof TooltipPrimitive.Root>) {
  return <TooltipPrimitive.Root {...props} />;
}

export function TooltipTrigger(props: ComponentProps<typeof TooltipPrimitive.Trigger>) {
  return <TooltipPrimitive.Trigger {...props} />;
}

export function TooltipContent({ className = "", sideOffset = 7, ...props }: ComponentProps<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        sideOffset={sideOffset}
        className={`z-[70] max-w-64 rounded-lg bg-[#14213a] px-3 py-2 text-xs font-semibold leading-5 text-white shadow-xl data-[state=delayed-open]:animate-[tooltip-in_140ms_ease-out] ${className}`}
        {...props}
      />
    </TooltipPrimitive.Portal>
  );
}
