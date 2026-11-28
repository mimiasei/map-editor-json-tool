// ─── Map Grid — a label whose description shows on hover ─────────────────────
// Shared by the brush settings and the grid settings popover. The dotted underline is the hover affordance, since nothing else says the
// label is interactive. The tooltip sits above the settings popover (z-[1100]) and the minimap (z-[1000]).

import type { ReactNode } from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { Label } from '@/components/ui/label'

export default function LabelWithTooltip({ htmlFor, tooltip, children }: { htmlFor?: string; tooltip: string; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Label
          htmlFor={htmlFor}
          className="text-xs cursor-help underline decoration-dotted decoration-muted-foreground/50 underline-offset-2"
        >
          {children}
        </Label>
      </TooltipTrigger>
      <TooltipContent side="top" className="z-[1300] max-w-56 text-xs">
        {tooltip}
      </TooltipContent>
    </Tooltip>
  )
}
