# Push Notification Troubleshooting Guide

Use the **Notification health** panel on `/reminders` or `/settings` first to verify whether permission, service worker registration, device subscription, and server keys are all green, then tap **Send test push now**.

---

## Android Chrome / Brave / Edge

1. **Notifications site setting blocked or silent**
   - Tap the **Lock / Site settings** icon in Chrome's address bar on `contestbell` -> **Permissions** -> **Notifications** -> **Allow**.
   - Also check Android **Settings -> Apps -> Chrome -> Notifications** -> make sure **Sites** notifications are enabled (not silenced or minimized).
2. **Battery saver / Adaptive battery restrictions**
   - Android Battery Saver or OEM killers (Xiaomi MIUI, Samsung OneUI, Oppo/Vivo, OnePlus) can delay or suppress FCM high-priority wakeups when the screen is off.
   - Open **Android Settings -> Apps -> Chrome -> App battery usage** and set it to **Unrestricted** (or disable Battery Optimization for Chrome).
3. **Browser was force-stopped**
   - If you explicitly **Force stop** Chrome in Android Settings, Android stops all background broadcasts including Web Push until you open Chrome once again.
4. **Expired push endpoint**
   - In the **Notification health** panel, if *Device on server* says **Missing**, tap **Turn off** and **Enable alerts** again on `/reminders`.

---

## Desktop Chrome / Edge / Arc

1. **Browser must be running (OS process alive)**
   - Web Push delivers with tabs closed as long as the browser process (or Chrome's background mode) is running.
2. **Windows Focus Assist / macOS Do Not Disturb**
   - If `"Send test push now"` says `"Delivered to the push service for 1 device"` (`HTTP 201`) cleanly, Chrome received the message — check **Windows Notification Center** or **macOS Notification Settings for Chrome/Edge** if the banner didn't pop visually.
3. **Browser notification permission**
   - Click the tune/lock icon left of the URL -> set **Notifications** to **Allow** and reload.

---

## iPhone / iPad (iOS 16.4+)

1. **Add to Home Screen is mandatory**
   - Apple blocks Web Push inside regular Safari browser tabs.
   - Tap **Share -> Add to Home Screen -> Add**, then close Safari and open **ContestBell** from the Home Screen icon.
2. **Enable notifications inside the installed Home Screen app**
   - Inside the standalone Home Screen ContestBell app, open **My Reminders** and tap **Enable alerts** when prompted by iOS.
3. **Low Power Mode & Notification Summary**
   - Under iOS **Settings -> Notifications -> ContestBell**, enable **Allow Notifications** with **Immediate Delivery** (not Scheduled Summary) and banners/sounds turned on.
