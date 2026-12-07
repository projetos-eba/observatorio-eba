import type { ComponentPropsWithoutRef, CSSProperties } from "react";

type AccentSurfaceProps = ComponentPropsWithoutRef<"section"> & {
  artwork?: string;
  tone?: "quiet";
  variant?: "wave";
};

export const accentWaves = "/hoje/pulso-ondas.webp";

export function AccentSurface({ artwork, children, tone, variant, ...props }: AccentSurfaceProps) {
  const image = artwork ?? (variant === "wave" ? accentWaves : undefined);
  return <section {...props} data-eba-surface="accent" data-eba-tone={tone}
    data-eba-lighting={image ? "artwork" : undefined} data-eba-accent-variant={variant}>
    {image && <span
      aria-hidden="true"
      className="eba-accent-art"
      style={{ "--eba-accent-art": `url("${image}")` } as CSSProperties}
    />}
    {children}
  </section>;
}
