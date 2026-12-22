# Tempo

Webapp, die mit der Smartphone Kamera die Dauer der konzentrischen und exzentrischen Phase misst. Ziel: aus dem Tempoverlust die Wiederholungen in Reserve (RIR) schätzen und den Satz rechtzeitig stoppen.

Stand: Phase 0, Messprototyp. Es gibt noch keine RIR Schätzung und kein Stoppsignal.

## Entscheidungen

* Übungen zum Start: Liegestütze, Klimmzüge, Bankdrücken, Langhantelrudern, Front Squats
* Gemessen wird Zeit. Das Tempo wird nur innerhalb eines Satzes verglichen, daher sind weder Maßstab noch exakter Winkel nötig. Die Kamera muss während des Satzes stehen.
* Kein Messbereich. Läuft jemand durchs Bild, werden diese Bilder verworfen.
* Kein Vorlauf. Die Messung startet mit der ersten erkannten Wiederholung, der Weg in die Position wird herausgerechnet.
* Nach dem Satz bestätigt der Nutzer die vorgeschlagene Zahl und gibt sein gefühltes RIR ein.
* Das Stoppsignal kommt nach der letzten Wiederholung.
* Start lokal. Datensätze tragen schon Kennung, Besitzer und Zeitstempel für eine spätere Synchronisierung.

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

0. Messprototyp (aktuell)
1. Tagebuch mit Übungsverlauf
2. RIR Modell je Übung aus bestätigten Sätzen, Stoppsignal
3. Fortschritt je Übung
4. Weitere Übungen, Exzentrik als zusätzliches Signal prüfen
