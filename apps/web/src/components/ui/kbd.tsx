import * as React from "react"
import { cn } from "cn"

function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd"
      className={cn("inline-flex h-5 min-w-5 items-center justify-center border border-border bg-muted px-1.5 font-mono text-[10px] text-foreground", className)}
      {...props}
    />
  )
}

export { Kbd }
