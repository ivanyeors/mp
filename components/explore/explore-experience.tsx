"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, House, Volume2, VolumeX } from "lucide-react";

import { claimExplorePoints, pickExploreFlower } from "@/app/[lang]/explore/actions";
import { ExploreClaimDialog, type ClaimStage } from "@/components/explore/explore-claim-dialog";
import { ExploreFlowerDialog, type FlowerPopup } from "@/components/explore/explore-flower-dialog";
import type { ExploreScene } from "@/components/explore/explore-scene";
import { StarCatch } from "@/components/explore/star-catch/star-catch";
import { COPY as STAR_CATCH } from "@/components/explore/star-catch/copy";
import type { FxDemoOptions } from "@/components/explore/star-catch-fx-demo";
import type { SheepState } from "@/components/explore/star-catch-sheep-motion";
import { useExploreSound } from "@/hooks/use-explore-sound";
import { useStarCatch } from "@/hooks/use-star-catch";
import { resubscribeMe } from "@/lib/auth/sign-in-actions";
import { LOGO_SRC } from "@/lib/brand-logo";
import { countdownParts, EXPLORE_LAUNCH_LABEL } from "@/lib/explore/launch";
import { guessPlace, ROUND_SKY, skyAt, skyCss, toHex, type Place, type SkyState } from "@/lib/explore/sky";
import type { ExploreFlowers, ExploreViewer } from "@/lib/explore/viewer";
import type { Locale } from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";
import { welcomeLeftShare, type WelcomeGrantReason, type WelcomeOffer } from "@/lib/points/welcome";
import { cn } from "@/lib/utils";

type Look = { hour: number | null; rain: boolean | null };
type Float = { id: number; x: number; y: number; text: string };

const wait = (ms: number) => new Promise<void>((done) => window.setTimeout(done, ms));

const number = (n: number) => n.toLocaleString("en-SG");
const two = (n: number) => String(n).padStart(2, "0");

function skyMoment(look: Look): Date {
  const d = new Date();
  if (look.hour != null) d.setHours(Math.floor(look.hour), Math.round((look.hour % 1) * 60), 0, 0);
  return d;
}

function floatAnchor() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  return w < 0.85 * h ? { x: w * 0.27, y: h * 0.71 } : { x: w * 0.36, y: h * 0.63 };
}

