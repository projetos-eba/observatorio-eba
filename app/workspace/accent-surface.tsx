import type { ComponentPropsWithoutRef, CSSProperties } from "react";

type AccentSurfaceProps = ComponentPropsWithoutRef<"section"> & {
  artwork?: string;
};

export function AccentSurface({ artwork, children, ...props }: AccentSurfaceProps) {
  return <section {...props} data-eba-surface="accent" data-eba-lighting={artwork ? "artwork" : undefined}>
    {artwork && <span
      aria-hidden="true"
      className="eba-accent-art"
      style={{ "--eba-accent-art": `url("${artwork}")` } as CSSProperties}
    />}
    {children}
  </section>;
}
