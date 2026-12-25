# SkyBlock Planner

A Hypixel SkyBlock planner for Windows 11: recipes, skills, Slayers, dungeons, HOTM builds, events and the current mayor. Your progress is saved on your own PC.

## Install

1. Download `SkyBlock-Planner-Setup-….exe` from the [latest release](https://github.com/verplent/skyblock-planner/releases/latest).
2. Run it. The installer isn't code-signed, so Windows may show "Windows protected your PC". Choose **More info**, then **Run anyway**.

**On Linux (x86_64):** download `install-linux.sh` from the [latest release](https://github.com/verplent/skyblock-planner/releases/latest) and run `sh install-linux.sh`. It puts the app in `~/Applications` and adds it to your app launcher. If your system has WebKitGTK (`libwebkit2gtk-4.1`), the app runs on it instead of the older one inside the AppImage, which draws far fewer frames on some PCs; `sh install-linux.sh --appimage` keeps the AppImage's own. Sounds then need your system's GStreamer good plugins. `sh install-linux.sh --uninstall` removes the app and keeps your progress. The AppImage itself is in the release too, as `SkyBlock-Planner-x86_64.AppImage`. AppImages need FUSE (the `fuse2` or `libfuse2` package).

**Coming from the HTML version?** Click **Export backup** there, then **Import backup** in the settings menu at the top right of the app.

## Updates

The app looks for a new version each time it starts and downloads it in the background. Click **Update to …** at the top right to switch right away, or just carry on: the next start runs the new version. The button also checks for updates whenever you click it. Your progress stays. The version number is in the title bar.

To get changes before they are released, turn on **Update to Actions builds instead of releases** in the settings menu. The app then follows the newest build of this repository's own branches that passed its tests in [GitHub Actions](https://github.com/verplent/skyblock-planner/actions), which can contain unfinished work. Builds of pull requests from forks are never offered. Turn it off to go back to the latest release.

A rare update changes the app itself and not only its pages. The button then also runs the installer, and the planner closes and starts again by itself. If something on your PC stops the installer, the button says **Download …** afterwards and opens the download page. On Linux the button replaces the AppImage in the same way. Versions up to 9.0.95 can't do that yet: run `install-linux.sh` once more there.

**Coming from version 9.0?** Those versions ran on Electron. Install the latest release once by hand. It replaces the old app and takes over your progress, settings and API key at its first start. On Linux it takes over the progress and settings, and the API key has to be entered again.

## Themes

The settings menu has three themes: **Ember**, **Burgundy** and **Glass**. Glass makes the whole window see-through, so your wallpaper and whatever else is behind the planner shows. Its **Opacity** slider goes from almost clear to solid. What is behind the window is not blurred, only what is behind the menus in the planner. The **color wheel** below it sets the color of the glass: around the wheel for the color, further out for a stronger one.

- What is behind the window can't be blurred.
- A glass window has no Windows title bar. Drag it by the bar at the top.

## Your player

Type your Minecraft name under **Your player** in the settings menu. The planner then loads your SkyBlock profile when it starts, every 5 minutes, when you come back to its window, and when you click **Sync now**. If you have several profiles, choose one there.

- **Recipes** count the materials in your inventory, ender chest, backpacks, vault, bags and sacks, and your coins and essence. Items that can be made from one other item count too: 320 Enchanted Diamonds are enough for a Refined Diamond.
- **Every recipe** says how many of each ingredient you have, in green once it is enough. This counts the item itself, not what you could make it from. Bits, copper, medals and other currencies that are not items are left out.
- **Pinned recipes** have an order. Number 1 gets your items first, and the next ones only get what is left, so nothing counts twice. Drag a card or use its arrows to change the order, and set its **Quantity** to make several of an item.
- **Accessories, gear, HOTM perks, attributes, essence upgrades, skills, Slayers, dungeons and collections** are filled in from the profile. A lower accessory of a family counts as done when you have a higher one. What you ticked by hand stays. Levels and collection amounts you typed in are replaced by the real ones.
- Gemstones and reforges on your gear still have to be ticked by hand, and items in the museum don’t count as items you have.
- The game only shares your items if the API settings in the SkyBlock menu are on. Hypixel can take a few minutes to publish a change.

## Calculator

Type a calculation into the search bar at the top, like `64 * 1.5k`, and the result shows right below it. **Enter** copies it and keeps it in the bar, so you can go on with it.

- `+ - * / ^ ( )` work, and `x` also means times.
- `k`, `m`, `b` and `t` stand for thousand, million, billion and trillion.
- `5m - 1.25%` takes 1.25% off the 5 million.
- Start with `=` to turn a single amount like `=2.5m` into a full number.

## Order of the lists

Lists follow the progression path: what you can get early comes first, and an upgrade follows the item it is made from, like Titanium Talisman, Ring, Artifact and Relic. The order comes from Heart of the Mountain tiers, recipes, requirements, rarity and the stages of Hypixel's museum (`src/js/progression.js`). Your pinned recipes, to-do list and value tracker keep your own order, and the calendar goes by time.

## Item value tracker

Right-click any item in the planner and choose **Track value**. The tracker shows its live Bazaar and Auction House prices from [Hypixel's public API](https://api.hypixel.net/), which has new Bazaar prices every 20 seconds and new auctions every minute.

- **Price alert:** type a value on an item's card, like `1.5m`, choose the price to watch and click **Set**. A pop-up shows once when the price reaches it, from above or below. The planner has to be open, but it can be minimized. The main switch and the sound under **Notifications** count for these too.
- Live prices only load while the tracker is open or an alert is waiting, because the Auction House alone is about 60 MB. For alerts alone, the Bazaar loads once a minute, and the whole Auction House once an hour with only the changes in between. The app reads all of it when you open the tracker and every 10 minutes after that, and only the changes in between.
- Hypixel only publishes the auction sales of the last minute. "Sold for" therefore covers the sales of the last 7 days that happened while the app was open.

## Museum

**Museum** in the sidebar lists every item and set you can donate, with the SkyBlock XP it gives, your progress in each category and the next milestone.

- It syncs with **your player** from the settings. Hypixel only shows a museum to apps with an API key, so add your free one with **Add API key** on the page. Everything Hypixel lists in your museum is then ticked by itself.
- Items you took out again stay registered. They are ticked too when Hypixel still lists them, when the planner saw them in the museum before, or when you have them, because the game marks them.
- Without a key, only the marked items are ticked. An upgrade keeps the mark of the item it was made from, so there only the first tier is ticked. You can tick the rest by hand.
- Hypixel doesn’t always list every donation. Type the **Museum XP in the game** from your SkyBlock level menu, and the total, levels and milestone are right even if ticks are missing. **Tick all shown** ticks the whole list at once, for example a category that is almost full.
- An upgrade also counts for the items it is made from, so ticking Pumpkin Dicer Mk. III ticks the two before it.
- **Ready to donate** shows what is in your synced inventory and storage but not in the museum yet.

## Kat pet care

**Kat pet care** in the sidebar lists what Kat needs to upgrade each pet, with the pet's stats at level 1 and level 100 and its bonus effects. The page of a pet shows the same for that pet.

## Timer overlay

The clock button at the top right opens a small timer that stays on top of the game. Scroll over the hours, minutes or seconds to change them, also while the timer runs. Drag it by the dots on its left edge.

- Minecraft has to run in a window or in borderless fullscreen. Nothing can show on top of its exclusive fullscreen.
- The game holds the mouse while you play, so open the chat or your inventory to use the timer.

## Notifications

Open **Notifications** in the settings menu to get a pop-up before an event starts. Every event has its own switch, and you choose how long before the start it shows and whether it makes a sound.

- The pop-up vanishes after 5 seconds. It stays on top of the game under the same conditions as the timer overlay. It never takes the keyboard from the game.
- The planner has to be open, but it can be minimized.
- Fishing Festival and Stock Exchange only show up while the mayor or minister has that perk, so they need an internet connection.

## Player inspector

**Player inspector** in the sidebar shows any player by Minecraft name: skills, Slayers, dungeons, networth, bank, armor, inventory, ender chest, backpacks, bags and pets. Click **Mark player** to open someone with one click next time.

- Players load without an API key, through the same Hypixel proxy that the [Stray](https://github.com/camberX/Stray) mod uses (`hypixel.odtheking.com`). If it can't answer, the planner uses its own small server, which has a key ([`server`](server/README.md) explains how to set it up), or your own key. Get one for free at [developer.hypixel.net](https://developer.hypixel.net/) and paste it into the page once. The app encrypts it on your PC, sends it only to Hypixel and leaves it out of backups. Never put a key into this repository.
- With a key or the server, the museum counts toward the networth too. The proxy has no museum.
- Click **Load … into HOTM Calculator** under Heart of the Mountain to copy one of the player's HOTM trees into an empty loadout of the HOTM Calculator. When Hypixel leaves out a player's HOTM XP, the tier is estimated from their perks and powder and shown as ~N.
- The networth comes from [SkyHelper-Networth](https://github.com/Altpapier/SkyHelper-Networth) and its price list, so it can differ a little from other sites.
- Players choose in the game which parts of their profile others can see. The page says when something is hidden.

## Change the planner

| Folder | What's in it |
| --- | --- |
| `src/index.html`, `src/css`, `src/js` | The planner's page, styles and code |
| `src/data` | Recipes, items, mobs and guides |
| `src/icons` | The item icons. The files in `src/data` name them. Keep new ones here too, because icons inside the data files make the app start slowly |
| `server` | The optional server that loads players without a key on every PC. It is not part of the app |
| `src-tauri` | The app itself, in Rust with [Tauri](https://tauri.app): its window (`window.rs`), the timer overlay (`timer.rs`), the event pop-ups (`notifications.rs`), the connection to Hypixel (`players.rs`, `key.rs`), the updater (`updater.rs`, `pages.rs`) and what it takes over from version 9.0 (`import.rs`) |
| `players-worker` | Reads a player's profile and works out the networth. `npm run bundle` makes one file for the page from it |

You need [Node.js](https://nodejs.org) 22.12 or newer, [Rust](https://rustup.rs) and what [Tauri needs](https://tauri.app/start/prerequisites/):

```
npm install
npm start
```

The tests run the finished app and only work on Windows:

```
npm run dist
npm test
```

On Linux, `xvfb-run -a dbus-run-session npm run test:linux` starts and uses the real app. It needs the packages `webkit2gtk-driver` and `xvfb`, and a build from `npm run dist -- --no-bundle`. GitHub runs it on the AppImage with every build.

Every change that reaches `main` is built, tested on Windows and published as a new release, which installed apps then pick up. The last part of the version number goes up by itself. Change the first two parts in `package.json`.

Installed apps only load new pages (`src`), without an installer. If you change `src-tauri` in a way that the pages depend on, or that users need, raise `native` in `package.json` by one. The update button then runs the installer on Windows, and replaces the AppImage on Linux.

## License

The code is under the [MIT license](LICENSE). Game data, wiki text and artwork belong to others and keep their own licenses, listed in [licenses](licenses/README.md). This is an independent fan project, not affiliated with Hypixel or Mojang.
