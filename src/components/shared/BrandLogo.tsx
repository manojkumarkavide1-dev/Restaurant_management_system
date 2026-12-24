import { UtensilsCrossed } from "lucide-react";
import { useBranding } from "@/context/BrandingContext";

export function BrandLogo({
  size = "md",
  showTagline = false,
}: {
  size?: "sm" | "md" | "lg";
  showTagline?: boolean;
}) {
  const { settings } = useBranding();

  const imgClass =
    size === "sm" ? "h-8 w-8" : size === "lg" ? "h-12 w-12" : "h-10 w-10";
  const textClass =
    size === "sm" ? "text-base" : size === "lg" ? "text-2xl" : "text-lg";

  return (
    <div className="flex items-center gap-3">
      {settings.logo_url ? (
        <img
          src={settings.logo_url}
          alt={settings.name}
          className={`${imgClass} rounded-xl object-cover shadow-sm border`}
        />
      ) : (
        <div
          className={`${imgClass} flex items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm`}
        >
          <UtensilsCrossed className="h-5 w-5" />
        </div>
      )}
      <div className="min-w-0">
        <div className={`truncate font-bold tracking-tight ${textClass}`}>
          {settings.name}
        </div>
        {showTagline && (
          <p className="truncate text-xs text-muted-foreground">{settings.tagline}</p>
        )}
      </div>
    </div>
  );
}
