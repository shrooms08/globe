// A shape standing in for content on its way, at the content's size (motionGroups: "Loading and empty"). For cream panels.
import { theme } from "@/theme";

export default function Skeleton({ className }: { className: string }) {
  return <div aria-hidden="true" data-testid="skeleton" className={`skeleton ${className}`} style={{ ["--bone" as string]: theme.surface.softButton, ["--shine" as string]: theme.surface.softButtonShine }} />;
}
