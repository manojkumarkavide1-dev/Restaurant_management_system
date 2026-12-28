import { useCallback, useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { isSupabaseConfigured, supabase } from "@/services/supabase";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/utils/formatters";
import { useBranding } from "@/context/BrandingContext";

interface NotificationRow {
  id: string;
  title: string;
  message: string;
  link: string | null;
  is_read: boolean;
  created_at: string;
}

export function NotificationBell() {
  const { user, roles } = useAuth();
  const { settings } = useBranding();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationRow[]>([]);

  const rolesKey = roles.join(",");
  const loadNotifications = useCallback(async () => {
    if (!user || !isSupabaseConfigured) return;
    const { data } = await supabase
      .from("notifications")
      .select("id, title, message, link, is_read, created_at")
      .order("created_at", { ascending: false })
      .limit(15);

    if (data) setItems(data as NotificationRow[]);
  }, [user]);

  useEffect(() => {
    loadNotifications();
    if (!user || !isSupabaseConfigured) return;

    const channel = supabase
      .channel(`notifications-${user.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notifications" },
        () => {
          loadNotifications();
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "orders", filter: `customer_id=eq.${user.id}` },
        () => {
          loadNotifications();
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, rolesKey, loadNotifications]);

  if (!user) return null;

  const unreadCount = items.filter((n) => !n.is_read).length;

  const markRead = async (n: NotificationRow) => {
    if (!n.is_read) {
      await supabase.from("notifications").update({ is_read: true }).eq("id", n.id);
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
    }
    setOpen(false);
    if (n.link) navigate(n.link);
  };

  const markAllRead = async () => {
    const unreadIds = items.filter((n) => !n.is_read).map((n) => n.id);
    if (!unreadIds.length) return;
    await supabase.from("notifications").update({ is_read: true }).in("id", unreadIds);
    setItems((prev) => prev.map((x) => ({ ...x, is_read: true })));
  };

  const clearAll = async () => {
    const ids = items.map((n) => n.id);
    if (!ids.length) return;
    const { error } = await supabase.from("notifications").delete().in("id", ids);
    if (!error) {
      setItems([]);
    }
  };

  return (
    <div className="relative">
      <Button
        variant="ghost"
        size="icon"
        onClick={() => setOpen((v) => !v)}
        aria-label="Notifications"
        className="relative"
      >
        <Bell className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-white">
            {unreadCount}
          </span>
        )}
      </Button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 rounded-xl border bg-card p-3 shadow-xl">
          <div className="mb-2 flex items-center justify-between border-b pb-2">
            <span className="text-sm font-semibold">Notifications</span>
            <div className="flex items-center gap-3">
              {unreadCount > 0 && (
                <button
                  onClick={markAllRead}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Mark all read
                </button>
              )}
              {items.length > 0 && (
                <button
                  onClick={clearAll}
                  className="text-xs font-medium text-muted-foreground hover:text-destructive hover:underline"
                >
                  Clear all
                </button>
              )}
            </div>
          </div>
          <div className="max-h-72 space-y-1.5 overflow-y-auto">
            {items.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No notifications yet
              </p>
            ) : (
              items.map((n) => (
                <button
                  key={n.id}
                  onClick={() => markRead(n)}
                  className={`w-full rounded-lg p-2.5 text-left transition-colors hover:bg-muted ${
                    n.is_read ? "opacity-70" : "bg-accent/50"
                  }`}
                >
                  <div className="text-xs font-semibold">{n.title}</div>
                  <div className="mt-0.5 text-xs text-muted-foreground">{n.message}</div>
                  <div className="mt-1 text-[10px] text-muted-foreground">
                    {formatDateTime(n.created_at, settings.timezone)}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
