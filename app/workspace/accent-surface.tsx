import type { ComponentPropsWithoutRef, CSSProperties } from "react";

type AccentSurfaceProps = ComponentPropsWithoutRef<"section"> & {
  artwork?: string;
  tone?: "quiet";
};

export const accentWaves = "/hoje/pulso-ondas.webp";

export function AccentSurface({ artwork, children, tone, ...props }: AccentSurfaceProps) {
  return <section {...props} data-eba-surface="accent" data-eba-tone={tone} data-eba-lighting={artwork ? "artwork" : undefined}>
    {artwork && <span
      aria-hidden="true"
      className="eba-accent-art"
      style={{ "--eba-accent-art": `url("${artwork}")` } as CSSProperties}
    />}
    {children}
  </section>;
}
