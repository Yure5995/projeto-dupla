"use client";

import { useEffect, useState } from "react";
import { offlineCopy } from "./copy";

// Instala o service worker (public/sw.js) e avisa quando a internet cai (M7-19, RNF-DES-02).
// Só em produção: no `pnpm dev` os arquivos mudam a todo momento e uma cópia velha atrapalharia.
export function OfflineSupport() {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  if (!offline) return null;
  return (
    <p className="offline-banner" role="status">
      {offlineCopy.banner}
    </p>
  );
}
