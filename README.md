# Musikgedächtnis – Songtrainer

Eine eigenständige deutschsprachige Lern-Webapp für Titel, Interpreten und Erscheinungsjahre. Enthalten sind 104 Titel (1970–1990). Die Anwendung ist rein statisch: kein Backend, kein Konto, keine API-Schlüssel, keine externen Bibliotheken.

## Auf GitHub Pages veröffentlichen

1. Auf GitHub ein neues **öffentliches Repository** anlegen, z. B. `musikgedaechtnis`.
2. Das ZIP entpacken und die enthaltenen Dateien ins Hauptverzeichnis des Repositorys hochladen (Add file → Upload files → Commit changes).
3. Im Repository **Settings → Pages** öffnen.
4. Unter **Build and deployment → Source** den Eintrag **Deploy from a branch** wählen.
5. Als Branch `main` und als Ordner `/ (root)` auswählen und speichern.
6. GitHub zeigt nach erfolgreichem Deployment die URL an:
   `https://DEIN-BENUTZERNAME.github.io/musikgedaechtnis/`

Hinweis: GitHub Pages ist in einem öffentlichen Repository auch mit GitHub Free verfügbar. Die veröffentlichte Webseite ist öffentlich erreichbar. GitHub-Anleitung: https://docs.github.com/de/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site

## Training

- Drei Lernrichtungen: Jahr, Interpret, Titel; alternativ gemischt.
- Multiple Choice, freie Eingabe oder Karteikarten mit Selbsteinschätzung.
- Jahresbereich, Lernstoff und Fragenzahl pro Runde einstellen.
- Nach jeder Antwort erscheint die Auflösung und ein Spotify-Link.
- Falsch beantwortete Aufgaben werden bevorzugt wiederholt. Eine Aufgabe gilt als sicher, wenn sie zweimal hintereinander richtig war.
- In der freien Eingabe werden Groß-/Kleinschreibung, Satzzeichen und Akzente ignoriert. Sind mehrere Antworten anhand der beiden Hinweise in der Datenbank möglich, werden alle passenden Antworten akzeptiert.
- Lernstand und lokale Datenbankänderungen bleiben im verwendeten Browser (localStorage). Kein Austausch zwischen Geräten und kein Benutzerkonto.

## Songdatenbank erweitern

In der App unter **Songdatenbank**:

- Song hinzufügen, bearbeiten, löschen.
- JSON importieren (vorhandene Titel mit gleicher Jahreszahl und gleichem Interpreten werden zusammengeführt).
- JSON exportieren. Die exportierte Datei heißt **songs.json**.
- Die Änderungen gelten zunächst nur lokal in deinem Browser. Um neue Daten für alle Nutzer zu veröffentlichen, ersetze im GitHub-Repository die Datei **songs.json** durch den Export und committe die Änderung. GitHub Pages veröffentlicht die Änderung automatisch.
- Lokale Bearbeitungen haben Vorrang gegenüber Repository-Daten derselben ID. Zur Rückkehr zum aktuellen Repository-Stand können lokale Änderungen über die App zurückgesetzt werden.
- Ein direkter Spotify-Track-Link lässt sich bei jedem Titel ergänzen. Die 104 Starttitel verwenden aufrufbare Spotify-Suchlinks (Titel + Interpret), keine verifizierten Track-IDs. Dafür ist kein Spotify-API-Schlüssel erforderlich. Spotify selbst bestimmt, ob ein Titel abgespielt werden kann.

### Beispiel für einen Import

```json
[
  {
    "artist": "David Bowie",
    "title": "Heroes",
    "year": 1977
  },
  {
    "artist": "Depeche Mode",
    "title": "Enjoy the Silence",
    "year": 1990
  }
]
```

Jeder Datensatz hat `artist`, `title`, `year` (1900–2100), eine eindeutige `id` und optional `spotifyUrl`. Die App erzeugt fehlende IDs und Spotify-Suchlinks beim Import. Bei manueller Pflege der Datei für GitHub sollte jeder Datensatz eine feste eindeutige ID erhalten, damit der Lernstand bei Updates stabil bleibt. Das Format ist eine JSON-Liste.

## Lokal starten

In dem entpackten Ordner einen kleinen Webserver starten, zum Beispiel mit Python:

```sh
python -m http.server 8000
```

Dann http://localhost:8000 im Browser aufrufen. Das direkte Öffnen von `index.html` über einen Dateipfad kann scheitern, da Browser das Laden der JSON-Datei aus dem lokalen Dateisystem oft blockieren.

## Dateien

- index.html – Oberfläche und Navigation
- styles.css – Layout, Farben und responsive Darstellung
- app.js – Quiz, Statistik und Datenbankverwaltung
- songs.json – erweiterbare Startdaten
- tests/smoke-test.cjs – automatisierter Logiktest mit simuliertem DOM (Node.js 18+)

## Datenherkunft

Startliste: die zuvor zusammengestellten 104 Titel aus der inoffiziellen deutschen Hitster-Originalkarten-Erfassung, Jahre 1970–1990. https://github.com/dragoroth/dragoroth.github.io/blob/main/hitster-de.csv

Einzelne Datierungen können von Album- oder Single-Veröffentlichungen abweichen. Musikgedächtnis ist eine unabhängige Lernanwendung und kein offizielles Hitster-Produkt. Es werden keine Spielkarten, Musikdateien oder Originalgrafiken des Spiels verwendet.
