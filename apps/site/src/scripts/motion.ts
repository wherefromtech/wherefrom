/* Small page behaviours: reveal on scroll, counting numbers, copy buttons. Nothing is stored. */

const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Reveal blocks as they scroll into view.
const reveals = document.querySelectorAll<HTMLElement>("[data-reveal]");
if (still || !("IntersectionObserver" in window)) {
  for (const el of reveals) el.dataset.reveal = "in";
} else {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        (entry.target as HTMLElement).dataset.reveal = "in";
        observer.unobserve(entry.target);
      }
    },
    { rootMargin: "0px 0px -8% 0px" },
  );
  for (const el of reveals) observer.observe(el);
}

// Count numbers up from zero the first time they are seen.
const counters = document.querySelectorAll<HTMLElement>("[data-count]");
const run = (el: HTMLElement) => {
  const target = Number(el.dataset.count);
  if (!Number.isFinite(target) || still) return;
  const start = performance.now();
  const duration = 1100;
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - (1 - t) ** 3;
    el.textContent = String(Math.round(target * eased));
    if (t < 1) requestAnimationFrame(step);
  };
  el.textContent = "0";
  requestAnimationFrame(step);
};
if (!still && "IntersectionObserver" in window) {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        run(entry.target as HTMLElement);
        observer.unobserve(entry.target);
      }
    },
    { threshold: 0.6 },
  );
  for (const el of counters) observer.observe(el);
}

// Copy buttons: copy the text of the element named in data-copy, or the nearest code block.
for (const button of document.querySelectorAll<HTMLButtonElement>("button[data-copy]")) {
  const label = button.textContent;
  button.addEventListener("click", async () => {
    const id = button.dataset.copy;
    const source = id
      ? document.getElementById(id)
      : button.closest(".codewrap")?.querySelector("pre");
    const text = source?.textContent?.trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = button.dataset.done ?? "Copied";
    } catch {
      button.textContent = button.dataset.fail ?? "Select and copy";
    }
    button.dataset.state = "done";
    window.setTimeout(() => {
      button.textContent = label;
      delete button.dataset.state;
    }, 1800);
  });
}

/* Footer clocks: local time in Bremen and San Francisco. */
const clocks = document.querySelectorAll<HTMLElement>("[data-tz]");
const tick = () => {
  for (const el of clocks) {
    const zone = el.dataset.tz;
    if (!zone) continue;
    const parts = new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: zone,
    }).formatToParts(new Date());
    const hour = parts.find((p) => p.type === "hour")?.value ?? "--";
    const minute = parts.find((p) => p.type === "minute")?.value ?? "--";
    el.innerHTML = `${hour}<span class="tick">:</span>${minute}`;
  }
};
if (clocks.length) {
  tick();
  setInterval(tick, 15000);
}
