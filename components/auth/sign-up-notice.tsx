"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { tellIfLate } from "@/lib/failed-part";
import { persistently } from "@/lib/persistent-load";
import { loadToaster } from "@/lib/toaster";
import { SIGN_UP_NOTICE_COOKIE, SIGN_UP_NOTICES, type SignUpNotice } from "@/lib/auth/sign-in-intent";

const loadToast = persistently(() => import("./sign-up-notice-toast"));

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
    void loadToast().then((m) => {
      void loadToaster.now().catch(() => undefined);
      const notice = takeNotice();
      if (notice) m.showSignUpNotice(notice);
    });
    return tellIfLate(loadToast);
  }, [pathname]);

  return null;
}
