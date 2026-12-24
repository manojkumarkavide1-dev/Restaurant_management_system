import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { QrCode } from "lucide-react";
import { demoStore } from "@/services/demoStore";
import { isSupabaseConfigured, supabase } from "@/services/supabase";
import { MenuCatalog } from "@/features/customer/MenuCatalog";
import { Badge } from "@/components/ui/badge";

export function QrMenuPage() {
  const { token } = useParams<{ token?: string }>();

  const { data: table } = useQuery({
    queryKey: ["table_qr", token],
    enabled: Boolean(token),
    queryFn: async () => {
      if (!isSupabaseConfigured) {
        return demoStore.tables.find((t) => t.qr_token === token) ?? null;
      }
      const { data } = await supabase
        .from("restaurant_tables")
        .select("table_number, capacity")
        .eq("qr_token", token!)
        .maybeSingle();
      return data;
    },
  });

  return (
    <div className="container py-8 space-y-6">
      {table && (
        <div className="flex items-center gap-3 rounded-xl border bg-accent/50 p-4">
          <QrCode className="h-6 w-6 text-primary" />
          <div>
            <div className="flex items-center gap-2 font-bold">
              <span>Welcome to Table {table.table_number}</span>
              <Badge variant="outline">QR Digital Menu</Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Browse live dishes, filter Veg / Non-Veg / Egg, and order directly from your table.
            </p>
          </div>
        </div>
      )}
      <MenuCatalog />
    </div>
  );
}
