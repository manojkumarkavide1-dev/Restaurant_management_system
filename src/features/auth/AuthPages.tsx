import React, { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { markStaffActiveOnLogin } from "@/services/api";
import { isSupabaseConfigured, supabase } from "@/services/supabase";
import { useAuth } from "@/context/AuthContext";
import { BrandLogo } from "@/components/shared/BrandLogo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { loginSchema, registerSchema } from "@/utils/validators";
import type { AppRole } from "@/types/domain";
import type { z } from "zod";

type LoginForm = z.infer<typeof loginSchema>;
type RegisterForm = z.infer<typeof registerSchema>;

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { demoLoginAs, demoLoginWithEmail, refreshAuth } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    const searchErr = new URLSearchParams(location.search).get("error_description");
    const hashErr = new URLSearchParams(location.hash.replace(/^#/, "")).get("error_description");
    const urlError = searchErr || hashErr;
    if (urlError) {
      toast.error(urlError);
    }
  }, [location.hash, location.search]);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginForm>({ resolver: zodResolver(loginSchema) });

  const onSubmit = async (values: LoginForm) => {
    setSubmitting(true);
    setUnconfirmedEmail(null);
    const normalizedEmail = values.email.trim().toLowerCase();
    try {
      if (!isSupabaseConfigured) {
        const loggedRoles = demoLoginWithEmail(normalizedEmail, values.password);
        toast.success("Signed in successfully");
        if (loggedRoles.some((r) => ["super_admin", "admin"].includes(r))) {
          navigate("/admin", { replace: true });
        } else if (loggedRoles.includes("cashier")) {
          navigate("/admin/pos", { replace: true });
        } else if (loggedRoles.includes("kitchen_staff")) {
          navigate("/kitchen", { replace: true });
        } else if (loggedRoles.includes("delivery_agent")) {
          navigate("/agent", { replace: true });
        } else {
          navigate("/", { replace: true });
        }
        return;
      }
      const { data, error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password: values.password,
      });
      if (error) throw error;

      await markStaffActiveOnLogin(normalizedEmail);
      await refreshAuth();
      const { data: roleRows, error: roleErr } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", data.user.id);

      let userRoles = (!roleErr ? (roleRows ?? []) : []).map((r) => r.role as string);
      if (userRoles.length === 0) {
        const { data: rpcRoles } = await supabase.rpc("current_user_roles");
        if (Array.isArray(rpcRoles)) {
          userRoles = rpcRoles as string[];
        }
      }
      const from = (location.state as { from?: string } | null)?.from;

      toast.success("Signed in successfully");
      if (from) {
        navigate(from, { replace: true });
      } else if (userRoles.some((r) => ["super_admin", "admin"].includes(r))) {
        navigate("/admin", { replace: true });
      } else if (userRoles.includes("cashier")) {
        navigate("/admin/pos", { replace: true });
      } else if (userRoles.includes("kitchen_staff")) {
        navigate("/kitchen", { replace: true });
      } else if (userRoles.includes("delivery_agent")) {
        navigate("/agent", { replace: true });
      } else {
        navigate("/", { replace: true });
      }
    } catch (err) {
      const msg = (err as Error).message || "Invalid credentials";
      if (msg.toLowerCase().includes("email not confirmed")) {
        setUnconfirmedEmail(normalizedEmail);
        toast.error("Please verify your email from the link in your inbox before signing in.");
      } else {
        toast.error(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendConfirmation = async () => {
    if (!unconfirmedEmail) return;
    setResending(true);
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: unconfirmedEmail,
        options: { emailRedirectTo: `${window.location.origin}/login` },
      });
      if (error) throw error;
      toast.success(`Verification email re-sent to ${unconfirmedEmail}`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="container flex min-h-[80vh] items-center justify-center py-10">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-3">
          <BrandLogo size="md" showTagline />
          <CardTitle>Sign In</CardTitle>
          <CardDescription>
            Access customer ordering, POS, kitchen display, delivery, or admin dashboard.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" placeholder="you@example.com" {...register("email")} />
              {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input id="password" type="password" placeholder="••••••••" {...register("password")} />
              {errors.password && <p className="text-xs text-destructive">{errors.password.message}</p>}
            </div>

            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? "Signing in..." : "Sign In"}
            </Button>
          </form>

          {unconfirmedEmail && (
            <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 space-y-2">
              <p>
                Your Supabase email (<strong>{unconfirmedEmail}</strong>) is not confirmed yet. Check your inbox or disable{" "}
                <strong>Confirm email</strong> in Supabase Authentication → Providers → Email.
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={resending}
                onClick={handleResendConfirmation}
              >
                {resending ? "Sending..." : "Resend Verification Email"}
              </Button>
            </div>
          )}

          <div className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
            <Link to="/forgot-password" className="hover:text-primary hover:underline">
              Forgot password?
            </Link>
            <Link to="/register" className="font-medium text-primary hover:underline">
              Create Customer Account
            </Link>
          </div>

          {!isSupabaseConfigured && (
            <div className="mt-5 border-t pt-4 space-y-2">
              <div className="text-xs font-semibold text-muted-foreground">
                One-Click Preview Login (Offline Demo Mode):
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { role: "customer", label: "Customer", path: "/" },
                    { role: "super_admin", label: "Super Admin", path: "/admin" },
                    { role: "cashier", label: "Cashier POS", path: "/admin/pos" },
                    { role: "kitchen_staff", label: "Kitchen KDS", path: "/kitchen" },
                    { role: "delivery_agent", label: "Delivery Agent", path: "/agent" },
                  ] as Array<{ role: AppRole; label: string; path: string }>
                ).map((item) => (
                  <Button
                    key={item.role}
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      demoLoginAs(item.role);
                      toast.success(`Logged in as ${item.label}`);
                      navigate(item.path, { replace: true });
                    }}
                  >
                    {item.label}
                  </Button>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const { demoRegisterCustomer, refreshAuth } = useAuth();
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<RegisterForm>({ resolver: zodResolver(registerSchema) });

  const onSubmit = async (values: RegisterForm) => {
    setSubmitting(true);
    try {
      if (!isSupabaseConfigured) {
        demoRegisterCustomer(values);
        toast.success("Account created! Welcome.");
        navigate("/", { replace: true });
        return;
      }
      const { data, error } = await supabase.auth.signUp({
        email: values.email.trim().toLowerCase(),
        password: values.password,
        options: {
          emailRedirectTo: `${window.location.origin}/login`,
          data: {
            full_name: values.full_name.trim(),
            mobile: values.mobile.trim(),
          },
        },
      });
      if (error) throw error;
      if (
        data.user &&
        Array.isArray(data.user.identities) &&
        data.user.identities.length === 0
      ) {
        throw new Error("An account with this email already exists. Please sign in instead.");
      }
      if (data.session) {
        await refreshAuth();
        toast.success("Account created! Welcome.");
        navigate("/", { replace: true });
      } else {
        toast.success("Account created! Check your email or sign in.");
        navigate("/login");
      }
    } catch (err) {
      const msg = (err as Error).message || "Registration failed";
      if (msg.toLowerCase().includes("already")) {
        setError("email", { message: msg });
      }
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="container flex min-h-[80vh] items-center justify-center py-10">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-3">
          <BrandLogo size="md" showTagline />
          <CardTitle>Create Account</CardTitle>
          <CardDescription>
            Register as a customer to order food, track deliveries, and save addresses.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="full_name">Full Name</Label>
              <Input id="full_name" placeholder="Aarav Sharma" {...register("full_name")} />
              {errors.full_name && <p className="text-xs text-destructive">{errors.full_name.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="mobile">Mobile Number</Label>
              <Input id="mobile" placeholder="9876543210" {...register("mobile")} />
              {errors.mobile && <p className="text-xs text-destructive">{errors.mobile.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="reg-email">Email</Label>
              <Input id="reg-email" type="email" placeholder="you@example.com" {...register("email")} />
              {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="reg-password">Password</Label>
              <Input id="reg-password" type="password" placeholder="At least 6 characters" {...register("password")} />
              {errors.password && <p className="text-xs text-destructive">{errors.password.message}</p>}
            </div>

            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? "Creating account..." : "Create Account"}
            </Button>
          </form>

          <p className="mt-4 text-center text-xs text-muted-foreground">
            Already have an account?{" "}
            <Link to="/login" className="font-medium text-primary hover:underline">
              Sign In
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const onReset = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) return;
    setSending(true);
    try {
      if (!isSupabaseConfigured) {
        toast.info("Interactive Preview Mode active — configure .env with Supabase to send reset emails.");
        return;
      }
      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) throw error;
      setSentTo(cleanEmail);
      toast.success("Password reset link sent to your email.");
    } catch (err) {
      const msg = (err as Error).message || "Failed to send reset link";
      if (msg.toLowerCase().includes("rate limit")) {
        toast.error(
          "Email rate limit exceeded on Supabase free tier. Please wait a few minutes before requesting another reset email.",
        );
      } else {
        toast.error(msg);
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="container flex min-h-[75vh] items-center justify-center py-10">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-3">
          <BrandLogo size="md" showTagline />
          <CardTitle>Forgot Password</CardTitle>
          <CardDescription>
            Enter your registered email address to receive a password reset link.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {sentTo ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3.5 text-xs text-emerald-950 space-y-1.5">
                <div className="font-semibold">Reset link sent!</div>
                <p>
                  We sent a password recovery link to <strong>{sentTo}</strong>. Check your inbox and Spam/Promotions folder, then click the link to choose a new password.
                </p>
              </div>
              <div className="flex flex-col gap-2">
                <Button type="button" variant="outline" onClick={() => setSentTo(null)}>
                  Send to a Different Email
                </Button>
                <div className="text-center text-xs">
                  <Link to="/login" className="text-primary hover:underline">
                    Back to Sign In
                  </Link>
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={onReset} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="reset-email">Email Address</Label>
                <Input
                  id="reset-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </div>
              <Button type="submit" className="w-full" disabled={sending}>
                {sending ? "Sending..." : "Send Reset Link"}
              </Button>
              <div className="text-center text-xs">
                <Link to="/login" className="text-primary hover:underline">
                  Back to Sign In
                </Link>
              </div>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, roles, loading: authLoading, refreshAuth, clearPasswordRecovery } = useAuth();
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [updating, setUpdating] = useState(false);
  const [exchangeTimedOut, setExchangeTimedOut] = useState(false);

  const searchParams = new URLSearchParams(location.search);
  const hashParams = new URLSearchParams(location.hash.replace(/^#/, ""));
  const urlError =
    searchParams.get("error_description") ||
    hashParams.get("error_description") ||
    searchParams.get("error") ||
    hashParams.get("error");
  const hasRecoveryParams =
    searchParams.has("code") ||
    hashParams.has("access_token") ||
    hashParams.get("type") === "recovery";

  useEffect(() => {
    if (!hasRecoveryParams || user || authLoading) return;
    const timer = window.setTimeout(() => setExchangeTimedOut(true), 3000);
    return () => window.clearTimeout(timer);
  }, [authLoading, hasRecoveryParams, user]);

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      toast.error("Password must be at least 6 characters");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("Passwords do not match");
      return;
    }
    setUpdating(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      clearPasswordRecovery();
      await refreshAuth();
      toast.success("Password updated successfully! You are now signed in.");
      if (roles.some((r) => ["super_admin", "admin"].includes(r))) {
        navigate("/admin", { replace: true });
      } else if (roles.includes("cashier")) {
        navigate("/admin/pos", { replace: true });
      } else if (roles.includes("kitchen_staff")) {
        navigate("/kitchen", { replace: true });
      } else if (roles.includes("delivery_agent")) {
        navigate("/agent", { replace: true });
      } else {
        navigate("/dashboard", { replace: true });
      }
    } catch (err) {
      toast.error((err as Error).message || "Could not update password");
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="container flex min-h-[75vh] items-center justify-center py-10">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-3">
          <BrandLogo size="md" showTagline />
          <CardTitle>Set New Password</CardTitle>
          <CardDescription>Choose a new password for your account.</CardDescription>
        </CardHeader>
        <CardContent>
          {urlError ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3.5 text-xs text-destructive">
                {urlError}
              </div>
              <Button type="button" className="w-full" onClick={() => navigate("/forgot-password")}>
                Request New Reset Link
              </Button>
            </div>
          ) : authLoading || (hasRecoveryParams && !user && !exchangeTimedOut) ? (
            <div className="flex flex-col items-center gap-3 py-6 text-xs text-muted-foreground">
              <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
              <span>Verifying your password reset link...</span>
            </div>
          ) : !user ? (
            <div className="space-y-4">
              <div className="rounded-lg border bg-muted/40 p-3.5 text-xs text-muted-foreground">
                This password reset link is invalid, expired, or was opened in a different browser than where you requested it. Please request a fresh reset email.
              </div>
              <Button type="button" className="w-full" onClick={() => navigate("/forgot-password")}>
                Request Password Reset Link
              </Button>
            </div>
          ) : (
            <form onSubmit={handleUpdatePassword} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="new-pass">New Password</Label>
                <Input
                  id="new-pass"
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 6 characters"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="confirm-pass">Confirm New Password</Label>
                <Input
                  id="confirm-pass"
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your new password"
                />
              </div>
              <Button type="submit" className="w-full" disabled={updating}>
                {updating ? "Updating Password..." : "Update Password"}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
