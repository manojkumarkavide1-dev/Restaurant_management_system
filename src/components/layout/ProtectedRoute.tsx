import React, { useEffect, useRef } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import type { AppRole } from "@/types/domain";

export function ProtectedRoute({
  allowedRoles,
  children,
}: {
  allowedRoles?: AppRole[];
  children: React.ReactNode;
}) {
  const { user, loading, roles, hasAnyRole } = useAuth();
  const location = useLocation();
  const notifiedRef = useRef(false);

  const denied = Boolean(
    !loading && user && allowedRoles && allowedRoles.length > 0 && !hasAnyRole(allowedRoles),
  );

  useEffect(() => {
    if (denied && !notifiedRef.current) {
      notifiedRef.current = true;
      toast.error(
        `Access restricted for ${location.pathname}. Current role: ${roles.join(", ") || "customer"}.`,
      );
    }
    if (!denied) {
      notifiedRef.current = false;
    }
  }, [denied, location.pathname, roles]);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (denied) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
