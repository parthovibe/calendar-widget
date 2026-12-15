# Calendar Widget (version 0.3.2)

A desktop calendar and to-do widget for Windows 10.

## How to run it

1. Install **Node.js** (LTS version) from https://nodejs.org. You only do this once.
2. Double-click **Install and Run.bat**.
The first time it downloads what it needs (a few minutes, needs internet). After that it opens instantly.

If you are updating from version 0.1, unzip this over the old folder (or into a new one). Your tasks and settings are kept, because they are saved separately (see "Where your data is saved").

## What is new in 0.3.2 (lighter on CPU and memory)

* **Save memory** switch in Settings (on by default): the widget no longer starts a separate graphics process. This roughly halves that process's memory. It applies after you restart the widget. If the widget ever looks wrong (flicker, no transparency), turn it off and restart, or start **Run in Safe Mode.bat**, which always keeps the graphics on.
* The clock now wakes up once a minute instead of every second.
* The mouse listener that lets you click through the desktop icon layer now ignores most mouse-move events, so moving the mouse anywhere costs far less.
* Long My Tasks lists show the first 60 per section with a "Show more" button; the screen is not redrawn when a sync changed nothing; memory limits for the page are lower.

## What is new in 0.3.1

* **Load the JSON key file** from Google in Settings instead of typing the Client ID and secret (you can also paste the JSON text).
* **Dark theme is now pure black.**
* Background transparency now goes up to **95%**.

## What is new in 0.3

* **Google Calendar and Google Tasks, two-way.** Open **Settings -> Google Calendar and Tasks** and follow **Open the setup guide** (one-time, about 10 minutes; in the guide choose the **Personal** audience if Google offers it, so the sign-in does not expire every week).
* All your Google calendars appear, **each in its own color**, including holidays, birthdays and shared calendars. Untick any of them in Settings to hide it. Calendars you can only view are read-only here.
* **Repeating events** show on every date. Change them in Google Calendar (they are read-only in the widget).
* Your existing widget items are **uploaded to Google** the first time (events to your main calendar, tasks to Google Tasks) and then kept in sync. Sync runs at start, every 5 minutes, shortly after you change something, and with the sync button (or **Sync now**). If you edit the same item in both places, the newest edit wins. Nothing is deleted on Google unless you delete it in the widget. Offline editing is fine; it syncs when the internet is back.
* **Disconnect** only signs out. Everything stays in the widget.
* **Main color** (Settings) with color swatches or any color you like, in both themes. **Holiday date color** is also changeable (red by default).
* Day names are now centered over their columns.
* **My Tasks** panel (checkmark button, top right): overdue first, then by date, then tasks with no date. Tick tasks and subtasks right there, add a task in the box at the top, and show or hide completed tasks.
* **Time on tasks.** It is kept only in the widget; Google receives the date only.
* **Notes** on tasks and events (a small note icon marks items that have notes).
* **Subtasks** in the task window. The chip shows progress such as 2/3.

Where things are saved: `google-auth.bin` (your Google keys and sign-in, encrypted by Windows) is added next to `widget-data.json`.

## What is new in 0.2.1

* **Locked means click-through.** When you press the lock button, the widget ignores everything: clicks, drags, right-clicks, keyboard and dropped files. Your desktop icons, files and selection work exactly as if the widget was not there. **Only the lock button reacts**, so you can unlock it. (You can also use "Unlock widget" in the tray menu.)
* While locked, Ctrl + Alt + C and the tray "Edit" item do nothing; unlock first.

## What is new in 0.2

* **Attached to the desktop.** The widget sits on the desktop layer, so your desktop icons and shortcuts are drawn **on top of it**.
* **Click it directly.** Clicks on the widget are passed through the icon layer, so you use it as before.
* **Edit mode.** To type something, the widget lifts to the front and goes back under the icons when you finish. You can also lift it yourself: press **Ctrl + Alt + C** or click the **tray icon** (near the clock). Do either again, or click elsewhere, to put it back.
* **Background transparency slider** in Settings, from solid to almost see-through. It changes only the background; text, tasks and the clock stay sharp.
* **Move and resize** use the top bar and the edges and corners (new handles), because a see-through window has no normal frame.

## Using it

* **Click a date** to add an event or a task. **Click an item** to edit or delete it.
* **Tick the box** next to a task to mark it done.
* **"+N more"** opens the full list for that day.
* **Drag the top bar** to move the widget. **Drag an edge or corner** to resize it.
* Top-right buttons: My Tasks, sync (after connecting Google), light/dark theme, lock (click-through), settings.
* Keyboard: Left and Right arrows change the month, **T** jumps to today.
* Tray icon menu: edit, desktop position, reset position and size, open data folder, quit.

## Things to know

* **Unlocked, the widget takes the clicks on top of it**, so desktop icons that sit under it cannot be clicked. **Lock it** (lock button, top right) and everything passes through to the desktop again.
* Settings has **Desktop position**: *Under desktop icons* (new) or *Behind windows* (like version 0.1). The line below it tells you what is actually happening.
* **If the widget disappears or looks wrong**, double-click **Run in Safe Mode.bat**. It starts the widget behind your windows without attaching to the desktop. You can also use the tray menu: Desktop position, Behind windows.
* **Reset position and size** in the tray menu brings it back if it ends up off screen.
* If Ctrl + Alt + C does not work, another program is using it. The tray icon always works.

## Where your data is saved

`%APPDATA%\\Calendar Widget\\` (paste that into the File Explorer address bar, or use "Open data folder" in the tray menu).

* `widget-data.json` holds your tasks, events and settings. Copy it to back up.
* `widget-log.txt` is a small log. If something misbehaves, send me this file.

## Make a normal installer (optional)

Double-click **Build Installer.bat**. When it finishes, the `dist` folder contains a Setup file you can install like any other program.

## Not in this version yet

Reminders, recurring tasks you create yourself, time blocking, and file attachments.

