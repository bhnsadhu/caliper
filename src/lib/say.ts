/** Spoken directions, for when the phone is two metres away. */
export function say(text: string, on: boolean): void {
  if (!on || !("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-US";
  u.rate = 1.05;
  speechSynthesis.speak(u);
}
/** Safari only speaks after a tap, so the tap that opens the camera says nothing, out loud. */
export function unlockVoice(): void {
  if ("speechSynthesis" in window) speechSynthesis.speak(new SpeechSynthesisUtterance(""));
}
