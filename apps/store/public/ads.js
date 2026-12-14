// Request the manual AdSense unit when the reader approaches its reserved space.
(() => {
  "use strict";
  const wrap = document.querySelector("[data-ad-slot-wrap]");
  const unit = wrap?.querySelector("ins.adsbygoogle");
  if (!unit) return;

  const collapse = () => {
    wrap.hidden = true;
    status.disconnect();
  };
  const status = new MutationObserver(() => {
    if (unit.dataset.adStatus === "unfilled") collapse();
  });

  function requestAd() {
    status.observe(unit, { attributes: true, attributeFilter: ["data-ad-status"] });
    const provider = document.createElement("script");
    provider.async = true;
    provider.crossOrigin = "anonymous";
    provider.fetchPriority = "low";
    provider.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(unit.dataset.adClient)}`;
    provider.addEventListener("error", collapse, { once: true });
    provider.addEventListener("load", () => {
      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      } catch {
        collapse();
      }
    }, { once: true });
    document.head.append(provider);
  }

  if ("IntersectionObserver" in window) {
    const viewport = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || !wrap.getClientRects().length) return;
      viewport.disconnect();
      requestAd();
    }, { rootMargin: "300px 0px" });
    viewport.observe(wrap);
  } else if (wrap.getClientRects().length) {
    requestAd();
  }
})();
