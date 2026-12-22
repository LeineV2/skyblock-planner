# SkyBlock Planner

A Hypixel SkyBlock planner for Windows 11: recipes, skills, Slayers, dungeons, HOTM builds, events and the current mayor. Your progress is saved on your own PC.

## Install

1. Download `SkyBlock-Planner-Setup-….exe` from the [latest release](https://github.com/verplent/skyblock-planner/releases/latest).
2. Run it. The installer isn't code-signed, so Windows may show "Windows protected your PC". Choose **More info**, then **Run anyway**.

**Coming from the HTML version?** Click **Export backup** there, then **Import backup** in the app.

## Updates

The app looks for a new version each time it starts and downloads it in the background. The update installs when you close the app, so the next start runs the new version. The version number is in the title bar.

## Change the planner

| Folder | What's in it |
| --- | --- |
| `src/index.html`, `src/css`, `src/js` | The planner's page, styles and code |
| `src/data` | Recipes, items, mobs, guides and icons |
| `app/main.js` | The Windows window and the updater |

You need [Node.js](https://nodejs.org) 22.12 or newer:

```
npm install
npm start
npm test
```

Every change that reaches `main` is built, tested on Windows and published as a new release, which installed apps then pick up. The last part of the version number goes up by itself. Change the first two parts in `package.json`.

## License

The code is under the [MIT license](LICENSE). Game data, wiki text and artwork belong to others and keep their own licenses, listed in [licenses](licenses/README.md). This is an independent fan project, not affiliated with Hypixel or Mojang.
