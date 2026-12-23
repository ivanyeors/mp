"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { SIGN_UP_NOTICE_COOKIE, SIGN_UP_NOTICES, type SignUpNotice } from "@/lib/auth/sign-in-intent";

function noticeWaiting(): boolean {
  return document.cookie.includes(`${SIGN_UP_NOTICE_COOKIE}=`);
}

function takeNotice(): SignUpNotice | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${SIGN_UP_NOTICE_COOKIE}=([^;]*)`));
  if (!match) return null;
  document.cookie = `${SIGN_UP_NOTICE_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax`;
  const value = decodeURIComponent(match[1] ?? "");
  return (SIGN_UP_NOTICES as readonly string[]).includes(value) ? (value as SignUpNotice) : null;
}

export function SignUpNoticeToast() {
  const pathname = usePathname();

  useEffect(() => {
    if (!noticeWaiting()) return;
    void import("./sign-up-notice-toast").then(
      (m) => {
        const notice = takeNotice();
        if (notice) m.showSignUpNotice(notice);
      },
      () => undefined,
    );
  }, [pathname]);

  return null;
}
