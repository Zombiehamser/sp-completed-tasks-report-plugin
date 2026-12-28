# Completed Tasks Report for Super Productivity

[Русская версия](README.ru.md)

Review completed tasks by project and day in [Super Productivity](https://super-productivity.com). Choose a week, month or custom date range. Open a task and its project from the preview, or save the report as a standalone HTML file or PDF.

[Download the latest release](https://github.com/Zombiehamser/sp-completed-tasks-report-plugin/releases/latest) · [All releases](https://github.com/Zombiehamser/sp-completed-tasks-report-plugin/releases) · [MIT license](LICENSE)

Version 1.2.9 preserves archived project names and checks font coverage before exporting PDF.

## Features

- Groups completed tasks and subtasks by project and completion date. Includes archived tasks and keeps the names of archived projects in the preview, HTML and PDF.
- Shows tags, actual completion time, planned dates and deadlines. Flags late completion separately for the plan and the deadline.
- Shows a subtask beneath its parent, with the parent's status for context. Counts each task on its own completion date.
- Lets you expand or collapse days within a project. HTML preserves those controls and works offline. PDF includes every day.
- Offers English by default and Russian in the plugin settings. Dates and times follow the device time zone. The report displays the zone used.

## Screenshot

The screenshot shows fictional projects, tags and tasks in an isolated Super Productivity profile.

![Completed Tasks Report preview with demonstration tasks, tags, deadlines and a subtask](docs/images/completed-tasks-report.png)

## Install or update

1. Download the installable ZIP from the [latest release](https://github.com/Zombiehamser/sp-completed-tasks-report-plugin/releases/latest). The release also includes a SHA-256 checksum.
2. Open **Settings → Plugins**, select the ZIP and enable **Completed Tasks Report**. Uploading a newer ZIP updates the existing plugin.
3. Open **Completed Tasks Report** from the app menu or use the checklist icon. Choose the inclusive date range and select **Generate report**.
4. Use **Save HTML…**, **Download HTML** or **Save PDF…**, depending on the client. To switch languages, open the settings gear on the plugin card.

In the preview, click a task title to open its project and show its details. Archived tasks open in a read-only view within the report.

## Compatibility and saving

Requires Super Productivity **19.3.1 or later**. The report, task navigation and both exports were tested in Chromium with Super Productivity 19.3.1 and a 20.2.0 test build.

- **HTML on the web:** Uses the system picker when available, or downloads through the public Super Productivity API. The client controls the download destination.
- **PDF:** Writes a binary PDF through the system picker or the desktop app’s native save dialog. If that dialog offers a JSON filter, select **All Files** and keep the .pdf extension.
- **PDF font coverage:** The embedded Roboto fonts support Latin, Cyrillic and Greek text, but lack many other characters, including emoji and Chinese, Japanese, Korean, Hebrew and Arabic text. If any report text uses an unsupported character, the plugin warns you before opening the save dialog and offers HTML. HTML preserves the text and uses the browser’s available fonts.
- **Android and iOS apps:** Saving both formats requires a Super Productivity build with native `FileExport` support behind the shared `PluginAPI.downloadFile` helper ([PR #12252](https://github.com/super-productivity/super-productivity/pull/12252)). Earlier test builds with `PluginAPI.saveFileToDevice` are also supported. Older mobile versions show a preview with a notice about file export.

## Build from source

Requires Node.js 20+ and Python 3.

```sh
npm ci --ignore-scripts
python3 -m pip install -r requirements-build.txt
npm test
npm run build
```

Install the ZIP at dist/completed-task-report.zip. Release assets use the versioned filename. The ZIP bundles the PDF engine and optimized Roboto WOFF2 fonts (SIL Open Font License 1.1) for local report generation. The build minifies JavaScript and CSS and checks the 1 MiB limit for the cached plugin files.

## Privacy and support

The plugin reads tasks, archived tasks and tags through the Super Productivity API. To include archived project names it calls `getAppState()`, which returns a broader snapshot of the app. The report uses only the project IDs and titles from that snapshot. Reports are generated on the device and written when you choose to save. The plugin does not upload task data.

[Report an issue](https://github.com/Zombiehamser/sp-completed-tasks-report-plugin/issues) with your Super Productivity version, platform and reproduction steps using sample tasks.

The plugin code and icon use the [MIT license](LICENSE). The ZIP includes the licenses for pdfmake, its bundled dependencies and the Roboto fonts.
