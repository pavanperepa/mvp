"use client";

import { MotionConfig } from "motion/react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}>
      <TooltipPrimitive.Provider delayDuration={260} skipDelayDuration={80}>
        {children}
      </TooltipPrimitive.Provider>
    </MotionConfig>
  );
}
