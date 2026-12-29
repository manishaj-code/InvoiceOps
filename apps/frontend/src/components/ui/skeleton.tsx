import { cn } from "cn"

/** A grey placeholder bar. Motion is switched off globally for reduced-motion users (index.css). */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("animate-pulse rounded-md bg-border/70", className)}
      {...props}
    />
  )
}

export { Skeleton }
