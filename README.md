# Soap Workshop

An offline desktop app for running a one-person handmade soap studio. It is used
on Windows and developed on macOS or Linux. The interface is in Traditional
Chinese.

- **Stock:** raw materials and products, with the history behind every number
- **Production:** recipes, and batches from the first pour through curing to stock
- **Sales:** customers and their history, orders, and payments that come later
- **Purchasing:** suppliers, cost per bar, and warnings before materials expire
- **Overview:** yearly figures and margins, a shopping list, and printed labels

Built with Tauri 2, React and SQLite.

## Development

You need Node.js 22.18 or later, Rust 1.97 or later, and the
[Tauri system libraries](https://v2.tauri.app/start/prerequisites/).

```bash
npm run setup   # install dependencies
npm run dev     # run the app with sample data
```

Checks, also run on Windows and Linux for every push:

```bash
npm --prefix frontend run typecheck
npm --prefix frontend test
npm --prefix frontend run build   # needed once before the Rust checks
cargo clippy --all-targets -- -D warnings
cargo test
```

Changing the database? Read the
[migration guide](src-tauri/src/db/migrations/migration.md).

## Windows release

1. Set the new version in `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`.
2. Push a tag such as `v0.1.0`, or run **Windows installer** from the GitHub
   Actions tab.
3. Download the `soap-workshop-installer` artifact from that run.
4. Go through the checklist below before using it for real records.

The installer needs no administrator rights. It is not signed, so Windows
SmartScreen warns about it: choose **More info**, then **Run anyway**. Windows 11
Smart App Control may block it completely; check this on the studio PC.

### Checklist

- [ ] Installs and starts without a console window or sample data
- [ ] Add, edit and move stock, typing with a Chinese input method
- [ ] Make a batch from a recipe, finish it and check the stock
- [ ] Take an order, deliver it, record a part payment, then cancel it
- [ ] Print a sheet of labels and the shopping list
- [ ] Export to Excel and open the file
- [ ] Settings: choose a second backup folder and find the copy in it
- [ ] Back up, change something, restore, and see the change undone
- [ ] Install over the previous version and find the data intact
- [ ] Readable at 125% and 150% display scaling

## Where the data is

| | Windows | macOS |
|---|---|---|
| Database | `%APPDATA%\studio.winnie.soapworkshop\soap.db` | `~/Library/Application Support/studio.winnie.soapworkshop/soap.db` |
| Backups | `backups` folder next to the database | same |
| Logs | `%LOCALAPPDATA%\studio.winnie.soapworkshop\logs` | `~/Library/Logs/studio.winnie.soapworkshop` |

The app makes a backup on the first launch of each day and keeps 14. It also
makes one before every upgrade and restore. If the database can't be opened, the
app offers to restore a backup or start with an empty database, and keeps the
damaged file.

Backups contain customers' contact details, so keep them somewhere private. The
Excel export leaves those details out.

Never change the app identifier after release: it decides these folders.
