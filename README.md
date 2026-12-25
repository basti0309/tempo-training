# Tempo

Trainingstagebuch als Webapp, das mit der Smartphone Kamera erkennt, wie viele Wiederholungen noch in Reserve sind (RIR), und den Satz rechtzeitig stoppt.

Stand: Zählung, Tempo und Schätzung sind an den ersten 14 echten Sätzen von vier Übungen geprüft.

## Ablauf

* Die App öffnet direkt beim nächsten Satz: Übung, Gewicht, starten.
* Das Gewicht ist mit demselben Satz des letzten Trainings vorbelegt, dazu das Ziel für diesen Satz.
* Im Satz steht die geschätzte Reserve groß in der Mitte. Danach speichert ein Tipp auf die eigene Angabe.
* Sätze lassen sich auch ohne Kamera eintragen.
* Der Vergleich stellt das letzte Training einer Übung Satz für Satz einem früheren gegenüber.

## Trainingsplan

* Freiwillig. Ein Plan besteht aus Tagen mit Übungen, Sätzen und Wiederholungsbereich. Gewichte stehen nie darin.
* Die Tage wechseln sich ab, ohne Wochentage. Nach dem letzten Satz einer Übung steht die nächste bereit.
* Ab 3 in Reserve gilt ein Satz als Aufwärmen und zählt nicht. Wer selbst ein Ziel von 3 oder 4 wählt, trainiert bis dorthin.
* Mehr Gewicht wird nur vorgeschlagen, wenn letztes Mal alle geplanten Sätze das obere Ende des Bereichs erreicht haben. Langhantel: 2,5 kg. Kurzhantel: 1 kg unter 10 kg, sonst 2 kg. Weniger wird nie vorgeschlagen.
* Bei Lunges gilt der Bereich je Bein.
* Der Plan liegt im localStorage und ist im Export enthalten, jeder Satz trägt die Kennung seines Tages.

## Entscheidungen

* Der Katalog hat drei Gruppen: Übungen mit eigener Erkennung, Übungen mit gleicher Bewegung (etwa Kniebeugen wie Front Squats) und Übungen ohne Kamera. Eigene Übungen laufen ohne Kamera.
* Eigene Erkennung: Liegestütze, Klimmzüge, Bankdrücken, Schulterdrücken, Langhantelrudern, Kreuzheben, Front Squats, Lunges (Split Squat, eine Seite nach der anderen), Alternating Lunges (Schritt nach hinten, jeder Schritt zählt)
* Gemessen wird Zeit. Das Tempo wird nur innerhalb eines Satzes verglichen, daher sind weder Maßstab noch exakter Winkel nötig. Die Kamera muss während des Satzes stehen.
* Kein Messbereich. Läuft jemand durchs Bild, werden diese Bilder verworfen.
* Kein Vorlauf. Die Messung startet mit der ersten erkannten Wiederholung, der Weg in die Position wird herausgerechnet.
* Nach dem Satz bestätigt der Nutzer die vorgeschlagene Zahl und gibt sein gefühltes RIR ein.
* Das Stoppsignal kommt nach der letzten Wiederholung.
* Start lokal. Datensätze tragen schon Kennung, Besitzer und Zeitstempel für eine spätere Synchronisierung.

## Schätzung der Reserve

* Zwei Quellen: Was laut Historie mit diesem Gewicht möglich ist, und wie stark das Tempo im Satz fällt. Zu Beginn zählen beide gleich, mit deutlichem Abfall zählt vor allem das Tempo.
* Historie: heute der letzte Satz, sonst der beste des letzten Trainings, umgerechnet nach Epley.
* Tempo: Bezug ist die schnellste Wiederholung des Satzes (100 %). Gelernt wird aus allen bestätigten Sätzen, die eigene Übung zählt am meisten. Bis dahin gilt eine Annahme für den Anfang.
* Angezeigt werden 0 bis 4 und „5+“. Ohne Historie beginnt die Anzeige ab der dritten Wiederholung.
* Stopp kommt, sobald die Schätzung das Ziel erreicht und das Tempo messbar gefallen ist. Eine einzelne langsame Wiederholung reicht dafür nur, wenn sie sehr langsam ist. Nach einer Erholung kann es erneut kommen.
* Jede Wiederholung unter 70 % wird mit ihrem Wert angesagt. Steht das Ziel auf „Aus“, bleibt die App still.
* Die bestätigte Zahl steht immer für geschaffte Wiederholungen, auch beim Versagen. Hat die App genau eine mehr erkannt, gilt diese als gescheiterter Versuch und damit RIR 0, solange nichts anderes gewählt wird.
* Unter Fortschritt steht, bei wie vielen Sätzen die Schätzung am Ende höchstens 1 daneben lag, jeweils nur mit dem Wissen von damals.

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
4. In den Einstellungen exportieren (unten rechts auf der Trainingsseite).

Ziel: Zählung in jedem Satz richtig oder um höchstens 1 falsch, Phasendauer höchstens 15 % neben der Zeitlupe.

## Nächste Schritte

* Schätzung an weiteren Trainings prüfen, vor allem kurz vor dem Versagen und über mehrere Tage
* Übungen ohne echte Aufnahmen (Kreuzheben, Lunges und alle mit übernommener Erkennung) mit echten Aufnahmen prüfen
* Exzentrik als zusätzliches Signal prüfen
