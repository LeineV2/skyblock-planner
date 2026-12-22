# SkyBlock Planner

A Hypixel SkyBlock planner for Windows 11: recipes, skills, Slayers, dungeons, HOTM builds, events and the current mayor. Your progress is saved on your own PC.

## Install

1. Download `SkyBlock-Planner-Setup-….exe` from the [latest release](https://github.com/verplent/skyblock-planner/releases/latest).
2. Run it. The installer isn't code-signed, so Windows may show "Windows protected your PC". Choose **More info**, then **Run anyway**.

**Coming from the HTML version?** Click **Export backup** there, then **Import backup** in the settings menu at the top right of the app.

## Updates

The app looks for a new version each time it starts and downloads it in the background. Click **Update to …** at the top right to switch right away, or just carry on: the next start runs the new version. The button also checks for updates whenever you click it. Your progress stays. The version number is in the title bar.

Versions up to 9.0.11 updated in another way that Windows could block. If you have one of those, install the latest release once by hand.

## Change the planner

| Folder | What's in it |
| --- | --- |
| `src/index.html`, `src/css`, `src/js` | The planner's page, styles and code |
| `src/data` | Recipes, items, mobs, guides and icons |
| `app` | The Windows window (`main.js`) and the updater (`updater.js`, `boot.js`) |

You need [Node.js](https://nodejs.org) 22.12 or newer:

```
npm install
npm start
npm test
```

Every change that reaches `main` is built, tested on Windows and published as a new release, which installed apps then pick up. The last part of the version number goes up by itself. Change the first two parts in `package.json`.

## License

The code is under the [MIT license](LICENSE). Game data, wiki text and artwork belong to others and keep their own licenses, listed in [licenses](licenses/README.md). This is an independent fan project, not affiliated with Hypixel or Mojang.
