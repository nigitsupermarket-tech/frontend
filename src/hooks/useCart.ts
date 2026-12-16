"use client";
// frontend/src/hooks/useCart.ts

import { useCartStore } from "@/store/cartStore";
import { useToast } from "@/store/uiStore";
import { getApiError } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { openProductRequest } from "@/store/productRequestStore";
import { evaluateAddStock, isStockErrorMessage, requestFromStockError } from "@/lib/stockRequest";

interface ProductMeta {
  price: number; // pricePerUnit for scalable, product.price for fixed, variation.price for a variation
  name: string;
  image?: string;
  sku?: string;
  stockQuantity?: number;
  allowBackorder?: boolean;
  // scalable metadata — must be passed for scalable products
  isScalable?: boolean;
  scaleUnit?: string;
  scaleStep?: number;
  minOrderQty?: number;
  maxOrderQty?: number;
  // structured variation — set when adding a specific preset (e.g. "500g Pack")
  variationId?: string;
  variationLabel?: string;
}

function friendlyCartError(error: unknown): string {
  const msg = getApiError(error);
  if (
    msg.includes("out of stock") ||
    msg.includes("available") ||
    msg.includes("unavailable") ||
    msg.includes("already have all") ||
    msg.includes("can be added")
  ) {
    return msg;
  }
  if (
    msg.toLowerCase().includes("timeout") ||
    msg.toLowerCase().includes("network") ||
    msg.toLowerCase().includes("server")
  ) {
    return "Connection issue — please try again";
  }
  if (
    msg.toLowerCase().includes("conflict") ||
    msg.toLowerCase().includes("already exists") ||
    msg.toLowerCase().includes("duplicate")
  ) {
    return "Cart sync issue — please refresh the page";
  }
  return msg || "Could not update cart — please try again";
}

