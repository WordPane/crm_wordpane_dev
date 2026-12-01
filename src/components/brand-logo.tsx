import { brandAssetUrl, DEFAULT_BRAND, type BrandConfig } from "@/lib/brand/config";
import { cn } from "@/lib/utils";

/** Versão com texto escuro do logo padrão, para o tema claro. */
const DEFAULT_LOGO_ON_LIGHT = "/brand/logo-dark.png";

/**
 * Logo da marca nos dois temas. Os logos são feitos para fundo escuro
 * (texto claro): no tema claro o padrão usa a versão de texto escuro e
 * logos personalizados recebem inversão de luminosidade mantendo o matiz.
 */
export function BrandLogo({
  brand,
  className,
}: {
  brand: BrandConfig;
  className?: string;
}) {
  const src = brandAssetUrl(brand, "logo");
  const isDefault = brand.logoUrl === DEFAULT_BRAND.logoUrl;
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={isDefault ? DEFAULT_LOGO_ON_LIGHT : src}
        alt={brand.appName}
        className={cn(
          "w-auto dark:hidden",
          !isDefault && "[filter:invert(1)_hue-rotate(180deg)]",
          className,
        )}
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={brand.appName}
        className={cn("hidden w-auto dark:block", className)}
      />
    </>
  );
}
