"use client";

import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { useRef, useState, type FocusEvent, type FormEvent } from "react";
import { useApp } from "@/components/providers/AppProvider";
import { cn } from "@/lib/cn";

type AuthMode = "login" | "signup";

interface AuthErrors {
  email?: string;
  password?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function validateEmail(value: string): string | undefined {
  if (!value.trim()) return "Enter your email address.";
  if (!EMAIL_PATTERN.test(value.trim())) {
    return "Enter a complete email address (e.g. rohan@example.in).";
  }
  return undefined;
}

function validatePassword(value: string): string | undefined {
  if (!value) return "Enter your password.";
  if (value.length < 8) return "Password must be at least 8 characters long.";
  return undefined;
}

export function AuthView({ mode }: { mode: AuthMode }) {
  const router = useRouter();
  const { authenticate } = useApp();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<AuthErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const emailRef = useRef<HTMLInputElement | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);

  const isLogin = mode === "login";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const nextErrors: AuthErrors = {
      email: validateEmail(email),
      password: validatePassword(password),
    };
    setErrors(nextErrors);
    if (nextErrors.email) {
      emailRef.current?.focus();
      return;
    }
    if (nextErrors.password) {
      passwordRef.current?.focus();
      return;
    }
    setSubmitting(true);
    setFormError(null);
    const result = await authenticate(
      isLogin ? "login" : "signup",
      email,
      password,
    );
    setSubmitting(false);
    if (!result.ok) {
      setFormError(result.reason ?? "We couldn't sign you in. Please try again.");
      return;
    }
    router.push("/profile");
  }

  function blurEmail(event: FocusEvent<HTMLInputElement>) {
    setErrors((current) => ({ ...current, email: validateEmail(event.target.value) }));
  }

  function blurPassword(event: FocusEvent<HTMLInputElement>) {
    setErrors((current) => ({ ...current, password: validatePassword(event.target.value) }));
  }

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 items-stretch lg:grid-cols-12"
    >
      <section className="flex flex-col justify-center px-md py-2xl md:px-2xl lg:col-span-6">
        <div className="mx-auto flex w-full max-w-md flex-col gap-xl lg:mx-0">
          <div className="flex flex-col gap-sm">
            <h1 className="font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">
              {isLogin ? "Sign in to your tiffin" : "Create your tiffin account"}
            </h1>
            <p className="text-body-md text-on-surface-variant">
              Keep your diet, allergen exclusions, and delivery addresses ready across devices.
            </p>
          </div>

          <form onSubmit={submit} noValidate className="flex flex-col gap-lg">
            <label className="flex flex-col gap-xs">
              <span className="text-label-lg text-on-surface">Email address</span>
              <input
                ref={emailRef}
                type="email"
                name="email"
                inputMode="email"
                autoComplete="email"
                placeholder="rohan@example.in"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (errors.email) setErrors((current) => ({ ...current, email: undefined }));
                }}
                onBlur={blurEmail}
                aria-invalid={errors.email ? "true" : undefined}
                aria-describedby={errors.email ? "auth-email-error" : undefined}
                className={cn("field", errors.email && "field-error")}
              />
              {errors.email && (
                <span id="auth-email-error" role="alert" className="text-body-sm text-error">
                  {errors.email}
                </span>
              )}
            </label>

            <label className="flex flex-col gap-xs">
              <span className="text-label-lg text-on-surface">Password</span>
              <input
                ref={passwordRef}
                type="password"
                name="password"
                autoComplete={isLogin ? "current-password" : "new-password"}
                placeholder="At least 8 characters"
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  if (errors.password) setErrors((current) => ({ ...current, password: undefined }));
                }}
                onBlur={blurPassword}
                aria-invalid={errors.password ? "true" : undefined}
                aria-describedby={errors.password ? "auth-pass-error" : undefined}
                className={cn("field", errors.password && "field-error")}
              />
              {errors.password && (
                <span id="auth-pass-error" role="alert" className="text-body-sm text-error">
                  {errors.password}
                </span>
              )}
            </label>

            {formError && (
              <p
                role="alert"
                className="rounded-input border border-error bg-error-container px-md py-sm text-body-sm text-error"
              >
                {formError}
              </p>
            )}

            <div className="flex flex-col gap-sm pt-xs">
              <button
                type="submit"
                disabled={submitting}
                className="btn btn-primary min-h-[48px] w-full"
              >
                {submitting
                  ? isLogin
                    ? "Logging in…"
                    : "Creating account…"
                  : isLogin
                    ? "Log in"
                    : "Create account"}
              </button>
              <Link
                href={isLogin ? "/signup" : "/login"}
                className="btn btn-steel min-h-[48px] w-full"
              >
                {isLogin ? "Create new account" : "Log in instead"}
              </Link>
            </div>
          </form>
        </div>
      </section>

      <div className="relative min-h-[360px] bg-surface-steel lg:col-span-6 lg:min-h-full">
        <Image
          src="/images/food-spread.webp"
          alt="Home-style Indian lunch spread with dal tadka, jeera rice, and rotis in natural sunlight"
          fill
          priority
          sizes="(min-width: 1024px) 50vw, 100vw"
          className="rounded-photo object-cover"
        />
      </div>
    </main>
  );
}
