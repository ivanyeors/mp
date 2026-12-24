import type { CSSProperties } from "react";

import { BentoGrid } from "./bento-grid";
import "./MagicBento.css";

export interface BentoCard {
  key?: string;
  label: string;
  title: string;
  description: string;
}

const CARD_STYLE = {
  backgroundColor: "var(--card)",
  "--glow-color": "var(--mp-glow-rgb)",
  position: "relative",
  overflow: "hidden",
} as CSSProperties;

export function MagicBento({ cards, className }: { cards: BentoCard[]; className?: string }) {
  return (
    <BentoGrid className={className}>
      {cards.map((card, index) => (
        <div
          key={card.key ?? card.label ?? card.title ?? index}
          className="magic-bento-card magic-bento-card--border-glow particle-container"
          style={CARD_STYLE}
        >
          <div className="magic-bento-card__header">
            <div className="magic-bento-card__label">{card.label}</div>
          </div>
          <div className="magic-bento-card__content">
            <h2 className="magic-bento-card__title">{card.title}</h2>
            <p className="magic-bento-card__description">{card.description}</p>
          </div>
        </div>
      ))}
    </BentoGrid>
  );
}
