# Status – AscendancyDotA

Live-Statusseite für die Dienste von AscendancyDotA: **https://ascendancydota.github.io/status/**

## Was die Seite zeigt

- **Binokel** – Online/Offline, offene Tische, aktive Verbindungen, Partien gesamt (aus `/health` des Spielservers),
  **Datenbank** – aktuelle Größe der SQLite-Datei plus ihrer `-wal`-Datei (der Spielserver nennt sie in `/health` als `db`, mit Verlaufskurve)
- **TeamSpeak** – Online/Offline (UDP-Port 9987) und Nutzer online (über WebQuery/ServerQuery auf `127.0.0.1`).
  Solange der Dienst in der Exporter-Config `"enabled": false` hat, steht dort „Noch nicht eingerichtet“.
- **Oracle-Server** – CPU-Auslastung, Load, RAM, Speicher, Laufzeit seit Neustart
- **Ausgehender Traffic** – Verbrauch im laufenden Monat (vnStat) gegen die 10 TB/Monat, die Oracle kostenlos
  lässt, plus Hochrechnung aufs Monatsende. Über 70 % Hochrechnung wird gelb gewarnt, über 100 % rot.
- **Verlauf** (24 h / 7 Tage) als kleine SVG-Kurven und **Verfügbarkeit** pro Dienst (24 h, 7, 30, 90 Tage + 90-Tage-Balken).
- **Trendlinien** über den Verlaufskurven und den Balkenreihen der Betreiber-Ansicht (siehe „Trendlinien“), mit Schalter
  „Trend“ (wird im Browser gemerkt).

Veröffentlicht werden nur Zahlen – keine Namen, keine IP-Adressen von Nutzern, keine Schlüssel.
Keine Cookies, keine Tracker, keine externen Schriften oder Bibliotheken.

## Wie es funktioniert

```
Oracle-Box                                     GitHub
┌──────────────────────────────┐               ┌─────────────────────────────────────┐
│ status-exporter (Bun)         │  Funnel       │ Pages (main): index.html, app.js    │
│ 127.0.0.1:8799  ──────────────┼─ /status ───▶ │   holt alle 30 s live /status.json  │
│  ├ Binokel  127.0.0.1:8787    │               │                                     │
│  ├ TeamSpeak WebQuery/UDP 9987│               │ Action „collect“ (alle 15 min)      │
│  ├ /proc, df                  │ ◀──────────── │   hängt Messpunkt an Branch `data`  │
│  └ vnstat (enp0s6)            │               │   an (90 Tage)                      │
└──────────────────────────────┘               └─────────────────────────────────────┘
```

1. **Exporter** (`exporter/exporter.ts`, ohne Abhängigkeiten) läuft als systemd-Dienst `status-exporter`
   auf `127.0.0.1:8799` und liefert auf jedem Pfad das Status-JSON (mit CORS, 5 s Cache).
   Config: `/etc/status-exporter/config.json` (Vorlage: `exporter/config.json`).
2. **Tailscale Funnel** veröffentlicht ihn zusätzlich zum Spiel unter
   `https://binokel.tail108204.ts.net/status/status.json`:
   ```
   sudo tailscale funnel --bg --set-path /status http://127.0.0.1:8799
   ```
   Die Spiel-Route `/` bleibt unverändert.
3. **GitHub Action** `.github/workflows/collect.yml` (cron `*/15`, auch manuell startbar) ruft das JSON ab
   und schreibt mit `scripts/collect.mjs` auf den Branch **`data`**:
   - `days/JJJJ-MM-TT.json` – ein kompakter Messpunkt pro Zeile
   - `summary.json` – pro Tag und Dienst [up, Messungen] → Verfügbarkeit
   - `latest.json` – letzter vollständiger Stand (Fallback, wenn der Server nicht erreichbar ist)

   Ältere Dateien als 90 Tage werden gelöscht. Weil die Daten auf einem eigenen Branch liegen, wird die
   Pages-Seite nicht alle 15 Minuten neu gebaut; die Seite lädt sie über `raw.githubusercontent.com`.
   Ist der Exporter nicht erreichbar, zählt der Messpunkt als „down“ für Server und alle Dienste.
