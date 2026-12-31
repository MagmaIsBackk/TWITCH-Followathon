<div align="center">

# ⏱️ Twitch Followathon

**A shared Twitch subathon timer for multiple channels, with an OBS overlay.**

Every follow, sub, gift or cheer on any channel in the group<br>
adds time for everyone, live in OBS.

[Français](README.md) · **English**

<img src="docs/images/dashboard.png" alt="Followathon dashboard: timer, controls and Twitch rules" width="850">

</div>

> [!NOTE]
> The app interface and the detailed guides are in French.

## ✨ Features

- 👥 **Group subathon**: up to 20 channels feed one timer.
- 🔗 **Invite link**: friends connect their channel with a short Twitch code.
- 🎛️ **Live dashboard**: start, pause, add or remove time, and browse the history.
- 🎥 **Transparent OBS overlay**: one URL for everyone, with event alerts.
- ⚙️ **Custom rules**: time per event, starting time and maximum time.
- 🧪 **Test studio**: simulate follows, gifts or bits before going live.
- 🔒 **Self-hosted**: Twitch tokens are encrypted and stay on your server.

## 🚀 Quick start

1. Create an app in the [Twitch console](https://dev.twitch.tv/console/apps): client type **Public**, redirect URL `https://localhost`. Copy its **Client ID**.
2. On this page, click **Code → Download ZIP** and extract the folder.
3. Start the app:
   - **Windows**: double-click `lancer.bat`. When Notepad opens, paste your Client ID after `TWITCH_CLIENT_ID=`, save and close it.
   - **Linux (and macOS)**: open a terminal in the folder and run `bash lancer.sh`. Paste your Client ID when asked.
4. Open <http://localhost:3000>, enter the `SETUP_KEY` value from `.env`, and connect your channel.

If [Node.js 24](https://nodejs.org) is missing, the scripts offer to install it. Type `O` (for "oui") to accept.

<details>
<summary><b>Manual installation</b>, with Git and Node.js 24 or later already installed</summary>

```sh
git clone https://github.com/MagmaIsBackk/TWITCH-Followathon.git
cd TWITCH-Followathon
npm ci
npm run setup      # creates .env and its secret keys
```

Set `TWITCH_CLIENT_ID` in `.env`, then start the app:

```sh
npm run build
npm start
```

</details>

The app starts on **localhost**, which is enough for a solo followathon on your PC. To run one with friends, you should preferably have a **public IP address, ideally a static one**, so they can connect. You can open access later and keep your channel, timer and rules.

To choose, read [Localhost, public IP or VPS](docs/RESEAU.md). Then see the [Windows guide](docs/INSTALLATION-WINDOWS.md), the [Linux guide](docs/INSTALLATION-LINUX.md) or the [VPS guide](docs/GUIDE.md#installation-sur-vps-linux) (all in French).

## 🎥 OBS overlay

Add a **Browser Source** with `http://localhost:3000/overlay` (or `<APP_URL>/overlay` for your friends), sized **1000 × 400**.

## ⏳ Default rules

| Event | Time added |
| --- | ---: |
| Follow | +1 min |
| Tier 1 / 2 / 3 sub | +5 / +10 / +20 min |
| Resub | +5 min |
| Gift, per sub | +5 min |
| 100 Bits (proportional) | +1 min |

The timer starts at 48 hours and is capped at 72 hours. You can change everything in the dashboard.

## 📄 License

[MIT](LICENSE)

<sub>Independent project, not affiliated with Twitch or OBS.</sub>
