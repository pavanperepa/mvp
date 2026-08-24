"use client";

import * as SelectPrimitive from "@radix-ui/react-select";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import type { ComponentProps } from "react";

export function Select(props: ComponentProps<typeof SelectPrimitive.Root>) {
  return <SelectPrimitive.Root {...props} />;
}

export function SelectValue(props: ComponentProps<typeof SelectPrimitive.Value>) {
  return <SelectPrimitive.Value {...props} />;
}

export function SelectTrigger({ className = "", children, ...props }: ComponentProps<typeof SelectPrimitive.Trigger>) {
  return (
    <SelectPrimitive.Trigger
      className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-[#d8e0ec] bg-white px-3.5 text-left text-sm font-semibold text-[#263b5c] shadow-[0_1px_2px_rgba(20,33,58,0.03)] outline-none transition hover:border-[#bac7d9] focus:border-[#6c8cf0] focus:ring-4 focus:ring-[#2855d9]/10 data-[placeholder]:text-[#8a96a8] ${className}`}
      {...props}
    >
      <span className="min-w-0 flex-1 truncate">{children}</span>
      <SelectPrimitive.Icon asChild><ChevronDown className="shrink-0 text-[#7d899b]" size={15} /></SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

export function SelectContent({ className = "", children, position = "popper", ...props }: ComponentProps<typeof SelectPrimitive.Content>) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        position={position}
        sideOffset={6}
        className={`z-50 max-h-[min(360px,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-xl border border-[#dce3ed] bg-white p-1.5 text-[#263b5c] shadow-[0_20px_55px_rgba(20,33,58,0.18)] data-[state=open]:animate-[select-in_140ms_ease-out] ${className}`}
        {...props}
      >
        <SelectPrimitive.ScrollUpButton className="flex h-7 items-center justify-center text-[#7a8698]"><ChevronUp size={14} /></SelectPrimitive.ScrollUpButton>
        <SelectPrimitive.Viewport className="max-h-80">{children}</SelectPrimitive.Viewport>
        <SelectPrimitive.ScrollDownButton className="flex h-7 items-center justify-center text-[#7a8698]"><ChevronDown size={14} /></SelectPrimitive.ScrollDownButton>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  );
}

export function SelectItem({ className = "", children, ...props }: ComponentProps<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item
      className={`relative flex cursor-default select-none items-center rounded-lg py-2.5 pl-9 pr-3 text-sm font-semibold outline-none transition data-[disabled]:pointer-events-none data-[highlighted]:bg-[#eef3ff] data-[highlighted]:text-[#2148bd] ${className}`}
      {...props}
    >
      <span className="absolute left-3 grid h-4 w-4 place-items-center text-[#2855d9]">
        <SelectPrimitive.ItemIndicator><Check size={14} strokeWidth={2.6} /></SelectPrimitive.ItemIndicator>
      </span>
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    </SelectPrimitive.Item>
  );
}
