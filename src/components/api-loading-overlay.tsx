"use client";

import { useEffect, useState } from "react";
import { subscribeApiLoading } from "@/lib/api-store";
import { LoadingOverlay } from "@/components/loading-overlay";

/** Overlay global: tampil saat ada request API yang berlangsung >400ms. */
export function ApiLoadingOverlay() {
  const [show, setShow] = useState(false);
  useEffect(() => subscribeApiLoading(setShow), []);
  return <LoadingOverlay show={show} text="Memuat / menyimpan data..." />;
}
