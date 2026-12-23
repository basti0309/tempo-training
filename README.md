# Tempo

Webapp, die mit der Smartphone Kamera die Dauer der konzentrischen und exzentrischen Phase misst. Ziel: aus dem Tempoverlust die Wiederholungen in Reserve (RIR) schätzen und den Satz rechtzeitig stoppen.

Stand: Messprototyp mit erster Ansage. Zählung und Tempo sind an den ersten echten Sätzen von vier Übungen geprüft, die Stoppregel erst an wenigen.

## Entscheidungen

* Übungen zum Start: Liegestütze, Klimmzüge, Bankdrücken, Schulterdrücken, Langhantelrudern, Kreuzheben, Front Squats, Lunges (Split Squat, eine Seite nach der anderen), Alternating Lunges (Schritt nach hinten, jeder Schritt zählt)
* Gemessen wird Zeit. Das Tempo wird nur innerhalb eines Satzes verglichen, daher sind weder Maßstab noch exakter Winkel nötig. Die Kamera muss während des Satzes stehen.
* Kein Messbereich. Läuft jemand durchs Bild, werden diese Bilder verworfen.
* Kein Vorlauf. Die Messung startet mit der ersten erkannten Wiederholung, der Weg in die Position wird herausgerechnet.
* Nach dem Satz bestätigt der Nutzer die vorgeschlagene Zahl und gibt sein gefühltes RIR ein.
* Das Stoppsignal kommt nach der letzten Wiederholung.
* Start lokal. Datensätze tragen schon Kennung, Besitzer und Zeitstempel für eine spätere Synchronisierung.

## Ansage zum Aufhören

* Bezug ist die schnellste Wiederholung des Satzes, sie entspricht 100 %.
* Jede Wiederholung unter 70 % wird mit ihrem Wert angesagt. Steht das Ziel auf „Aus“, bleibt die App still.
* Die bestätigte Zahl steht immer für geschaffte Wiederholungen, auch beim Versagen. Hat die App genau eine mehr erkannt, gilt diese als gescheiterter Versuch und damit RIR 0, solange nichts anderes gewählt wird.
* Das Stopp braucht zwei langsame Wiederholungen nacheinander oder eine sehr langsame. Nach einer Erholung kann es erneut kommen. Der Zeitpunkt fließt nicht in das Lernen ein.
* Ein Stopp gibt es erst ab drei passenden Sätzen einer Übung.
* Es kommt bei der Verlangsamung, bei der bisher laut Bestätigung das Ziel RIR erreicht war (Median der letzten acht passenden Sätze).

## Fortschritt

* Hauptwert ist das geschätzte Maximum nach Epley: Gewicht × (1 + mögliche Wiederholungen ÷ 30). Möglich heißt geschafft plus Reserve. Es zählt der beste Satz je Training.
* Bei Übungen mit dem eigenen Körpergewicht zählen die möglichen Wiederholungen bei gleichem Zusatzgewicht.
* Sätze mit 5+ in Reserve fließen nicht in die Schätzung ein, bei mehr als 15 möglichen Wiederholungen gibt es kein Maximum.
* Bei Lunges zählt für die Schätzung die Hälfte der Wiederholungen, also ein Bein.

## Befehle

```bash
npm install
npm run dev
npm test
npm run report
npm run build
```

`npm run report` zeigt die Genauigkeit am simulierten Körper für viele Kamerawinkel und Störungen. Die Kamera braucht https oder localhost.

## Test für Phase 0

1. Drei Sätze Liegestütze aus drei Kamerapositionen, darunter eine absichtlich schlechte.
2. Einen Satz bewusst bis zum Versagen.
3. Einen Satz zusätzlich mit einem zweiten Gerät in Zeitlupe filmen und zwei Phasendauern nachmessen.
4. Auf der Startseite exportieren.

Ziel: Zählung in jedem Satz richtig oder um höchstens 1 falsch, Phasendauer höchstens 15 % neben der Zeitlupe.

## Phasen

0. Messprototyp (aktuell im Test)
1. Tagebuch mit Übungsverlauf
2. RIR Modell und Stoppsignal (erste Fassung vorhanden)
3. Fortschritt je Übung (erste Fassung vorhanden)
4. Weitere Übungen, Exzentrik als zusätzliches Signal prüfen
