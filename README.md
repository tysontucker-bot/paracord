# Paracord

Classroom behavior data that stays on your phones. No accounts, no spreadsheet, no server.

- **Teacher phone** holds the full record: charts, ABC summaries, spreadsheet exports and backups.
- **Aide phones** log behaviors (tap a student → + / − → Submit, with an optional ABC step) and send them to the teacher by AirDrop file or by showing QR codes.
- **Card Match**: matching, listener, imitation and tact card sets with prompting, reinforcement schedules, group turns and progress graphs. Each finished session goes to the teacher like a behavior entry, and shows on the Data page as percent correct per session. Teachers build card sets, and aides get them in the file for aides.
- **Cardmaker**: print matching cards and Folder Jobs. **Take Data** and **Group Data** (for printed cards) save straight into Paracord.
- **Folder QR labels**: Folder Jobs can print a QR label for each folder or task box. To use one, tap **Scan a folder** in Paracord, pick the student, and score + − P. The label holds only the folder and its targets, never a student, so one folder works for anyone. On iPhones and iPads, scan from inside Paracord, not with the Camera app.
- **Pocket Kit** (timer, first/then, choices, cards) is built in.
- Anything passed between phones is locked with the classroom's key. Only phones that scanned that classroom's code can open it.
- Aide phones keep about two weeks of data, including Card Match and Cardmaker sessions, then clear what's already been sent. Card sets and mastered targets stay.

## Getting started

### Teacher
1. Open the Paracord link in Safari (iPhone/iPad) or Chrome (Android).
2. **Add it to your Home Screen first** (Share → Add to Home Screen), then open it from the icon. On iPhones and iPads, Safari and the Home Screen app keep separate data.
3. Tap **I'm the teacher**, then enter your classroom name, student initials, staff names and behaviors.
4. Have each aide scan the code that appears.
5. Make a backup every week (More → Backup) and save it where your district allows student records.

### Aide
1. Add Paracord to your Home Screen and open it from the icon.
2. Tap **I'm an aide** and scan the teacher's classroom code.
3. Log behaviors during the day. Tap **Send to [teacher]** at the end of a session or the end of the day.

### Getting aide data (teacher)
**Get aides' data** gives you two ways in:
- **Open a file:** for a file an aide AirDropped. It's in the Files app, usually in Downloads.
- **Scan an aide's phone:** the aide taps **Send → Show codes**, and you scan their screen.

Sending the same data twice never counts it twice.

## Practice
The first time someone opens Paracord, it offers short hands-on lessons with a pretend student. They're always under **More → Practice**. Nothing done in practice is saved or sent.
- **Aides:** log a behavior, send your data.
- **Teachers:** log a behavior, get aides' data, read a chart, make a backup.

## Privacy
- Use student initials only.
- Check your district's rules about student data on personal phones.
- Data never leaves the phones except in files you choose to send.

## Files
`index.html`, `app.js`, `core.js`, `data.js`: the app. `tutorial.js`: the practice lessons. `card-match.html`: Card Match (photos load from the Card Match photo library; symbols from ARASAAC). `pocket-kit.html`: Pocket Kit. `cardmaker/`: Cardmaker, Folder Jobs and the folder data page (`folder.html`). `sw.js`: offline support. `vendor/`: QR code libraries ([qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator), MIT; [jsQR](https://github.com/cozmo/jsQR), Apache 2.0).