4. **Seite** – statisches HTML/CSS/JS, hell/dunkel automatisch, Handy-tauglich. Einstellungen in `config.js`.

Hinweise: GitHub führt Cron-Jobs oft einige Minuten verspätet aus. Bei 60 Tagen ohne Aktivität im Repo
pausiert GitHub geplante Workflows – dann unter *Actions → collect → Enable workflow* wieder aktivieren.

## Exporter installieren / aktualisieren

Vom Windows-Rechner (git-bash) im Repo-Ordner:

```
scp -i ~/.ssh/oracle_binokel -r exporter ubuntu@89.168.70.227:/tmp/status-exporter
ssh -i ~/.ssh/oracle_binokel ubuntu@89.168.70.227 'bash /tmp/status-exporter/install.sh'
```

`install.sh` installiert vnStat falls nötig, kopiert nach `/opt/status-exporter`, startet den Dienst neu
und lässt eine schon vorhandene `/etc/status-exporter/config.json` in Ruhe (`install.sh --config` überschreibt sie).
Config-Änderungen ohne Neustart übernehmen: `sudo systemctl reload status-exporter`.

## TeamSpeak (an/aus)

Der TeamSpeak-6-Server aus [oracle-teamspeak](https://github.com/AscendancyDotA/oracle-teamspeak) ist
eingebunden. Ein-/Ausschalten ist eine Zeile in `/etc/status-exporter/config.json` beim Dienst `teamspeak`:

```
"enabled": true,      // false = Karte „Noch nicht eingerichtet“
```

danach `sudo systemctl reload status-exporter`. „Nutzer online“ kommt per WebQuery `clientlist`
(nur Einträge mit `client_type` 0, Query-Verbindungen zählen nicht) mit dem **nur-lesenden** Key.
Der Key bleibt auf dem Server und wird nie veröffentlicht:

```
sudo install -m 640 -o root -g statusexp /etc/teamspeak6/webquery-read.key /etc/status-exporter/ts-apikey
```

Alternativ klassische ServerQuery: `"query": "serverquery"`, `"serverqueryPort": 10011` und
`"serverqueryCredFile"` mit Benutzer in Zeile 1 und Passwort in Zeile 2. Ohne Query zeigt die Karte nur
Online/Offline anhand des UDP-Ports.

## Betreiber-Ansicht (nur mit Schlüssel)

Der Exporter kann zusätzlich fertige JSON-Dokumente weiterreichen, die ein anderer Job auf dem Server schreibt
(`"private"` in der Config: `keyFile` und eine Liste `files` mit `id` und `path`). Sie kommen nur unter
`…/status/private.json` und nur mit `Authorization: Bearer <Schlüssel>`; ohne passenden Schlüssel antwortet der
Exporter mit 404. Der Schlüssel entsteht bei `install.sh` einmalig in `/etc/status-exporter/owner-key`
(neu vergeben: Datei löschen, `install.sh` erneut).

Den fertigen Link gibt der Server aus – vom eigenen Rechner:

```
ssh -i ~/.ssh/oracle_binokel ubuntu@89.168.70.227 status-link
```

Auf der Seite erscheint der Abschnitt nur in einem Browser, der den Schlüssel hat: einmal
`https://ascendancydota.github.io/status/#key=<Schlüssel>` öffnen – er wird im Browser gespeichert und aus der
Adresszeile entfernt. Ohne Schlüssel fragt die Seite nichts ab und zeigt nichts an. Die Dokumente beschreiben
sich selbst (Abschnitte mit Kacheln, Tabellen und Balkenreihen); die Seite kennt ihren Inhalt nicht. In den
Verlauf (`data`-Branch) gelangt davon nichts.

### Format der Dokumente

```json
{
  "title": "Binokel – Spielbetrieb", "at": 1764590000, "note": "optional",
  "sections": [
    { "title": "Verlauf (30 Tage)", "note": "optional", "items": [
      { "type": "tiles", "tiles": [ { "v": 42, "l": "Partien heute", "s": "7 Tage: 300" } ] },
      { "type": "table", "title": "…", "cols": ["Tag", "Partien"], "rows": [["01.12.", 42]], "note": "optional" },
      { "type": "bars", "title": "Partien pro Tag", "labels": ["02.11.", "…", "01.12."], "values": [12, null, 40],
        "sum": true, "note": "optional", "trend": { "kind": "sma", "window": 7, "unit": "T" } }
    ] }
  ]
}
```

Platz-Verläufe (`ranks`, z. B. der Platz einer App in der Play-Suche): `{ "type": "ranks", "title": "Verlauf", "labels":
["01.12.", "…"], "rows": [ { "label": "Binokel", "sub": "„binokel“", "values": [3, 2, 0, null], "of": [30, 30, 30, null] } ] }`
– je Zeile eine kleine Linie, oben = Platz 1. `values`: ein Platz, `0` = nachgesehen und nicht auf der Liste (grauer
Punkt am unteren Rand), `null` = an dem Tag nicht nachgesehen (Lücke); `of` = wie lang die Liste an dem Tag war. Zeilen,
die nie auf der Liste standen, nennt die Seite in einem Satz statt als leere Linie.

Balkenreihen (`bars`): `values` und `labels` gleich lang; `null` = **keine Daten** (gestreifter Balken, zählt nicht als 0 –
eine echte Null schreibt man als `0`). `sum: false`, wenn die Summe nichts bedeutet (verschiedene Personen pro Tag).
`trend` (optional):

| Wert | Wirkung |
|------|---------|
| fehlt | Standard: Ø der letzten 7 Tage (`sma`, 7, „Trend 7 T“) – aber nur, wenn alle `labels` Datumsangaben sind (`TT.MM.`, `TT.MM.JJJJ`, `JJJJ-MM-TT`) und es mindestens 10 Balken gibt. Verteilungen wie „pro Uhrzeit“ oder „pro Wochentag“ bekommen so keine Linie. |
| `false` oder `{ "kind": "none" }` | keine Trendlinie |
| `true` | Standard erzwingen (auch ohne Datums-Beschriftung) |
| `{ "kind": "sma" \| "ema", "window": N, "unit": "T", "label": "…" }` | eigene Einstellung; fehlende Felder vom Standard. `window` 2 … Balkenzahl − 1; `label` ersetzt „Trend N unit“ |

## Trendlinien

- **Verlauf (15-Minuten-Werte):** exponentiell gleitender Mittelwert (EMA) über die Zeit, Zeitkonstante 1 Std in der
  24-h-Ansicht und 4 Std in der 7-Tage-Ansicht. Er hängt nur von früheren Werten ab und endet deshalb genau bei „jetzt“
  (ein zentrierter Mittelwert hörte ein halbes Fenster davor auf); die Gewichte richten sich nach der echten Zeit,
  verspätete Cron-Läufe verzerren ihn nicht. Eine Lücke über 45 Minuten unterbricht ihn wie die Kurve, danach beginnt er
  neu beim ersten Wert. Keine Linie bei den Monatszählern (Traffic), die nur steigen.
- **Tageswerte (Betreiber-Balken):** Mittelwert der letzten 7 Tage. Sieben Tage gleichen den Wochenrhythmus (Wochenende)
  genau aus, und „Ø der letzten 7 Tage“ lässt sich von Hand nachrechnen. Tage ohne Daten (`null`) werden übersprungen und
  überbrückt; die Linie beginnt, sobald 4 der 7 Tage Werte haben, und reißt erst ab, wenn 7 Tage am Stück fehlen.
  `ema` (α = 2/(N+1)) gibt es pro Reihe über `trend.kind`.
- Der letzte Wert steht neben der Kurve bzw. in der Überschrift („Trend 7 T: 42“), jeder Balken zeigt ihn im Tooltip.

## Neuen Dienst hinzufügen (z. B. Stream-Relay)

Nur die Exporter-Config erweitern – die Seite und die Action übernehmen neue Dienste automatisch.
Eintrag in `services` (und in `exporter/config.json` im Repo, damit die Vorlage aktuell bleibt):

```json
{
  "id": "relay", "name": "Stream-Relay", "desc": "Restream zu Twitch/YouTube",
  "type": "http", "url": "http://127.0.0.1:8890/health", "unit": "stream-relay.service",
  "metrics": [ { "key": "streams", "path": "streams", "label": "Aktive Streams", "spark": true } ]
}
```

Typen:

| `type`      | Prüfung                                                                 |
|-------------|-------------------------------------------------------------------------|
| `http`      | GET auf `url`, online bei 2xx (und nicht `"ok": false`); Zahlen aus dem JSON per `metrics[].path` (Punkt-Pfad) |
| `systemd`   | `systemctl is-active <unit>`                                            |
| `teamspeak` | UDP-Port lauscht + optional WebQuery/ServerQuery für Nutzerzahl         |

Eine Metrik mit `"unit": "B"` ist ein Byte-Wert; die Seite zeigt ihn als kB / MB / GB. So kommt die Datenbankgröße von
Binokel auf die Seite – der Spielserver nennt sie selbst in `/health` (`db`: Datei plus `-wal`), der Exporter braucht
dafür keinen Zugang zum Datenordner (`services[].metrics` beim Dienst `binokel`):

```json
{ "key": "db", "path": "db", "unit": "B", "label": "Datenbank", "spark": true }
```

Für andere Dienste kann eine Metrik statt `"path"` auch `"file"` haben: dann misst der Exporter die Größe dieser Datei
(plus `<file>-wal`) selbst, auch wenn der Dienst offline ist. Das geht nur für Dateien, die der Dienst-Benutzer
`statusexp` sehen darf – unter `/home` ist das wegen `ProtectHome=tmpfs` nur `/home/ubuntu/.bun/bin`.

Optional: `"unit"` (zusätzliche systemd-Prüfung → „Eingeschränkt“), `"enabled": false` (Karte „Noch nicht
eingerichtet“), `"hidden": true` (gar nicht veröffentlichen), `"link"`/`"linkLabel"`.
Metriken mit `"spark": true` bekommen eine Verlaufskurve.

## Kosten / Oracle-Abrechnung (optional, später)

Standardmäßig zeigt die Seite nur den Verbrauch gegen das kostenlose Kontingent (eigene Messung mit vnStat).
Echte Abrechnungsdaten (Pay-as-you-go) gäbe es über die **OCI Usage API** (`/20200107/usage`), dafür bräuchte
der Exporter einen OCI-API-Schlüssel eines Nutzers mit Leserechten auf *usage-reports*. Das ist bewusst noch
nicht eingebaut – bei Bedarf als zusätzlicher Wert `host.billing` im Exporter ergänzen.

## Lokal testen

```
python -m http.server 8000   # dann http://localhost:8000/
```

Ohne Server und ohne Schlüssel: `test/demo.html` direkt im Browser öffnen (file://) – Testdaten mit Spitzen, flachen
Reihen, Lücken und Tagen ohne Daten (`test/fake-data.js`; läuft nur lokal, auf der veröffentlichten Seite verweigert sie
sich). Tests (Trendlinien-Rechnung, Exporter mit Datei-Metrik): `bun test test/` (oder `node --test "test/*.test.mjs"`;
der Exporter-Test braucht `bun` und wird sonst übersprungen).
