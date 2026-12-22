# Tempo

Webapp, die mit der Smartphone Kamera die Dauer der konzentrischen und exzentrischen Phase misst. Ziel: aus dem Tempoverlust die Wiederholungen in Reserve (RIR) schätzen und den Satz rechtzeitig stoppen.

Stand: Messprototyp mit erster Ansage. Die Stoppregel ist nur in der Simulation geprüft, Tests mit echten Sätzen stehen aus.

## Entscheidungen

* Übungen zum Start: Liegestütze, Klimmzüge, Bankdrücken, Schulterdrücken, Langhantelrudern, Front Squats
* Gemessen wird Zeit. Das Tempo wird nur innerhalb eines Satzes verglichen, daher sind weder Maßstab noch exakter Winkel nötig. Die Kamera muss während des Satzes stehen.
* Kein Messbereich. Läuft jemand durchs Bild, werden diese Bilder verworfen.
* Kein Vorlauf. Die Messung startet mit der ersten erkannten Wiederholung, der Weg in die Position wird herausgerechnet.
* Nach dem Satz bestätigt der Nutzer die vorgeschlagene Zahl und gibt sein gefühltes RIR ein.
* Das Stoppsignal kommt nach der letzten Wiederholung.
* Start lokal. Datensätze tragen schon Kennung, Besitzer und Zeitstempel für eine spätere Synchronisierung.

## Ansage zum Aufhören

* Bezug ist das eigene Tempo im Satz (höchstes über drei Wiederholungen gehaltenes), maximales Tempo ist keine Voraussetzung.
* Deutlich langsamer heißt: mehr als die eigene Schwankung in diesem Satz, mindestens 18 %, und in zwei Wiederholungen nacheinander oder einmal sehr stark.
* Die bestätigte Zahl steht immer für geschaffte Wiederholungen, auch beim Versagen. Hat die App genau eine mehr erkannt, gilt diese als gescheiterter Versuch und damit RIR 0, solange nichts anderes gewählt wird.
* Fängt man sich wieder, wird die Ansage erneut scharf. Der Zeitpunkt der Ansage fließt nicht in das Lernen ein.
* Ab der dritten Wiederholung wird jedes Tempo unter 70 % mit seinem Wert angesagt. Steht das Ziel auf „Aus“, bleibt die App still.
* Mit weniger als drei passenden Sätzen einer Übung meldet die App nur diese Verlangsamung.
* Danach stoppt sie bei der Verlangsamung, bei der bisher laut Bestätigung das Ziel RIR erreicht war (Median der letzten acht passenden Sätze).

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
3. Fortschritt je Übung
4. Weitere Übungen, Exzentrik als zusätzliches Signal prüfen
