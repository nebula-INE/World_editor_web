# Axral WorldCode Desktop

The desktop application uses the same React + TypeScript UI and core logic as the browser application.

The desktop shell is Electron. The Python/PySide6 files (`main.py`, `core/`, and `ui/`) are retained as legacy/reference code; they are no longer used to produce the desktop installers.

## Requirements

- Node.js 22 or later
- npm

## Run the desktop application locally

```bash
npm install
npm run desktop
```

This command compiles the Vite application and starts it in Electron.

## Build an installer

```bash
npm install
npm run build:desktop
```

Installers are written to `release/`.

| Platform | Output |
| --- | --- |
| Windows x64 | NSIS `.exe` installer |
| macOS Intel + Apple Silicon | `.dmg` and `.zip` |
| Linux x64 | `.AppImage` and `.deb` |

The GitHub Actions workflow named **Build Axral WorldCode Desktop (JavaScript)** packages each platform and uploads the installer files as workflow artifacts.

## File operations and security

- Open uses the operating system's file picker through the browser file input.
- Markdown, project JSON, and canonical JSON downloads use Electron's native Save dialog.
- A fixed `axral://worldcode/` origin keeps browser storage stable across AppImage launches.
- The renderer has Node integration disabled, context isolation enabled, and sandboxing enabled.
- External HTTP(S) links are opened in the system browser.

The CI macOS packages are not code-signed or notarized. Signing credentials can be added later for public distribution.
