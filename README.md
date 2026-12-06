# CCU Glassdesign

**Die moderne Oberfläche für deine HomeMatic-Zentrale.** Klar, schnell und fürs Smartphone gemacht – mit Glas-Optik, flüssigen Animationen, Hell- und Dunkelmodus. Läuft als Add-on direkt auf der CCU3 und auf OpenCCU, ohne Cloud und ohne zusätzlichen Server.

![CCU Glassdesign](docs/vorschau.png)

## Funktionen

- **Zuhause** – alle Räume als Kacheln, Favoriten, Suche und eine Statuszeile für Klima, Licht, Fenster, Rollläden und Meldungen
- **Steuerung** – Schalter, Dimmer, Rollläden und Jalousien, Heizkörper- und Wandthermostate, Heizgruppen, Türschlösser, Taster und Sensoren
- **Programm-Editor** – Wenn / Sonst wenn / Sonst, UND- und ODER-Gruppen, Bedingungen auf Geräte, Systemvariablen und Zeit (Uhrzeit, Zeitraum, Wochentage, Intervall, tagsüber/nachts), Aktionen sofort oder verzögert, Skripte
- **Direktverknüpfungen** – anlegen, umbenennen, Verhalten einstellen, löschen
- **Systemvariablen** – lesen, setzen, anlegen, löschen
- **Geräte** – anlernen (auch Homematic IP mit SGTIN und Key), umbenennen, Räumen und Gewerken zuordnen, Parameter einstellen, löschen
- **Meldungen** – Service- und Alarmmeldungen ansehen und bestätigen
- **Systemsteuerung** – SSH, Authentifizierung, HTTPS-Weiterleitung, Firewall, Info-LED, Geräte-Firmware, Backup, Neustart
- **Diagnose** – prüft Verbindung, Rechte und Gerätedaten auf Knopfdruck

<p>
  <img src="docs/home.png" width="190" alt="Zuhause">
  <img src="docs/geraet.png" width="190" alt="Dimmer">
  <img src="docs/programm.png" width="190" alt="Programm-Editor">
  <img src="docs/heizung-dark.png" width="190" alt="Heizung im Dunkelmodus">
</p>

## Installation

1. Die Datei `ccu-glassdesign-1.0.0.tar.gz` unter [Releases](../../releases/latest) herunterladen (nicht entpacken).
2. In der WebUI der Zentrale: **Einstellungen → Systemsteuerung → Zusatzsoftware**, Datei auswählen und **Installieren**.
3. Aufrufen: `http://<IP-der-Zentrale>/addons/glassdesign/`
4. Auf dem iPhone in Safari **Teilen → Zum Home-Bildschirm** – dann startet CCU Glassdesign wie eine App.

Anmelden mit einem Benutzer der Zentrale, der Administratorrechte hat.

**Aktualisieren:** neue Version einfach über die alte installieren.
**Entfernen:** Zusatzsoftware → CCU Glassdesign → Deinstallieren.

## Voraussetzungen

- HomeMatic CCU3 oder OpenCCU mit Firmware 3.x
- Homematic IP und Homematic (BidCos) werden unterstützt
- Aktueller Browser (Safari, Chrome, Firefox, Edge)

## Selbst bauen

Benötigt Node.js 20 oder neuer.

```sh
npm ci
sh build-addon.sh         # erzeugt ccu-glassdesign-<version>.tar.gz
```

Entwickeln mit Live-Daten deiner Zentrale:

```sh
CCU=http://192.168.178.40 npm run dev
```

Demo ohne Zentrale (eine einzelne HTML-Datei mit Beispieldaten):

```sh
npm run build:demo        # Ergebnis in dist-demo/index.html
```

## Technik

React, TypeScript und Vite. Die App spricht ausschließlich mit der JSON-API der Zentrale (`/api/homematic.cgi`) und lädt nichts aus dem Internet. An der Firmware wird nichts verändert, die klassische WebUI bleibt vollständig erhalten.

## Lizenz

[MIT](LICENSE)

HomeMatic und Homematic IP sind Marken der eQ-3 AG. Dieses Projekt ist unabhängig und steht in keiner Verbindung zu eQ-3.

---

**English:** CCU Glassdesign is a modern, mobile-first web interface for HomeMatic CCU3 and OpenCCU, installed as an add-on. Download the `.tar.gz` from Releases and install it under *Settings → Control panel → Additional software*, then open `http://<ccu>/addons/glassdesign/`.
