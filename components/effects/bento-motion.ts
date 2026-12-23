import { gsap } from "gsap";

const PARTICLE_COUNT = 10;
const SPOTLIGHT_RADIUS = 260;
const SPOTLIGHT_PROXIMITY = SPOTLIGHT_RADIUS * 0.5;
const SPOTLIGHT_FADE_DISTANCE = SPOTLIGHT_RADIUS * 0.75;
const GLOW = "var(--mp-glow-rgb)";

function createParticle(x: number, y: number): HTMLElement {
  const el = document.createElement("div");
  el.className = "particle";
  el.style.cssText = `
    position: absolute;
    width: 4px;
    height: 4px;
    border-radius: 50%;
    background: rgba(${GLOW}, 1);
    box-shadow: 0 0 6px rgba(${GLOW}, 0.6);
    pointer-events: none;
    z-index: 100;
    left: ${x}px;
    top: ${y}px;
  `;
  return el;
}

function attachCard(card: HTMLElement): () => void {
  let hovered = false;
  let templates: HTMLElement[] | null = null;
  let particles: HTMLElement[] = [];
  let timers: ReturnType<typeof setTimeout>[] = [];
  let magnet: gsap.core.Tween | undefined;

  const clearParticles = () => {
    timers.forEach(clearTimeout);
    timers = [];
    magnet?.kill();
    particles.forEach((particle) => {
      gsap.to(particle, {
        scale: 0,
        opacity: 0,
        duration: 0.3,
        ease: "back.in(1.7)",
        onComplete: () => particle.remove(),
      });
    });
    particles = [];
  };

  const onEnter = () => {
    if (hovered) return;
    hovered = true;
    if (!templates) {
      const { width, height } = card.getBoundingClientRect();
      templates = Array.from({ length: PARTICLE_COUNT }, () =>
        createParticle(Math.random() * width, Math.random() * height),
      );
    }
    timers = templates.map((template, index) =>
      setTimeout(() => {
        if (!hovered) return;
        const particle = template.cloneNode(true) as HTMLElement;
        card.appendChild(particle);
        particles.push(particle);
        gsap.fromTo(particle, { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.3, ease: "back.out(1.7)" });
        gsap.to(particle, {
          x: (Math.random() - 0.5) * 100,
          y: (Math.random() - 0.5) * 100,
          rotation: Math.random() * 360,
          duration: 2 + Math.random() * 2,
          ease: "none",
          repeat: -1,
          yoyo: true,
        });
        gsap.to(particle, { opacity: 0.3, duration: 1.5, ease: "power2.inOut", repeat: -1, yoyo: true });
      }, index * 100),
    );
  };

  const onLeave = () => {
    hovered = false;
    clearParticles();
    gsap.to(card, { x: 0, y: 0, duration: 0.3, ease: "power2.out" });
  };

  const onMove = (event: MouseEvent) => {
    const rect = card.getBoundingClientRect();
    magnet = gsap.to(card, {
      x: (event.clientX - rect.left - rect.width / 2) * 0.05,
      y: (event.clientY - rect.top - rect.height / 2) * 0.05,
      duration: 0.3,
      ease: "power2.out",
    });
  };

  const onClick = (event: MouseEvent) => {
    const rect = card.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const reach = Math.max(
      Math.hypot(x, y),
      Math.hypot(x - rect.width, y),
      Math.hypot(x, y - rect.height),
      Math.hypot(x - rect.width, y - rect.height),
    );
    const ripple = document.createElement("div");
    ripple.style.cssText = `
      position: absolute;
      width: ${reach * 2}px;
      height: ${reach * 2}px;
      border-radius: 50%;
      background: radial-gradient(circle, rgba(${GLOW}, 0.4) 0%, rgba(${GLOW}, 0.2) 30%, transparent 70%);
      left: ${x - reach}px;
      top: ${y - reach}px;
      pointer-events: none;
      z-index: 1000;
    `;
    card.appendChild(ripple);
    gsap.fromTo(
      ripple,
      { scale: 0, opacity: 1 },
      { scale: 1, opacity: 0, duration: 0.8, ease: "power2.out", onComplete: () => ripple.remove() },
    );
  };

  card.addEventListener("mouseenter", onEnter);
  card.addEventListener("mouseleave", onLeave);
  card.addEventListener("mousemove", onMove);
  card.addEventListener("click", onClick);
  if (card.matches(":hover")) onEnter();

  return () => {
    hovered = false;
    card.removeEventListener("mouseenter", onEnter);
    card.removeEventListener("mouseleave", onLeave);
    card.removeEventListener("mousemove", onMove);
    card.removeEventListener("click", onClick);
    clearParticles();
  };
}

