"use client";

import { useState, useEffect } from "react";
import { cachedApiGet, TTL } from "@/lib/cachedApi";
import { CardHero, type CardHeroSlide } from "./card-hero";

// ── Root export (page.tsx uses <Hero /> with no props) ────────────────────────
export function Hero() {
  const [cardSlides, setCardSlides] = useState<CardHeroSlide[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    cachedApiGet<any>("/settings", TTL.settings)
      .then((res) => {
        const s = res.data?.settings ?? res.data ?? {};
        setCardSlides(s.cardHeroSlides || []);
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  if (!loaded || cardSlides.length === 0) return null;

  return <CardHero slides={cardSlides} />;
}
