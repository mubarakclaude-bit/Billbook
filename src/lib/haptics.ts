// A small buzz under the finger when something important happens (saving an estimate, raising a bill).
// Android: the Vibration API. iPhone (iOS 18+): Safari has no Vibration API, but toggling a hidden
// switch-style checkbox makes the system tap, which is the only haptic a web page can trigger there.

type Kind = "tap" | "success" | "error";

const PATTERNS: Record<Kind, number | number[]> = { tap: 10, success: [12, 60, 24], error: [40, 50, 40, 50, 40] };

function iosTap() {
  const label = document.createElement("label");
  const input = document.createElement("input");
  input.type = "checkbox";
  input.setAttribute("switch", "");
  label.style.display = "none";
  label.appendChild(input);
  document.body.appendChild(label);
  label.click();
  label.remove();
}

export function haptic(kind: Kind = "tap") {
  try {
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      navigator.vibrate(PATTERNS[kind]);
      return;
    }
    if (typeof document === "undefined") return;
    iosTap();
    if (kind !== "tap") setTimeout(iosTap, 120);
    if (kind === "error") setTimeout(iosTap, 240);
  } catch {
    // No haptics on this device; nothing to do
  }
}