function attachSpotlight(grid: HTMLElement, cards: HTMLElement[]): () => void {
  const spotlight = document.createElement("div");
  spotlight.className = "global-spotlight";
  spotlight.style.cssText = `
    position: fixed;
    width: 800px;
    height: 800px;
    border-radius: 50%;
    pointer-events: none;
    background: radial-gradient(circle,
      rgba(${GLOW}, 0.15) 0%,
      rgba(${GLOW}, 0.08) 15%,
      rgba(${GLOW}, 0.04) 25%,
      rgba(${GLOW}, 0.02) 40%,
      rgba(${GLOW}, 0.01) 65%,
      transparent 70%
    );
    z-index: 200;
    opacity: 0;
    transform: translate(-50%, -50%);
    mix-blend-mode: screen;
  `;
  document.body.appendChild(spotlight);

  const dim = () => {
    cards.forEach((card) => card.style.setProperty("--glow-intensity", "0"));
    gsap.to(spotlight, { opacity: 0, duration: 0.3, ease: "power2.out" });
  };

  const onMove = (event: MouseEvent) => {
    const { clientX, clientY } = event;
    const box = grid.getBoundingClientRect();
    if (clientX < box.left || clientX > box.right || clientY < box.top || clientY > box.bottom) {
      dim();
      return;
    }

    let nearest = Infinity;
    for (const card of cards) {
      const rect = card.getBoundingClientRect();
      const fromCentre = Math.hypot(clientX - rect.left - rect.width / 2, clientY - rect.top - rect.height / 2);
      const distance = Math.max(0, fromCentre - Math.max(rect.width, rect.height) / 2);
      nearest = Math.min(nearest, distance);
      card.style.setProperty("--glow-x", `${((clientX - rect.left) / rect.width) * 100}%`);
      card.style.setProperty("--glow-y", `${((clientY - rect.top) / rect.height) * 100}%`);
      card.style.setProperty("--glow-intensity", String(falloff(distance)));
      card.style.setProperty("--glow-radius", `${SPOTLIGHT_RADIUS}px`);
    }

    const opacity = falloff(nearest) * 0.8;
    gsap.to(spotlight, { left: clientX, top: clientY, duration: 0.1, ease: "power2.out" });
    gsap.to(spotlight, { opacity, duration: opacity > 0 ? 0.2 : 0.5, ease: "power2.out" });
  };

  document.addEventListener("mousemove", onMove);
  document.addEventListener("mouseleave", dim);
  return () => {
    document.removeEventListener("mousemove", onMove);
    document.removeEventListener("mouseleave", dim);
    spotlight.remove();
  };
}

function falloff(distance: number): number {
  if (distance <= SPOTLIGHT_PROXIMITY) return 1;
  if (distance > SPOTLIGHT_FADE_DISTANCE) return 0;
  return (SPOTLIGHT_FADE_DISTANCE - distance) / (SPOTLIGHT_FADE_DISTANCE - SPOTLIGHT_PROXIMITY);
}

export function attachBentoMotion(grid: HTMLElement): () => void {
  const cards = [...grid.querySelectorAll<HTMLElement>(".magic-bento-card")];
  const detach = [attachSpotlight(grid, cards), ...cards.map(attachCard)];
  return () => detach.forEach((stop) => stop());
}
