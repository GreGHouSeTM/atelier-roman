"use client";

import NextLink from "next/link";
import { useRouter as useNextRouter } from "next/navigation";
import { forwardRef, useMemo } from "react";
import { appHref } from "@/lib/routes";

type LinkProps = React.ComponentProps<typeof NextLink>;

/** next/link with the novel addresses of the web version (see src/lib/routes.ts). Use it instead of next/link. */
const AppLink = forwardRef<HTMLAnchorElement, LinkProps>(function AppLink({ href, ...props }, ref) {
  return <NextLink ref={ref} href={typeof href === "string" ? appHref(href) : href} {...props} />;
});

export default AppLink;

/** useRouter from next/navigation with the novel addresses of the web version. Use it instead of next/navigation's. */
export function useAppRouter() {
  const router = useNextRouter();
  return useMemo(() => ({
    ...router,
    push: (href: string, options?: Parameters<typeof router.push>[1]) => router.push(appHref(href), options),
    replace: (href: string, options?: Parameters<typeof router.replace>[1]) => router.replace(appHref(href), options),
    prefetch: (href: string) => router.prefetch(appHref(href)),
  }), [router]);
}