function placeFromClock(): Place {
  let zone: string | null = null;
  try {
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {}
  return guessPlace(zone, -new Date().getTimezoneOffset());
}

export function ExploreExperience({
  locale,
  serverNow,
  launchAt,
  initialSky,
  offer: initialOffer,
  pointsOn,
  pointsLive,
  rules,
  signedIn,
  viewer: initialViewer,
  flowers: initialFlowers,
  finishClaim,
  finishFlower,
  claimStars = false,
  look,
  sheepHold = null,
  fxDemo = null,
}: {
  locale: Locale;
  serverNow: number;
  launchAt: number;
  initialSky: SkyState;
  offer: WelcomeOffer | null;
  pointsOn: boolean;
  pointsLive: boolean;
  rules: { minRedeem: number; maxShare: number };
  signedIn: boolean;
  viewer: ExploreViewer | null;
  flowers: ExploreFlowers;
  finishClaim: boolean;
  finishFlower: number | null;
  claimStars?: boolean;
  look: Look;
  sheepHold?: SheepState | null;
  fxDemo?: FxDemoOptions | null;
}) {
  const links = useMemo(
    () => ({
      home: withLocale("/", locale),
      account: withLocale("/account", locale),
      points: withLocale("/points", locale),
      privacy: withLocale("/privacy-policy", locale),
    }),
    [locale],
  );
  const claimPath = `${withLocale("/explore", locale)}?claim=1`;
  const flowerPath = (flower: number) => `${withLocale("/explore", locale)}?flower=${flower}`;

  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const drift = serverNow - Date.now();
    const offset = Math.abs(drift) > 30_000 ? drift : 0;
    const tick = () => setNow(Date.now() + offset);
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [serverNow]);
  const left = countdownParts(now, launchAt);

  const [sky, setSky] = useState<SkyState>(initialSky);
  const [weather, setWeather] = useState<{ raining: boolean; place: Place | null }>({ raining: false, place: null });
  const sceneRef = useRef<ExploreScene | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [scene, setScene] = useState<ExploreScene | null>(null);
  const sceneOn = scene !== null;

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      fetch("/api/explore/weather")
        .then((r) => (r.ok ? r.json() : null))
        .then((w: { raining?: unknown; place?: { lat?: unknown; lon?: unknown } | null } | null) => {
          if (cancelled || !w) return;
          const lat = Number(w.place?.lat);
          const lon = Number(w.place?.lon);
          setWeather({ raining: w.raining === true, place: w.place && Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null });
        })
        .catch(() => undefined);
    void load();
    const timer = window.setInterval(load, 10 * 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const clock = placeFromClock();
    const offsetHours = -new Date().getTimezoneOffset() / 60;
    const place = weather.place && Math.abs(weather.place.lon / 15 - offsetHours) <= 2.5 ? weather.place : clock;
    const update = () => setSky(skyAt(skyMoment(look), place, look.rain ?? weather.raining));
    update();
    const timer = window.setInterval(update, 20_000);
    return () => window.clearInterval(timer);
  }, [look, weather]);

  const [offer, setOffer] = useState(initialOffer);
  const [viewer, setViewer] = useState(initialViewer);
  const [flowers, setFlowers] = useState(initialFlowers);
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState<ClaimStage>("offer");
  const [doneReason, setDoneReason] = useState<WelcomeGrantReason | "balance">("balance");
  const [floats, setFloats] = useState<Float[]>([]);
  const floatId = useRef(0);

  const launched = left.done;
  const canClaim = !launched && Boolean(offer?.current) && (signedIn ? (viewer ? viewer.canClaim : true) : true);
  const holdsPoints = signedIn && !canClaim;

  const claim = async (agree: boolean) => {
    setOpen(true);
    setStage("working");
    const res = await claimExplorePoints({ agree, lang: locale }).catch(() => ({ state: "error" as const }));
    if (res.state === "done") {
      setViewer(res.viewer);
      setOffer(res.offer);
      setDoneReason(res.reason);
      setStage("done");
    } else if (res.state === "signed_out") {
      setStage("offer");
    } else {
      setStage("error");
    }
  };
  const finishClaimNow = useEffectEvent(() => void claim(false));

  const finished = useRef(false);
  useEffect(() => {
    if (!finishClaim || finished.current) return;
    finished.current = true;
    const url = new URL(window.location.href);
    url.searchParams.delete("claim");
    window.history.replaceState(window.history.state, "", url);
    finishClaimNow();
  }, [finishClaim]);

  const openPopup = () => {
    if (holdsPoints) {
      setDoneReason("balance");
      setStage("done");
    } else {
      setStage("offer");
    }
    setOpen(true);
  };

  const float = (at: { x: number; y: number }, text: string) => {
    const id = (floatId.current += 1);
    setFloats((f) => [...f, { id, x: at.x, y: at.y, text }]);
    window.setTimeout(() => setFloats((f) => f.filter((x) => x.id !== id)), 2200);
  };

  const [flowerPopup, setFlowerPopup] = useState<FlowerPopup | null>(null);

  const onFlower = async (index: number, at: { x: number; y: number }) => {
    const falling = wait(sceneRef.current?.popFlower(index) ?? 0);
    setFlowers((f) => ({ ...f, picked: [...f.picked, index] }));
    if (!signedIn) {
      if (!pointsLive) {
        float(at, "A flower for you");
        return;
      }
      await falling;
      setFlowerPopup({ kind: "sign_up", flower: index });
      return;
    }
    if (!flowers.givesPoints) {
      float(at, "A flower for you");
      return;
    }
    const [res] = await Promise.all([pickExploreFlower(index).catch(() => null), falling]);
    if (res?.state === "picked") {
      setViewer((v) => (v ? { ...v, points: res.balance } : v));
      setFlowerPopup({ kind: "won", points: res.points, balance: res.balance });
    } else if (res?.state === "signed_out") {
      setFlowerPopup({ kind: "sign_up", flower: index });
    } else if (res?.state === "nothing" && res.reason === "already") {
      float(at, "A flower for you");
    } else if (res?.state === "nothing" && res.reason === "spent") {
      setFlowers((f) => ({ ...f, givesPoints: false }));
      float(at, "A flower for you");
    } else if (!res || (res.state === "nothing" && res.reason === "error")) {
      float(at, "That did not go through. Try again later");
    }
  };
  const pickFlower = useEffectEvent((index: number, at: { x: number; y: number }) => void onFlower(index, at));

  const heldSheep = useRef(sheepHold);
  const demoFx = useRef(fxDemo);
  const game = useStarCatch({ scene, lang: locale, signedIn, claimStars });
  const onSheep = useEffectEvent(() => game.sheep("sheep"));
  const onSheepArrive = useEffectEvent(() => game.arrive());
  const phase = game.snap.phase;
  const sound = useExploreSound(phase, sky.sun.elevation);
  const quiet = phase === "hidden" || phase === "invited" || !game.played;

  const skyRef = useRef(sky);
  const flowersRef = useRef(flowers);
  useEffect(() => {
    skyRef.current = sky;
    sceneRef.current?.setSky(sky);
  }, [sky]);
  useEffect(() => {
    flowersRef.current = flowers;
    sceneRef.current?.setFlowers(flowers.count, flowers.picked);
  }, [flowers]);

  useEffect(() => {
    let cancelled = false;
    let scene: ExploreScene | null = null;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    import("@/components/explore/explore-scene")
      .then(({ createExploreScene }) => {
        if (cancelled || !hostRef.current) return;
        scene = createExploreScene(hostRef.current, {
          reducedMotion,
          onFlower: (index, at) => pickFlower(index, at),
          onSheep: () => onSheep(),
          onSheepArrive: () => onSheepArrive(),
          sheepHold: heldSheep.current,
          fxDemo: demoFx.current,
          dev: process.env.NODE_ENV !== "production",
        });
        scene.setSky(skyRef.current);
        scene.setFlowers(flowersRef.current.count, flowersRef.current.picked);
        sceneRef.current = scene;
        setScene(scene);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      scene?.dispose();
      sceneRef.current = null;
    };
  }, []);

  const flowerFinished = useRef(false);
  useEffect(() => {
    if (finishFlower == null || flowerFinished.current) return;
    const go = () => {
      if (flowerFinished.current) return;
      flowerFinished.current = true;
      const url = new URL(window.location.href);
      url.searchParams.delete("flower");
      window.history.replaceState(window.history.state, "", url);
      if (finishFlower >= flowersRef.current.count) return;
      pickFlower(finishFlower, floatAnchor());
    };
    const timer = window.setTimeout(go, sceneOn ? 1100 : 2500);
    return () => window.clearTimeout(timer);
  }, [finishFlower, sceneOn]);

  const dark = sky.ink === "dark";
  const share = offer ? welcomeLeftShare(offer) : 0;
  const behind = toHex((quiet ? sky.palette : ROUND_SKY).seaDeep);

  return (
    <main
      className="fixed inset-0 overflow-hidden standalone:bottom-auto standalone:h-lvh data-[round]:overscroll-none"
      data-round={quiet ? undefined : ""}
      style={{ background: skyCss(sky.palette) }}
      data-sky-ink={sky.ink}
      data-scene={sceneOn ? "on" : "off"}
      data-typography-scope="app"
    >
      <style>{`html,body{background:${behind}}@keyframes explore-float{0%{opacity:0;transform:translate(-50%,-30%) scale(.9)}15%{opacity:1;transform:translate(-50%,-70%) scale(1)}100%{opacity:0;transform:translate(-50%,-260%) scale(1)}}`}</style>
      <div ref={hostRef} className="absolute inset-0" aria-hidden="true" />

      <div
        inert={!quiet}
        data-page-ui={quiet ? "on" : "off"}
        className={cn(
          !quiet && "invisible opacity-0",
          "transition-[opacity,visibility,color] motion-reduce:transition-none",
          "pointer-events-none absolute inset-0 flex flex-col standalone:bottom-auto standalone:h-dvh px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-[calc(1rem+env(safe-area-inset-top))] transition-colors duration-700 sm:px-8 lg:px-[7vw]",
          dark ? "text-[#0d1b33]" : "text-white",
        )}
      >
        <header className="flex items-center justify-between gap-2">
          <Link
            href={links.home}
            aria-label="Mpillow home"
            className="pointer-events-auto rounded-full border border-[#001736]/10 bg-white px-3 py-1 shadow-[0_8px_24px_-12px_rgba(0,23,54,0.45)]"
          >
            <Image src={LOGO_SRC} unoptimized alt="Mpillow" width={44} height={44} className="size-11 object-contain" priority />
          </Link>
          <div className="flex items-center gap-1 sm:gap-2">
            {sound.available && quiet ? (
              <button
                type="button"
                onClick={sound.toggle}
                aria-label={STAR_CATCH.hud.sound}
                aria-pressed={sound.on}
                className="pointer-events-auto inline-flex size-11 items-center justify-center rounded-full"
              >
                {sound.on ? <Volume2 className="size-5" aria-hidden="true" /> : <VolumeX className="size-5" aria-hidden="true" />}
              </button>
            ) : null}
            {launched ? (
              <Link
                href={links.home}
                className={cn(
                  "pointer-events-auto inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-sm font-medium shadow-[0_10px_30px_-12px_rgba(0,0,0,0.5)] transition-transform active:scale-[0.97] motion-reduce:transition-none max-[379px]:px-3",
                  dark ? "bg-[#0d1b33] text-white" : "bg-white text-[#0d1b33]",
                )}
              >
                Enter Mpillow
                <ArrowRight className="size-4 max-[379px]:hidden" aria-hidden="true" />
              </Link>
            ) : (
              <Link
                href={links.home}
                className={cn(
                  "pointer-events-auto inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-sm font-medium backdrop-blur-sm transition-transform active:scale-[0.97] motion-reduce:transition-none max-[379px]:px-3",
                  dark ? "border border-[#0d1b33]/40 bg-white/40 text-[#0d1b33]" : "border border-white/50 bg-white/10 text-white",
                )}
              >
                <House className="size-4 max-[379px]:hidden" aria-hidden="true" />
                Home page
              </Link>
            )}
            {signedIn ? (
              <Link
                href={links.account}
                aria-label="My account"
                className="pointer-events-auto inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium underline-offset-4 hover:underline"
              >
                <span className="max-[379px]:hidden">My account</span>
                <span className="hidden max-[379px]:inline">Account</span>
              </Link>
            ) : (
              <button
                type="button"
                onClick={openPopup}
                className="pointer-events-auto inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium underline-offset-4 hover:underline"
              >
                Sign in
              </button>
            )}
          </div>
        </header>

        {launched ? (
          <h1 className="sr-only">Mpillow is now live</h1>
        ) : (
          <div
            className={cn(
              "absolute left-1/2 top-[calc(env(safe-area-inset-top)+4.75rem)] flex w-[min(22rem,calc(100vw-2.5rem))] -translate-x-1/2 flex-col items-center text-center lg:top-[calc(env(safe-area-inset-top)+1.5rem)]",
              dark ? "[text-shadow:0_0_28px_rgba(255,255,255,0.6)]" : "[text-shadow:0_1px_22px_rgba(6,10,36,0.55)]",
            )}
          >
            <h1 className="text-[13px] font-medium sm:text-sm">Our new home opens in</h1>
            <div
              className="mt-1.5 flex items-start gap-[clamp(0.5rem,2vw,1rem)] tabular-nums"
              role="timer"
              aria-label={`${left.days} days, ${left.hours} hours, ${left.minutes} minutes and ${left.seconds} seconds until the launch`}
            >
              {(
                [
                  [String(left.days), "days"],
                  [two(left.hours), "hours"],
                  [two(left.minutes), "min"],
                  [two(left.seconds), "sec"],
                ] as const
              ).map(([value, label]) => (
                <div key={label} className="flex flex-col items-center" aria-hidden="true">
                  <span className="text-[clamp(1.75rem,min(7vw,5.5vh),2.75rem)] font-semibold leading-none tracking-tight tabular-nums">{value}</span>
                  <span className="mt-1 text-[10px] font-medium uppercase tracking-[0.16em] opacity-80">{label}</span>
                </div>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] opacity-85">{EXPLORE_LAUNCH_LABEL}</p>
            <button
              type="button"
              onClick={openPopup}
              className={cn(
                "pointer-events-auto mt-3 inline-flex h-10 items-center rounded-button px-5 text-sm font-medium shadow-[0_10px_30px_-12px_rgba(0,0,0,0.5)] transition-transform [text-shadow:none] active:scale-[0.97] motion-reduce:transition-none",
                dark ? "bg-[#0d1b33] text-white" : "bg-white text-[#0d1b33]",
              )}
            >
              {holdsPoints
                ? `My points: ${number(viewer?.points ?? 0)}`
                : canClaim
                  ? "Claim my welcome points"
                  : pointsOn
                    ? "Sign in or create an account"
                    : "Sign in for an early look"}
            </button>
            {canClaim && offer?.current ? (
              <div className={cn("mt-2 flex w-48 flex-col items-center", dark ? "[text-shadow:0_0_18px_rgba(255,255,255,0.7)]" : "[text-shadow:0_1px_14px_rgba(6,10,36,0.6)]")}>
                <div className={cn("h-1 w-48 overflow-hidden rounded-full", dark ? "bg-[#0d1b33]/20" : "bg-white/30")} aria-hidden="true">
                  <div
                    className={cn("h-full rounded-full transition-[width] duration-700 ease-out motion-reduce:transition-none", dark ? "bg-[#0d1b33]" : "bg-white")}
                    style={{ width: `${Math.max(share * 100, 2)}%` }}
                  />
                </div>
                <p className="mt-1.5 whitespace-nowrap text-xs font-medium tabular-nums">
                  {number(offer.left)} of {number(offer.current.allocation)} left at {number(offer.current.points)} points
                </p>
              </div>
            ) : null}
          </div>
        )}

        {quiet && flowers.count - flowers.picked.length > 0 ? (
          <button
            type="button"
            className="pointer-events-auto sr-only rounded-full bg-white px-4 py-2 text-sm font-medium text-[#0d1b33] shadow-lg focus:not-sr-only focus:absolute focus:bottom-16 focus:right-5"
            onClick={() => {
              const next = Array.from({ length: flowers.count }, (_, i) => i).find((i) => !flowers.picked.includes(i));
              if (next != null) void onFlower(next, floatAnchor());
            }}
          >
            Pick a flower
          </button>
        ) : null}
        {game.ready && phase === "hidden" ? (
          <button
            ref={(el) => game.hello(el)}
            type="button"
            className="pointer-events-auto sr-only rounded-full bg-white px-4 py-2 text-sm font-medium text-[#0d1b33] shadow-lg focus:not-sr-only focus:absolute focus:bottom-28 focus:right-5"
            onClick={() => game.sheep("keyboard")}
          >
            {STAR_CATCH.sheepButton}
          </button>
        ) : null}

        <footer className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/85 [text-shadow:0_1px_2px_rgba(4,8,30,0.5),0_1px_10px_rgba(4,8,30,0.6)]">
          <span>&copy; 2026 Mellow Life Pte Ltd</span>
          <Link href={links.points} className="pointer-events-auto inline-flex min-h-6 items-center underline-offset-4 hover:underline">
            How points work
          </Link>
          <Link href={links.privacy} className="pointer-events-auto inline-flex min-h-6 items-center underline-offset-4 hover:underline">
            Privacy
          </Link>
        </footer>
      </div>

      {floats.map((f) => (
        <span
          key={f.id}
          role="status"
          className="pointer-events-none fixed z-10 whitespace-nowrap rounded-full bg-white/95 px-3 py-1 text-sm font-semibold text-[#0d1b33] shadow-lg"
          style={{ left: f.x, top: f.y, animation: "explore-float 2.2s ease-out forwards" }}
        >
          {f.text}
        </span>
      ))}

      <StarCatch game={game} sound={sound} locale={locale} ink={sky.ink} />

      <ExploreClaimDialog
        open={open}
        onOpenChange={setOpen}
        stage={stage}
        offer={launched ? null : offer}
        signedIn={signedIn}
        viewer={viewer}
        doneReason={doneReason}
        rules={rules}
        claimPath={launched ? links.home : claimPath}
        links={links}
        onClaim={() => void claim(true)}
        onEmailMeAgain={async () => {
          const res = await resubscribeMe().catch(() => ({ ok: false }));
          if (res.ok) setViewer((v) => (v ? { ...v, marketing: "subscribed" } : v));
        }}
      />

      <ExploreFlowerDialog
        popup={flowerPopup}
        onOpenChange={(next) => {
          if (!next) setFlowerPopup(null);
        }}
        signUpPath={flowerPath}
        canClaim={canClaim}
        onClaim={() => {
          setFlowerPopup(null);
          openPopup();
        }}
      />
    </main>
  );
}
