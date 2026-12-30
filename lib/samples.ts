import type { Item } from "./agentEvents.ts";

const entry = (title: string, detail: string): Item => ({ title, detail: `Made up: ${detail}`, url: "https://example.com" });

/** Two invented lists for practising throws and merges. Harbour Loop is on both, to show duplicates joining. */
export const SAMPLES: { prompt: string; items: Item[] }[] = [
  {
    prompt: "Sample list A, not real companies",
    items: [
      entry("Harbour Loop", "refillable packaging for small shops."),
      entry("Fernlight", "garden sensors that text you when plants need water."),
      entry("Pocket Orchard", "fruit tree sharing for city streets."),
    ],
  },
  {
    prompt: "Sample list B, not real companies",
    items: [
      entry("Harbour Loop", "refillable packaging for small shops."),
      entry("Tidewheel", "bike hire at seaside stations."),
      entry("Marrow & Moss", "soup kits made from surplus vegetables."),
    ],
  },
];
