declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

let gaInitialized = false;

export function initAnalytics(): void {
  const measurementId = import.meta.env.VITE_GA_MEASUREMENT_ID?.trim();
  if (!measurementId || gaInitialized) {
    return;
  }

  gaInitialized = true;
  window.dataLayer = window.dataLayer ?? [];
  window.gtag = function gtag() {
    // gtag.js requires the native Arguments object in dataLayer, not a rest-parameter Array
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer?.push(arguments);
  };

  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  document.head.appendChild(script);

  window.gtag("js", new Date());
  window.gtag("config", measurementId, {
    send_page_view: true,
  });
}

export function trackEvent(
  eventName: "upload_receipt" | "create_expense" | "view_receipt" | "delete_expense",
  params?: Record<string, string | number | boolean>
): void {
  if (typeof window.gtag === "function") {
    window.gtag("event", eventName, params ?? {});
  }
}