export function useCart() {
  const store = useCartStore();
  const toast = useToast();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  const addToCart = async (
    productId: string,
    quantity = 1,
    meta?: ProductMeta,
  ) => {
    // Quantity of this exact product (non-variation lines) already in the cart.
    const inCartQty = meta?.variationId
      ? 0
      : [...store.items, ...store.guestItems]
          .filter((i: any) => i.productId === productId && !i.variationId)
          .reduce((n: number, i: any) => n + (i.quantity || 0), 0);

    const openRequest = (kind: "OUT_OF_STOCK" | "MORE_QUANTITY", available: number, wanted?: number) =>
      openProductRequest({
        productId,
        productName: meta?.name || "this product",
        image: meta?.image,
        sku: meta?.sku,
        variationId: meta?.variationId,
        variationLabel: meta?.variationLabel,
        unit: meta?.isScalable ? meta.scaleUnit : undefined,
        kind,
        available,
        wanted,
      });

    // Pre-check with the stock we already know (variation lines are left to
    // the server, whose stock rules differ). Instead of a dead-end error, offer
    // the request flow.
    if (meta && !meta.variationId) {
      const check = evaluateAddStock({
        stockQuantity: meta.stockQuantity,
        allowBackorder: meta.allowBackorder,
        inCartQty,
        requestedQty: quantity,
      });
      if (!check.ok) {
        openRequest(check.kind, check.available, check.wanted);
        return false;
      }
    }

    try {
      await store.addItem(
        productId,
        quantity,
        meta
          ? {
              price: meta.price,
              name: meta.name,
              image: meta.image || "",
              sku: meta.sku,
              stockQuantity: meta.stockQuantity,
              // Pass scalable metadata through so drawer/cart page renders correctly
              isScalable: meta.isScalable,
              scaleUnit: meta.scaleUnit,
              scaleStep: meta.scaleStep,
              minOrderQty: meta.minOrderQty,
              maxOrderQty: meta.maxOrderQty,
              // Structured variation — needed both for guest-cart display and
              // to reach the backend on the authenticated add-to-cart call.
              variationId: meta.variationId,
              variationLabel: meta.variationLabel,
            }
          : undefined,
      );
      toast("Added to cart", "success");
      return true;
    } catch (error) {
      const msg = getApiError(error);
      if (isStockErrorMessage(msg)) {
        // The server knows better than our cached stock: offer a request.
        const out = msg.toLowerCase().includes("out of stock");
        openRequest(out ? "OUT_OF_STOCK" : "MORE_QUANTITY", 0, inCartQty + quantity);
        return false;
      }
      toast(friendlyCartError(error), "error");
      return false;
    }
  };

  const updateQuantity = async (itemId: string, quantity: number) => {
    // Allow float quantities for scalable products — only skip true removal (< minQty handled upstream)
    if (quantity <= 0) return;
    // Raising a plain (non-variation) line above the stock we already know: offer the request form straight
    // away. Guest carts never ask the server, so this is also the only place they find out.
    const known: any = [...store.items, ...store.guestItems].find(
      (i: any) => i.id === itemId || i.productId === itemId,
    );
    if (known && !known.variationId && quantity > (known.quantity ?? 0)) {
      const prod = known.product ?? known;
      const check = evaluateAddStock({
        stockQuantity: prod.stockQuantity,
        allowBackorder: prod.allowBackorder,
        inCartQty: 0,
        requestedQty: quantity,
      });
      if (!check.ok) {
        openProductRequest({
          productId: known.productId,
          productName: prod.name || "this product",
          image: prod.images?.[0] ?? prod.image,
          sku: prod.sku,
          unit: (known.isScalable ?? prod.isScalable) ? (known.scaleUnit ?? prod.scaleUnit) : undefined,
          kind: check.kind,
          available: check.kind === "OUT_OF_STOCK" ? 0 : prod.stockQuantity,
          wanted: quantity,
        });
        return;
      }
    }
    try {
      await store.updateItem(itemId, quantity);
    } catch (error) {
      const msg = getApiError(error);
      if (msg.includes("not found") || msg.includes("404")) {
        await store.fetchCart().catch(() => {});
        return;
      }
      // Raising a quantity past what is in stock: offer the "request more" form instead of a dead-end error.
      const line: any = [...store.items, ...store.guestItems].find(
        (i: any) => i.id === itemId || i.productId === itemId || (i.variationId && `${i.productId}::${i.variationId}` === itemId),
      );
      const product = line?.product ?? line;
      const offer = requestFromStockError(msg, { wanted: quantity, stockQuantity: product?.stockQuantity });
      if (offer && line) {
        openProductRequest({
          productId: line.productId,
          productName: product?.name || "this product",
          image: product?.images?.[0] ?? product?.image,
          sku: product?.sku,
          variationId: line.variationId,
          variationLabel: line.variationLabel,
          unit: (line.isScalable ?? product?.isScalable) ? (line.scaleUnit ?? product?.scaleUnit) : undefined,
          ...offer,
        });
        return;
      }
      toast(friendlyCartError(error), "error");
    }
  };

  const removeFromCart = async (itemId: string) => {
    try {
      await store.removeItem(itemId);
      toast("Item removed", "default");
    } catch (error) {
      const msg = getApiError(error);
      if (msg.includes("not found") || msg.includes("404")) {
        await store.fetchCart().catch(() => {});
      } else {
        toast(friendlyCartError(error), "error");
      }
    }
  };

  const clearCart = async () => {
    try {
      await store.clearCart();
    } catch (error) {
      toast(friendlyCartError(error), "error");
    }
  };

  // Derive display items — guest uses local GuestCartItem, auth uses server CartItem
  const displayItems = isAuthenticated
    ? store.items
    : store.guestItems.map((g) => ({
        // Composite id so multiple variations of the same product don't
        // collide when updating/removing a single line (see cartStore.ts).
        id: g.variationId ? `${g.productId}::${g.variationId}` : g.productId,
        cartId: "",
        productId: g.productId,
        quantity: g.quantity,
        price: g.price,
        variationId: g.variationId,
        variationLabel: g.variationLabel,
        // Expose scalable fields directly on item (for guest path)
        isScalable: g.isScalable,
        scaleUnit: g.scaleUnit,
        scaleStep: g.scaleStep,
        minOrderQty: g.minOrderQty,
        maxOrderQty: g.maxOrderQty,
        product: {
          id: g.productId,
          name: g.name,
          slug: "",
          images: g.image ? [g.image] : [],
          price: g.price,
          pricePerUnit: g.isScalable ? g.price : undefined,
          isScalable: g.isScalable,
          scaleUnit: g.scaleUnit,
          scaleStep: g.scaleStep,
          minOrderQty: g.minOrderQty,
          maxOrderQty: g.maxOrderQty,
          stockQuantity: g.stockQuantity,
          status: "ACTIVE" as const,
          sku: g.sku || "",
        },
      }));

  return {
    items: displayItems,
    subtotal: store.subtotal,
    itemCount: store.itemCount,
    isLoading: store.isLoading,
    isOpen: store.isOpen,
    isGuest: !isAuthenticated,
    guestItems: store.guestItems,
    openCart: store.openCart,
    closeCart: store.closeCart,
    toggleCart: store.toggleCart,
    addToCart,
    updateQuantity,
    removeFromCart,
    clearCart,
    fetchCart: store.fetchCart,
  };
}
