import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PublicLeadForm } from "@/components/leads/public-lead-form";
import { brandAssetUrl } from "@/lib/brand/config";
import { getBranding } from "@/lib/brand/settings";
import { getLeadCaptureSettings, tokenMatches } from "@/lib/leads/settings";
import { listDealServiceOptions } from "@/lib/queries/deals";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Fale com a gente" };

const TRACKING_PARAMS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "page",
];

/**
 * Formulário de contato pronto (público). Pode ser aberto como link ou
 * embutido no site via <iframe> com ?embed=1 (sem logo e fundo).
 */
export default async function PublicLeadFormPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ token }, query, settings] = await Promise.all([
    params,
    searchParams,
    getLeadCaptureSettings(),
  ]);
  if (!settings.enabled || !tokenMatches(settings.token, token)) notFound();

  const [brand, services] = await Promise.all([
    getBranding(),
    settings.showServices ? listDealServiceOptions() : Promise.resolve([]),
  ]);
  const embed = query.embed === "1";
  const tracking: Record<string, string> = {};
  for (const key of TRACKING_PARAMS) {
    const value = query[key];
    if (typeof value === "string" && value) tracking[key] = value.slice(0, 500);
  }

  return (
    <main className={cn("min-h-screen px-4", embed ? "py-4" : "hero-glow py-10")}>
      <div className="mx-auto max-w-lg space-y-6">
        {!embed && (
          <div className="flex justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={brandAssetUrl(brand, "logo")}
              alt={brand.appName}
              className="h-8 w-auto"
            />
          </div>
        )}
        <div className={cn("space-y-5", !embed && "rounded-2xl bg-card p-6 ring-1 ring-foreground/10 sm:p-8")}>
          <div className="space-y-1">
            <h1 className="text-2xl font-extrabold">{settings.formTitle}</h1>
            {settings.formIntro && (
              <p className="text-sm text-muted-foreground">{settings.formIntro}</p>
            )}
          </div>
          <PublicLeadForm
            token={token}
            services={services.map((s) => s.name)}
            tracking={tracking}
          />
        </div>
      </div>
    </main>
  );
}
