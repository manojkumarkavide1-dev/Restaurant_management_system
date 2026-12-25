import React, { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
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

  const onReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      if (!isSupabaseConfigured) {
        toast.info("Interactive Preview Mode active — configure .env with Supabase to send reset emails.");
        return;
      }
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/dashboard`,
      });
      if (error) throw error;
      toast.success("Password reset link sent to your email.");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="container flex min-h-[75vh] items-center justify-center py-10">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Reset Password</CardTitle>
          <CardDescription>Enter your registered email to receive a reset link.</CardDescription>
        </CardHeader>
        <CardContent>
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
              <Link to="/login" className="text-primary hover:underline">Back to Sign In</Link>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
