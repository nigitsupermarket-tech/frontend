"use client";
// Which product the "request this product" modal is open for (null = closed).
import { create } from "zustand";
import type { RequestKind } from "@/lib/stockRequest";

export interface RequestTarget {
  productId: string;
  productName: string;
  image?: string;
  sku?: string;
  variationId?: string;
  variationLabel?: string;
  unit?: string;
  kind: RequestKind;
  /** What is currently available to this shopper (0 when out of stock). */
  available: number;
  /** Quantity the shopper wanted; prefills the form. */
  wanted?: number;
}

interface ProductRequestStore {
  target: RequestTarget | null;
  open: (t: RequestTarget) => void;
  close: () => void;
}

export const useProductRequestStore = create<ProductRequestStore>((set) => ({
  target: null,
  open: (target) => set({ target }),
  close: () => set({ target: null }),
}));

/** Open the modal from anywhere (event handlers, non-React code). */
export const openProductRequest = (t: RequestTarget) =>
  useProductRequestStore.getState().open(t);
